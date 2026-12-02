import { weeklyRhythm } from './calendar.js';

const id = (name) => document.getElementById(name);
const number = new Intl.NumberFormat('en');
const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatter = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const format = (count) => number.format(count);
const days = (count) => `${format(count)} ${count === 1 ? 'day' : 'days'}`;
const dateText = (key) => key ? date.format(new Date(key)) : 'None';
let active;
let timer;
let chapter = 0;
let videoBusy = false;
let repoLookup = 0;

function status(name, value = '', error = false) {
  const element = id(name);
  element.textContent = value;
  element.toggleAttribute('data-error', error);
}

function stats(idName, rows) {
  id(idName).replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('div');
    const title = document.createElement('dt');
    const amount = document.createElement('dd');
    title.textContent = label;
    amount.textContent = value;
    row.append(title, amount);
    return row;
  }));
}

function ranked(idName, rows, fallback) {
  const list = id(idName);
  list.replaceChildren(...(rows.length ? rows : [[fallback, '']]).map(([title, detail, url]) => {
    const row = document.createElement('li');
    const label = document.createElement(url ? 'a' : 'span');
    const score = document.createElement('span');
    if (url) label.href = url;
    label.textContent = title;
    score.textContent = detail;
    row.append(label, score);
    return row;
  }));
}

function setLoading(name, retry, content) {
  status(name, 'Loading public data from GitHub…');
  id(retry).hidden = true;
  id(content).hidden = true;
}

function showSourceStatus(results, name, retry, content) {
  const failures = results.filter((result) => result.status === 'rejected');
  const partial = results.some((result) => result.value?.incomplete_results);
  const count = results.length - failures.length;
  if (failures.length) {
    status(name, count ? 'Some GitHub stats are unavailable.' : failures[0].reason?.message || 'GitHub stats could not load.', true);
  } else {
    status(name, partial ? 'GitHub returned partial search results.' : '');
  }
  id(retry).hidden = !failures.length;
  id(content).hidden = !count;
}

async function showProjects(context) {
  setLoading('projects-status', 'projects-retry', 'projects-content');
  try {
    const { getProjectSources, analyzeCommits, publicGitHubLink } = await import('./public-github.js');
    const results = await getProjectSources(context.user, context.calendar.year);
    if (active !== context) return;
    const [commits, owned, profile] = results.map((result) => result.value);
    const repositories = Array.isArray(owned) ? owned : [];
    const originals = repositories.filter((repo) => !repo.fork);
    const snapshot = originals.reduce((totals, repo) => [totals[0] + (repo.stargazers_count ?? 0), totals[1] + (repo.forks_count ?? 0)], [0, 0]);
    const { year } = context.calendar;
    const data = analyzeCommits(commits, repositories, year);
    const githubRepo = (name) => publicGitHubLink(`https://github.com/${name}`);
    const countText = commits?.incomplete_results ? 'GitHub returned partial results' : `GitHub found ${format(commits?.total_count ?? 0)} matches`;
    status('project-coverage', commits
      ? `${countText} in owned public repositories. Rankings use ${format(data.sample)} unique commits from the newest 100 matches.`
      : 'Public commit search is unavailable.');
    ranked('commit-projects', data.projects.slice(0, 5).map(([name, count]) => [name, `${format(count)} commits`, githubRepo(name)]), 'No public commits in this sample.');
    ranked('project-languages', data.languages.slice(0, 6).map(([name, count]) => [name, `${format(count)} commits`]), 'No language data for these commits.');
    id('commit-hour').textContent = data.peak === null ? 'None' : `${String(data.peak).padStart(2, '0')}:00 UTC`;
    id('first-commit').textContent = dateText(data.first);
    status('owned-coverage', owned ? `Current stars and forks on ${format(originals.length)} listed, non-fork repositories.` : 'Owned repositories are unavailable.');
    ranked('popular-projects', [...originals].sort((a, b) => b.stargazers_count - a.stargazers_count)
      .slice(0, 5).map((repo) => [repo.name, `${format(repo.stargazers_count)} stars · ${format(repo.forks_count)} forks`, publicGitHubLink(repo.html_url)]), 'No non-fork public repositories listed.');
    stats('profile-stats', [
      ['Public repositories', profile ? format(profile.public_repos) : 'Unavailable'],
      ['Followers', profile ? format(profile.followers) : 'Unavailable'],
      ['Stars on listed repos', owned ? format(snapshot[0]) : 'Unavailable'],
      ['Forks on listed repos', owned ? format(snapshot[1]) : 'Unavailable'],
      [`Listed repos created in ${year}`, owned ? format(repositories.filter((repo) => repo.created_at?.slice(0, 4) === String(year)).length) : 'Unavailable'],
    ]);
    showSourceStatus(results, 'projects-status', 'projects-retry', 'projects-content');
  } catch {
    if (active !== context) return;
    status('projects-status', 'The public Projects screen could not load. Try again.', true);
    id('projects-retry').hidden = false;
  }
}

async function showCollaboration(context) {
  setLoading('collab-status', 'collab-retry', 'collab-content');
  try {
    const { getCollaborationSources, otherProjects, publicGitHubLink } = await import('./public-github.js');
    const results = await getCollaborationSources(context.user, context.calendar.year);
    if (active !== context) return;
    const [opened, , issues] = results.map((result) => result.value);
    const labels = ['Pull requests opened', 'Authored pull requests merged', 'Issues opened', 'PRs opened that year and reviewed by you'];
    stats('collab-counts', results.map(({ value }, i) => [labels[i], value ? format(value.total_count) : 'Unavailable']));
    const highlights = [[opened, 'Pull request'], [issues, 'Issue']].flatMap(([source, kind]) => {
      const item = source?.items?.[0];
      return item ? [[`${kind} · ${item.title}`, `${format(item.comments)} comments`, publicGitHubLink(item.html_url)]] : [];
    });
    ranked('discussed', highlights, 'No opened pull requests or issues to highlight.');
    const outside = otherProjects(opened?.items ?? [], context.user);
    ranked('outside-repos', outside.slice(0, 7).map(([repo, count]) => [repo, `${format(count)} ${count === 1 ? 'PR' : 'PRs'}`, publicGitHubLink(`https://github.com/${repo}`)]), 'No outside repositories in this sample.');
    showSourceStatus(results, 'collab-status', 'collab-retry', 'collab-content');
  } catch {
    if (active !== context) return;
    status('collab-status', 'The Collaboration screen could not load. Try again.', true);
    id('collab-retry').hidden = false;
  }
}

async function inspectRepository(event) {
  event.preventDefault();
  const context = active;
  const request = ++repoLookup;
  const name = id('repo-name').value.trim();
  id('repo-result').hidden = true;
  if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(name)) {
    status('repo-status', 'Enter a GitHub repository in owner/repository format.', true);
    return;
  }
  status('repo-status', 'Loading the public repository…');
  try {
    const { getRepositorySources } = await import('./public-github.js');
    const results = await getRepositorySources(name, context.calendar.year);
    if (active !== context || request !== repoLookup) return;
    const [repo, languages, matches] = results.map((result) => result.value);
    if (!repo && !languages && !matches) {
      status('repo-status', 'This public repository could not be loaded. Check the name or try again later.', true);
      return;
    }
    const sorted = Object.entries(languages ?? {}).sort((a, b) => b[1] - a[1]);
    const bytes = sorted.reduce((total, [, amount]) => total + amount, 0);
    stats('repo-facts', [
      [`${context.calendar.year} indexed commits`, matches ? `${matches.incomplete_results ? 'Partial · ' : ''}${format(matches.total_count)}` : 'Unavailable'],
      ['Current stars', repo ? format(repo.stargazers_count) : 'Unavailable'],
      ['Current forks', repo ? format(repo.forks_count) : 'Unavailable'],
    ]);
    ranked('repo-languages', sorted.slice(0, 6).map(([language, amount]) => [language, `${(100 * amount / bytes).toFixed(1)}% of code bytes`]), 'No language breakdown available.');
    status('repo-status', repo?.full_name ?? name);
    id('repo-result').hidden = false;
  } catch {
    if (active === context && request === repoLookup) status('repo-status', 'Repository data could not load. Try again.', true);
  }
}

function storyDetails(calendar) {
  const { stats: summary, months, year } = calendar;
  const rhythm = weeklyRhythm(calendar.days);
  const peakTotal = Math.max(...months.map((month) => month.total));
  const peakMonth = peakTotal ? months.findIndex((month) => month.total === peakTotal) : -1;
  const peakDay = summary.total ? rhythm.weekdays.indexOf(Math.max(...rhythm.weekdays)) : -1;
  const weekday = peakDay < 0 ? 'No active weekday' : formatter.format(new Date(Date.UTC(2024, 0, peakDay + 1)));
  const archetype = summary.total === 0 ? 'Quiet Year'
    : summary.longest >= 30 ? 'Steady Builder'
      : rhythm.best?.total >= summary.total * .4 ? 'Sprint Coder'
        : summary.active >= 100 ? 'Momentum Maker'
          : 'Curious Builder';

  const slides = [
    ['The year in code', format(summary.total), `Contributions across ${days(summary.active)} in ${year}.`],
    ['Longest streak', days(summary.longest), 'Your longest run of days with a contribution.'],
    ['Busiest day', dateText(summary.busiest?.key), summary.busiest ? `${format(summary.busiest.count)} contributions on that day.` : 'No contributions appeared on this calendar.'],
    ['Busiest month', peakMonth < 0 ? 'None' : monthName.format(new Date(Date.UTC(year, peakMonth, 1))), peakMonth < 0 ? 'No active months on this calendar.' : `${format(months[peakMonth].total)} contributions that month.`],
    ['Weekly rhythm', weekday, rhythm.best ? `Your strongest seven-day stretch had ${format(rhythm.best.total)} contributions.` : 'Your pattern across all seven weekdays.'],
    ['Coding archetype', archetype, 'A playful title based on your calendar, streak, and activity patterns.'],
  ];

  const badges = [
    ['First contribution', summary.total >= 1, 'Make your first contribution'],
    ['Showed up', summary.active >= 30, '30 active days'],
    ['One week strong', summary.longest >= 7, '7-day streak'],
    ['Month of momentum', summary.longest >= 30, '30-day streak'],
    ['Century club', summary.total >= 100, '100 contributions'],
    ['Four-digit year', summary.total >= 1000, '1,000 contributions'],
  ];
  return { archetype, slides, badges };
}

function displayChapter(value, animate = true) {
  const slides = active.details.slides;
  chapter = value;
  const [label, headline, caption] = slides[chapter];
  id('story-kicker').textContent = label;
  id('story-value').textContent = headline;
  id('story-caption').textContent = caption;
  id('story-panel').style.setProperty('--story-tone', ['#4566dc', '#3e78c9', '#535dce', '#4b71d8', '#5962c7', '#485edd'][chapter]);
  for (const [i, button] of [...id('story-progress').children].entries()) {
    if (i === chapter) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  id('story-prev').disabled = chapter === 0;
  id('story-next').disabled = chapter === slides.length - 1;
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    id('story-slide').animate([{ opacity: .4, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.22,.8,.22,1)' });
  }
}

function pause() {
  clearInterval(timer);
  timer = undefined;
  id('story-play').textContent = 'Play story';
}

function showStory(context) {
  const chapters = context.details.slides.map(([title], i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.chapter = i;
    button.setAttribute('aria-label', title);
    return button;
  });
  id('story-progress').replaceChildren(...chapters);
  stats('badges', context.details.badges.map(([label, achieved, description]) => [label, achieved ? 'Unlocked' : description]));
  displayChapter(0, false);
}

const cardSizes = { wide: [1200, 630], square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] };

function fittedText(ctx, text, x, y, size, width, color, weight = 750, family = 'system-ui, sans-serif') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${family}`;
  const length = ctx.measureText(text).width;
  if (length > width) ctx.font = `${weight} ${Math.floor(size * width / length)}px ${family}`;
  ctx.fillText(text, x, y);
}

function drawCard(canvas, context, slide = null, progress = 0) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const { user, calendar, details, cardTheme } = context;
  const { palette, ink, accent, muted, display } = cardTheme;
  const { stats: summary } = calendar;
  const m = Math.round(w * .075);
  const room = w - m * 2;
  const glow = ctx.createLinearGradient(0, h, w, 0);
  glow.addColorStop(0, '#fffaf0');
  glow.addColorStop(1, '#e6ebff');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  const edge = Math.round(w * .026);
  ctx.strokeStyle = '#c0cbea';
  ctx.lineWidth = Math.max(1, w * .0015);
  ctx.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  ctx.fillStyle = accent;
  ctx.fillRect(m, h * .12, w * .026, w * .026);
  fittedText(ctx, `GITHUB WRAPPED  /  ${calendar.year}`, m + w * .043, h * .12 + w * .022, w * .023, room - w * .05, accent, 650);
  fittedText(ctx, `@${user}`, m, h * .30, w * .096, room, ink, 400, display);

  if (slide) {
    fittedText(ctx, slide[0], m, h * .43, w * .037, room, muted, 650);
    fittedText(ctx, slide[1], m, h * .59, w * .155, room, accent, 400, display);
    fittedText(ctx, slide[2], m, h * .69, w * .034, room, muted, 520);
  } else {
    fittedText(ctx, format(summary.total), m, h * .48, w * .155, room, accent, 400, display);
    fittedText(ctx, 'contributions', m, h * .54, w * .032, room, muted, 550);
  }

  const cell = room / calendar.weeks;
  calendar.days.forEach((day, i) => {
    const index = i + calendar.firstWeekday;
    ctx.fillStyle = palette[day.level] ?? palette[0];
    ctx.fillRect(m + Math.floor(index / 7) * cell, h * (slide ? .74 : .59) + (index % 7) * cell, cell * .72, cell * .72);
  });

  if (slide) {
    ctx.fillStyle = accent;
    ctx.fillRect(m, h * .93, room * progress, Math.max(4, w * .007));
  } else {
    const values = [[format(summary.active), 'ACTIVE DAYS'], [days(summary.longest), 'LONGEST STREAK'], [details.archetype, 'ARCHETYPE']];
    values.forEach(([value, label], index) => {
      const x = m + index * room / 3;
      fittedText(ctx, value, x, h * .88, w * .044, room / 3 - 10, ink);
      fittedText(ctx, label, x, h * .93, w * .022, room / 3 - 10, muted, 600);
    });
  }
}

function displayCard(context) {
  const canvas = id('share-card');
  const type = id('card-format').value;
  const [width, height] = cardSizes[type];
  canvas.width = width;
  canvas.height = height;
  canvas.dataset.format = type;
  canvas.setAttribute('aria-label', `${context.calendar.year} share card for @${context.user}`);
  drawCard(canvas, context);
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function recordStory(context) {
  if (videoBusy) return;
  const button = id('download-video');
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 960;
  if (!canvas.captureStream || typeof MediaRecorder !== 'function') {
    status('media-status', 'Video export is unavailable in this browser. Choose a PNG instead.', true);
    return;
  }

  const slides = context.details.slides;
  const duration = 1500;
  drawCard(canvas, context, slides[0]);
  const stream = canvas.captureStream(20);
  const codec = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((name) => MediaRecorder.isTypeSupported(name));
  let recorder;
  try {
    recorder = new MediaRecorder(stream, codec ? { mimeType: codec } : undefined);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    status('media-status', 'Video export is unavailable in this browser. Choose a PNG instead.', true);
    return;
  }

  videoBusy = true;
  button.disabled = true;
  status('media-status', 'Rendering your nine-second story…');
  const chunks = [];
  const start = performance.now();
  let aborted = false;
  const interval = setInterval(() => {
    const elapsed = performance.now() - start;
    const index = Math.floor(elapsed / duration);
    if (index >= slides.length) {
      if (recorder.state === 'recording') recorder.stop();
      return;
    }
    drawCard(canvas, context, slides[index], elapsed / (slides.length * duration));
  }, 50);

  function cleanup() {
    clearInterval(interval);
    stream.getTracks().forEach((track) => track.stop());
    videoBusy = button.disabled = false;
  }

  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size) chunks.push(event.data);
  });
  recorder.addEventListener('stop', () => {
    cleanup();
    if (!aborted && chunks.length) {
      const type = recorder.mimeType || chunks[0].type;
      download(new Blob(chunks, { type }), `${context.user}-${context.calendar.year}-story.${type.includes('mp4') ? 'mp4' : 'webm'}`);
      if (active === context) status('media-status', 'Story video downloaded.');
    }
  }, { once: true });
  recorder.addEventListener('error', () => {
    aborted = true;
    cleanup();
    if (active === context) status('media-status', 'The browser could not render this video.', true);
  }, { once: true });
  try {
    recorder.start();
  } catch {
    cleanup();
    status('media-status', 'The browser could not start the video export.', true);
  }
}

export function openExtra(view, user, calendar) {
  const context = { view, user, calendar };
  active = context;
  if (view === 'projects') {
    id('repo-result').hidden = true;
    status('repo-status');
    showProjects(context);
  }
  if (view === 'collaboration') showCollaboration(context);
  if (view === 'story' || view === 'share') context.details = storyDetails(calendar);
  if (view === 'story') showStory(context);
  if (view === 'share') {
    const style = getComputedStyle(document.documentElement);
    const value = (name) => style.getPropertyValue(name).trim();
    context.cardTheme = {
      palette: Array.from({ length: 5 }, (_, index) => value(`--cell-${index}`)),
      ink: value('--ink'), accent: value('--accent'), muted: value('--muted'), display: value('--display'),
    };
    displayCard(context);
    if (document.fonts.status === 'loading') document.fonts.ready.then(() => {
      if (active === context) displayCard(context);
    });
    status('media-status');
  }
  return () => {
    pause();
    if (active === context) active = null;
  };
}

id('projects-retry').addEventListener('click', () => showProjects(active));
id('collab-retry').addEventListener('click', () => showCollaboration(active));
id('repo-form').addEventListener('submit', inspectRepository);

function selectChapter(index) {
  pause();
  if (index >= 0 && index < active.details.slides.length) displayChapter(index);
}
id('story-progress').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) selectChapter(Number(button.dataset.chapter));
});
id('story-prev').addEventListener('click', () => selectChapter(chapter - 1));
id('story-next').addEventListener('click', () => selectChapter(chapter + 1));
id('story-panel').addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    selectChapter(chapter + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
id('story-play').addEventListener('click', () => {
  if (timer) {
    pause();
    return;
  }
  const length = active.details.slides.length;
  if (chapter === length - 1) displayChapter(0);
  id('story-play').textContent = 'Pause story';
  timer = setInterval(() => chapter >= length - 1 ? pause() : displayChapter(chapter + 1), 3900);
});

id('card-format').addEventListener('change', () => displayCard(active));
id('download-card').addEventListener('click', () => {
  const { user, calendar } = active;
  const type = id('card-format').value;
  id('share-card').toBlob((blob) => {
    if (blob) download(blob, `${user}-${calendar.year}-${type}.png`);
    else status('media-status', 'The image could not be saved.', true);
  }, 'image/png');
});
id('download-video').addEventListener('click', () => recordStory(active));
id('copy-markdown').addEventListener('click', async () => {
  const url = new URL(location.href);
  for (const name of ['view', 'compare', 'with']) url.searchParams.delete(name);
  try {
    await navigator.clipboard.writeText(`[My ${active.calendar.year} GitHub Wrapped](${url.href})`);
    status('media-status', 'README link copied.');
  } catch {
    status('media-status', 'Could not copy the README link. You can copy the recap URL from the address bar.', true);
  }
});
