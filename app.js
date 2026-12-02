import {
  currentYear, today, years, normalizeUser, validUser, validYear,
  readStorage, writeStorage, getCalendar, makeCalendar, summarize, weeklyRhythm,
} from './calendar.js';

const byId = (id) => document.getElementById(id);
const home = byId('home');
const workspace = byId('workspace');
const form = byId('lookup');
const username = byId('username');
const yearInput = byId('year');
const submit = byId('submit');
const compareInput = byId('compare-year');
const compareUser = byId('compare-user');
const displayNumber = new Intl.NumberFormat('en');
const displayDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const displayMonth = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const screens = ['overview', 'activity', 'projects', 'collaboration', 'compare', 'story', 'share'];
const extraScreens = new Set(['projects', 'collaboration', 'story', 'share']);
const views = document.querySelectorAll('[data-view]');
const recentKey = 'github-wrapped:recent';
let route;
let calendar;
let currentKey;
let lookupId = 0;
let comparisonId = 0;
let extraId = 0;
let closeExtra;
let sampleDrawn = false;
let activityReady = false;
let overviewReady = false;

const format = (value) => displayNumber.format(value);
const daysLabel = (count) => `${format(count)} ${count === 1 ? 'day' : 'days'}`;
const contributions = (count) => `${format(count)} ${count === 1 ? 'contribution' : 'contributions'}`;
const monthDate = (index) => new Date(Date.UTC(2024, index, 1));
const bestMonth = (months) => months.reduce((best, month, i) => month.total > (months[best]?.total ?? 0) ? i : best, -1);

for (const value of years) yearInput.add(new Option(value, value));

function readRoute(url = new URL(location.href)) {
  const search = url.searchParams;
  const year = Number(search.get('year'));
  const comparison = Number(search.get('compare'));
  const view = search.get('view');
  const peer = normalizeUser(search.get('with') ?? '');
  return {
    user: normalizeUser(search.get('user') ?? ''),
    year: validYear(year) ? year : currentYear,
    view: screens.includes(view) ? view : 'overview',
    comparison: validYear(comparison) ? comparison : null,
    peer: validUser(peer) ? peer : '',
  };
}

function hrefFor({ user, year, view, comparison, peer }) {
  if (!user) return './';
  const query = new URLSearchParams({ user, year });
  if (view !== 'overview') query.set('view', view);
  if (comparison && (comparison !== year || peer)) query.set('compare', comparison);
  if (peer) query.set('with', peer);
  return `?${query}`;
}

function notify(id, text = '', error = false) {
  const node = byId(id);
  node.textContent = text;
  node.toggleAttribute('data-error', error);
}

function drawCalendar(id, data) {
  const canvas = byId(id);
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.ceil(data.weeks * 12 * scale);
  canvas.height = Math.ceil(84 * scale);
  canvas.setAttribute('aria-label', `${data.year} contribution calendar, ${contributions(data.stats.total)} across ${daysLabel(data.stats.active)}`);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  const style = getComputedStyle(canvas);
  const colors = Array.from({ length: 5 }, (_, index) => style.getPropertyValue(`--cell-${index}`).trim());
  data.days.forEach((day, i) => {
    const index = i + data.firstWeekday;
    ctx.fillStyle = colors[day.level] ?? colors[0];
    ctx.fillRect(Math.floor(index / 7) * 12, (index % 7) * 12, 9, 9);
  });
}

function drawSample() {
  if (sampleDrawn) return;
  sampleDrawn = true;
  const sample = makeCalendar(currentYear, [], (i) => {
    const score = (Math.imul(i + 73, 2654435761) >>> 19) % 100;
    const wave = 15 * Math.sin(i / 12) + 12 * Math.cos(i / 27);
    const level = Math.max(0, Math.min(4, Math.floor((score + wave - 20) / 18)));
    return { count: level * (1 + score % 3), level };
  });
  drawCalendar('preview-calendar', sample);
  byId('preview-year').textContent = sample.year;
  byId('preview-total').textContent = format(sample.stats.total);
  byId('preview-active').textContent = format(sample.stats.active);
  byId('preview-streak').textContent = daysLabel(sample.stats.longest);
  const month = bestMonth(sample.months);
  byId('preview-month').textContent = month < 0 ? 'None' : displayMonth.format(monthDate(month));
  byId('preview').hidden = false;
}

function renderRecents() {
  const recents = readStorage(recentKey).filter((item) => typeof item?.user === 'string' && validUser(item.user) && validYear(item.year));
  const links = recents.map((item) => {
    const link = document.createElement('a');
    link.href = hrefFor({ ...item, view: 'overview' });
    link.textContent = `@${item.user} · ${item.year}`;
    link.dataset.recap = '';
    return link;
  });
  byId('recent-list').replaceChildren(...links);
  byId('recent').hidden = !links.length;
}

function rememberRecent({ user, year }) {
  const others = readStorage(recentKey).filter((item) => item?.user !== user || item?.year !== year);
  writeStorage(recentKey, [{ user, year }, ...others].slice(0, 4));
}

function renderOverview() {
  if (overviewReady) return;
  overviewReady = true;
  const { stats } = calendar;
  drawCalendar('calendar', calendar);
  byId('total').textContent = format(stats.total);
  byId('active').textContent = format(stats.active);
  byId('streak').textContent = daysLabel(stats.longest);
  byId('busiest').textContent = stats.busiest ? `${displayDay.format(new Date(stats.busiest.key))} · ${format(stats.busiest.count)}` : 'None';
  const month = bestMonth(calendar.months);
  byId('best-month').textContent = month < 0 ? 'None' : `${displayMonth.format(monthDate(month))} · ${format(calendar.months[month].total)}`;
}

function showDay(value) {
  const day = calendar.days.find((item) => item.key === value);
  byId('day-total').textContent = day ? format(day.count) : '';
  notify('day-detail', day ? `${day.count === 1 ? 'contribution' : 'contributions'} on ${displayDay.format(new Date(day.key))}` : 'Choose a date in this recap.');
}

function showMonth(index) {
  const month = calendar.months[index];
  for (const button of byId('months').children) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.month) === index));
  }
  notify('month-detail', `${fullMonth.format(monthDate(index))} · ${contributions(month.total)} across ${daysLabel(month.active)}`);
}

function renderActivity() {
  if (activityReady) return;
  activityReady = true;
  const peak = Math.max(1, ...calendar.months.map((month) => month.total));
  const columns = calendar.months.map((month, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.month = i;
    button.disabled = !month.first;
    button.setAttribute('aria-label', `${fullMonth.format(monthDate(i))}, ${contributions(month.total)}`);
    button.style.setProperty('--bar', `${Math.max(3, month.total / peak * 100)}%`);
    const track = document.createElement('span');
    track.className = 'bar-track';
    const label = document.createElement('span');
    label.textContent = displayMonth.format(monthDate(i));
    button.append(track, label);
    return button;
  });
  byId('months').replaceChildren(...columns);
  const day = byId('day');
  day.min = calendar.days[0].key;
  day.max = calendar.days.at(-1).key;
  day.value = calendar.stats.busiest?.key ?? day.min;
  showMonth(Math.max(0, bestMonth(calendar.months)));
  showDay(day.value);
  const { weekdays, best } = weeklyRhythm(calendar.days);
  const peakWeekday = Math.max(1, ...weekdays);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  byId('weekdays').replaceChildren(...weekdays.map((count, i) => {
    const item = document.createElement('div');
    const label = document.createElement('span');
    const amount = document.createElement('strong');
    label.textContent = labels[i];
    amount.textContent = format(count);
    item.style.setProperty('--fill', `${count / peakWeekday * 100}%`);
    item.append(label, amount);
    return item;
  }));
  notify('week-highlight', best
    ? `Best seven days · ${displayDay.format(new Date(best.first))} to ${displayDay.format(new Date(best.last))} · ${contributions(best.total)}`
    : 'No seven-day period with recorded activity yet.');
}

function comparableStats(first, second) {
  const cutoff = first.year === currentYear || second.year === currentYear ? today.slice(5) : '12-31';
  const shortYear = cutoff !== '12-31';
  byId('compare-range').textContent = shortYear
    ? `Jan 1 to ${displayDay.format(new Date(today))} in both years`
    : 'Full calendar years';
  return [summarize(first.days, cutoff), summarize(second.days, cutoff)];
}

function compareYears(allowSameYear, selection) {
  const key = `${route.year}/${allowSameYear}`;
  if (compareInput.dataset.range !== key) {
    compareInput.replaceChildren(...years.filter((value) => allowSameYear || value !== route.year).map((value) => new Option(value, value)));
    compareInput.dataset.range = key;
  }
  compareInput.value = selection;
}

async function renderCompare() {
  const sequence = ++comparisonId;
  const { user, year, comparison, peer } = route;
  const otherUser = peer || user;
  const isPeer = otherUser !== user;
  const defaultYear = isPeer ? year : year === years.at(-1) ? year + 1 : year - 1;
  const selected = comparison && (isPeer || comparison !== year) ? comparison : defaultYear;
  compareUser.value = peer || '';
  compareYears(isPeer, selected);

  const output = byId('compare-result');
  const retry = byId('compare-retry');
  output.hidden = true;
  retry.hidden = true;
  notify('compare-status', 'Loading comparison…');
  try {
    const other = makeCalendar(selected, await getCalendar(otherUser, selected));
    if (sequence !== comparisonId) return;
    const [first, second] = comparableStats(calendar, other);
    const max = Math.max(1, first.total, second.total);
    const labels = isPeer ? [`@${user} · ${year}`, `@${otherUser} · ${selected}`] : [year, selected];
    const bars = [[labels[0], first.total], [labels[1], second.total]].map(([value, total]) => {
      const row = document.createElement('div');
      row.className = 'compare-row';
      row.style.setProperty('--value', `${total / max * 100}%`);
      const label = document.createElement('span');
      label.textContent = value;
      const amount = document.createElement('strong');
      amount.textContent = format(total);
      const track = document.createElement('div');
      track.className = 'compare-track';
      track.setAttribute('aria-hidden', 'true');
      row.append(label, amount, track);
      return row;
    });
    byId('compare-bars').replaceChildren(...bars);
    const diff = first.total - second.total;
    byId('compare-delta').textContent = diff === 0
      ? 'Same number of contributions'
      : `${contributions(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'} ${isPeer ? `for @${user}` : `in ${year}`}`;
    byId('compare-active').textContent = `${format(first.active)} vs ${format(second.active)}`;
    byId('compare-streak').textContent = `${daysLabel(first.longest)} vs ${daysLabel(second.longest)}`;
    notify('compare-status');
    output.hidden = false;
  } catch (error) {
    if (sequence !== comparisonId) return;
    notify('compare-status', error.message, true);
    retry.hidden = false;
  }
}

function updateViewLinks() {
  for (const link of views) {
    link.href = hrefFor({ ...route, view: link.dataset.view });
    if (link.closest('nav')) {
      if (link.dataset.view === route.view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
}

function showScreen(focusTitle) {
  comparisonId++;
  const token = ++extraId;
  closeExtra?.();
  closeExtra = null;
  home.hidden = true;
  workspace.hidden = false;
  for (const screen of screens) byId(screen === 'share' ? 'share-view' : screen).hidden = screen !== route.view;
  updateViewLinks();
  byId('report-title').textContent = `@${route.user}`;
  byId('report-year').textContent = `${route.year} RECAP`;
  byId('profile').href = `https://github.com/${route.user}`;
  byId('share').textContent = 'Copy recap link';
  notify('share-status');
  notify('extra-error');
  if (route.view === 'overview') renderOverview();
  if (route.view === 'activity') renderActivity();
  if (route.view === 'compare') renderCompare();
  if (extraScreens.has(route.view)) {
    import('./extras.js').then(({ openExtra }) => {
      if (token === extraId) closeExtra = openExtra(route.view, route.user, calendar);
    }).catch(() => {
      if (token === extraId) notify('extra-error', 'This screen could not load. Refresh to try again.', true);
    });
  }
  if (focusTitle) {
    byId('report-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function activate(next, focusTitle = false, focusForm = false) {
  const id = ++lookupId;
  comparisonId++;
  extraId++;
  closeExtra?.();
  closeExtra = null;
  route = next;
  if (route.user && validUser(route.user)) {
    const { user, year } = route;
    const key = `${user}/${year}`;
    if (currentKey === key) {
      submit.disabled = false;
      notify('status');
      showScreen(focusTitle);
      return;
    }

    home.hidden = false;
    workspace.hidden = true;
    username.value = user;
    yearInput.value = year;
    notify('status', 'Loading the contribution calendar…');
    submit.disabled = true;
    try {
      const entries = await getCalendar(user, year);
      if (id !== lookupId) return;
      calendar = makeCalendar(year, entries);
      currentKey = key;
      overviewReady = activityReady = false;
      rememberRecent(route);
      notify('status');
      showScreen(focusTitle);
    } catch (error) {
      if (id !== lookupId) return;
      drawSample();
      renderRecents();
      notify('status', error.message, true);
    } finally {
      if (id === lookupId) submit.disabled = false;
    }
    return;
  }

  home.hidden = false;
  workspace.hidden = true;
  submit.disabled = false;
  drawSample();
  renderRecents();
  notify('status', route.user ? 'Enter a valid GitHub username.' : '', Boolean(route.user));
  if (focusForm) {
    username.focus({ preventScroll: true });
    username.select();
    window.scrollTo(0, 0);
  }
}

function navigate(next, focusTitle = false, focusForm = false) {
  history.pushState(null, '', hrefFor(next));
  activate(next, focusTitle, focusForm);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const user = normalizeUser(username.value);
  if (!validUser(user)) {
    notify('status', 'Enter a valid GitHub username.', true);
    username.focus();
    return;
  }
  navigate({ user, year: Number(yearInput.value), view: 'overview', comparison: null }, true);
});

byId('example').addEventListener('click', () => {
  username.value = 'torvalds';
  form.requestSubmit();
});

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-view], a[data-recap], a[data-home]');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(readRoute(new URL(link.href)), !link.closest('nav'), link.hasAttribute('data-home'));
});

window.addEventListener('popstate', () => activate(readRoute()));

byId('months').addEventListener('click', (event) => {
  const button = event.target.closest('[data-month]');
  if (!button || button.disabled) return;
  const index = Number(button.dataset.month);
  const day = byId('day');
  day.value = calendar.months[index].first;
  showMonth(index);
  showDay(day.value);
});

byId('day').addEventListener('change', (event) => showDay(event.target.value));

compareUser.addEventListener('input', () => {
  const value = normalizeUser(compareUser.value);
  const isPeer = validUser(value) && value !== route.user;
  const nextYear = isPeer ? route.year : route.year === years.at(-1) ? route.year + 1 : route.year - 1;
  const key = `${route.year}/${isPeer}`;
  if (compareInput.dataset.range !== key) compareYears(isPeer, nextYear);
});

byId('compare-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const peer = normalizeUser(compareUser.value);
  if (peer && !validUser(peer)) {
    notify('compare-status', 'Enter a valid GitHub username to compare.', true);
    return;
  }
  route = { ...route, peer: peer === route.user ? '' : peer, comparison: Number(compareInput.value) };
  history.replaceState(null, '', hrefFor(route));
  updateViewLinks();
  renderCompare();
});
compareInput.addEventListener('change', () => byId('compare-form').requestSubmit());

byId('compare-retry').addEventListener('click', renderCompare);

byId('share').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    byId('share').textContent = 'Link copied';
    notify('share-status', 'Recap link copied.');
  } catch {
    byId('share').textContent = 'Copy from the address bar';
  }
});

byId('export').addEventListener('click', () => {
  const csv = ['date,contributions', ...calendar.days.map((day) => `${day.key},${day.count}`)].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${route.user}-${route.year}-contributions.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

activate(readRoute());
