const api = 'https://api.github.com';
const requests = new Map();
const hourMs = 3_600_000;

function request(path, params) {
  const url = new URL(path, api);
  url.search = new URLSearchParams(params);
  const existing = requests.get(url.href);
  if (existing && Date.now() - existing.time < hourMs) return existing.promise;
  const result = fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) })
    .then((response) => {
      if (response.status === 403 || response.status === 429) throw new Error('GitHub is limiting public API requests. Try again in a moment.');
      if (!response.ok) throw new Error('GitHub could not load these public stats.');
      return response.json();
    })
    .catch((error) => {
      requests.delete(url.href);
      throw error;
    });
  requests.set(url.href, { promise: result, time: Date.now() });
  return result;
}

const dates = (year) => `${year}-01-01..${year}-12-31`;
const search = (type, q, perPage = 1, sort = 'comments') =>
  request(`/search/${type}`, { q, sort, order: 'desc', per_page: perPage });

export function getProjectSources(user, year) {
  const owner = encodeURIComponent(user);
  return Promise.allSettled([
    search('commits', `user:${user} author:${user} author-date:${dates(year)}`, 100, 'author-date'),
    request(`/users/${owner}/repos`, { type: 'owner', sort: 'updated', per_page: 100 }),
    request(`/users/${owner}`),
  ]);
}

export function getCollaborationSources(user, year) {
  const range = dates(year);
  return Promise.allSettled([
    search('issues', `is:pr author:${user} created:${range}`, 30),
    search('issues', `is:pr is:merged author:${user} merged:${range}`),
    search('issues', `is:issue author:${user} created:${range}`),
    search('issues', `is:pr reviewed-by:${user} created:${range}`),
  ]);
}

export function getRepositorySources(name, year) {
  const path = '/repos/' + name.split('/').map(encodeURIComponent).join('/');
  return Promise.allSettled([
    request(path),
    request(path + '/languages'),
    search('commits', `repo:${name} author-date:${dates(year)}`, 1, 'author-date'),
  ]);
}

export function rankedCounts(items) {
  const counts = new Map();
  for (const item of items) if (item) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function analyzeCommits(searchResult, repositories, year) {
  const metadata = new Map(repositories.map((repo) => [repo.full_name?.toLowerCase(), repo]));
  const entries = new Map();
  for (const commit of searchResult?.items ?? []) {
    if (!commit.sha || entries.has(commit.sha)) continue;
    const date = new Date(commit.commit?.author?.date ?? '');
    const name = commit.repository?.full_name;
    if (!name || date.getUTCFullYear() !== year) continue;
    entries.set(commit.sha, { name, date, language: metadata.get(name.toLowerCase())?.language });
  }
  const commits = [...entries.values()];
  const projects = rankedCounts(commits.map((item) => item.name));
  const languages = rankedCounts(commits.map((item) => item.language));
  const hours = Array(24).fill(0);
  for (const item of commits) hours[item.date.getUTCHours()]++;
  const first = commits.reduce((earliest, item) => !earliest || item.date < earliest ? item.date : earliest, null);
  return { sample: commits.length, projects, languages, first, peak: commits.length ? hours.indexOf(Math.max(...hours)) : null };
}

export function publicGitHubLink(value) {
  try {
    const url = new URL(value);
    return url.origin === 'https://github.com' ? url.href : null;
  } catch {
    return null;
  }
}

export function otherProjects(items, user) {
  return rankedCounts(items.map((item) => {
    const name = item.repository_url?.match(/^https:\/\/api\.github\.com\/repos\/([\w.-]+\/[\w.-]+)$/)?.[1];
    return name?.split('/')[0].toLowerCase() === user ? null : name;
  }));
}
