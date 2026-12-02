const byId = (id) => document.getElementById(id);
const form = byId('lookup');
const username = byId('username');
const year = byId('year');
const submit = byId('submit');
const report = byId('report');
const share = byId('share');
const status = byId('status');
const now = new Date();
const currentYear = now.getFullYear();
const today = Date.UTC(currentYear, now.getMonth(), now.getDate());
const oneDay = 86_400_000;
const number = new Intl.NumberFormat();
const monthName = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

for (let value = currentYear; value >= 2008; value--) {
  year.add(new Option(value, value));
}

function calendarDays(value, entries = []) {
  const counts = new Map(entries.map((entry) => [entry.date, entry]));
  const days = [];
  const end = Date.UTC(value + 1, 0, 1);
  for (let time = Date.UTC(value, 0, 1); time < end; time += oneDay) {
    const date = new Date(time);
    const key = date.toISOString().slice(0, 10);
    const entry = counts.get(key);
    const count = time <= today && Number.isSafeInteger(entry?.count) ? Math.max(entry.count, 0) : 0;
    days.push({ date, key, count, time, level: count ? Math.min(4, Math.max(1, entry.level || 1)) : 0 });
  }
  return days;
}

function recap(days) {
  let total = 0;
  let active = 0;
  let streak = 0;
  let longest = 0;
  let busiest;
  for (const day of days) {
    total += day.count;
    if (day.count) active++;
    streak = day.count ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    if (day.count > (busiest?.count ?? 0)) busiest = day;
  }
  return { total, active, longest, busiest };
}

function render(value, entries, user) {
  const days = calendarDays(value, entries);
  const firstDay = days[0].date.getUTCDay();
  const weeks = Math.ceil((days.length + firstDay) / 7);
  const squares = document.createDocumentFragment();
  const months = document.createDocumentFragment();
  const summary = recap(days);
  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('span');
    empty.className = 'empty';
    empty.setAttribute('aria-hidden', 'true');
    squares.append(empty);
  }

  days.forEach(({ date, key, count, time, level }, index) => {
    const square = document.createElement('span');
    square.setAttribute('aria-hidden', 'true');
    if (time <= today) {
      square.dataset.level = level;
      square.title = `${key} · ${number.format(count)} ${count === 1 ? 'contribution' : 'contributions'}`;
    } else {
      square.className = 'empty';
    }
    squares.append(square);

    if (date.getUTCDate() === 1) {
      const label = document.createElement('span');
      label.textContent = monthName.format(date);
      label.style.gridColumn = Math.floor((index + firstDay) / 7) + 1;
      months.append(label);
    }
  });

  report.style.setProperty('--weeks', weeks);
  byId('calendar').replaceChildren(squares);
  byId('calendar').setAttribute('aria-label', `${value} contribution calendar showing ${number.format(summary.total)} contributions across ${number.format(summary.active)} days`);
  byId('months').replaceChildren(months);
  byId('report-title').textContent = user ? `@${user}` : 'Example recap';
  byId('report-year').textContent = value;
  byId('total').textContent = number.format(summary.total);
  byId('active').textContent = number.format(summary.active);
  byId('streak').textContent = `${number.format(summary.longest)} ${summary.longest === 1 ? 'day' : 'days'}`;
  byId('busiest').textContent = summary.busiest ? shortDate.format(summary.busiest.date) : '—';
  share.hidden = !user;
  share.textContent = 'Copy recap link';
}

function message(text = '', error = false) {
  status.textContent = text;
  status.toggleAttribute('data-error', error);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;

  const user = username.value.trim().replace(/^@/, '');
  if (!/^(?=.{1,39}$)[a-z\d]+(?:-[a-z\d]+)*$/i.test(user)) {
    message('Enter a valid GitHub username.', true);
    username.focus();
    return;
  }

  const selectedYear = Number(year.value);
  message('Loading the contribution calendar…');
  submit.disabled = true;
  report.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(`https://github-contributions-api.jogruber.de/v4/${user}?y=${selectedYear}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 404) throw new Error('GitHub user not found. Check the username and try again.');
    if (response.status === 429) throw new Error('Too many requests. Try again in a moment.');
    if (!response.ok) throw new Error('The calendar service is unavailable. Try again in a moment.');
    const data = await response.json();
    if (!Array.isArray(data.contributions)) throw new Error('The calendar service returned an unexpected response.');

    render(selectedYear, data.contributions, user);
    const link = new URL(location.href);
    link.search = new URLSearchParams({ user, year: selectedYear });
    history.replaceState(null, '', link);
    message();
    report.focus();
  } catch (error) {
    message(error instanceof TypeError || error instanceof DOMException
      ? 'Could not reach the calendar service. Try again in a moment.'
      : error.message, true);
  } finally {
    submit.disabled = false;
    report.removeAttribute('aria-busy');
  }
});

byId('example').addEventListener('click', () => {
  username.value = 'torvalds';
  form.requestSubmit();
});

share.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    share.textContent = 'Link copied';
    message('Recap link copied.');
  } catch {
    share.textContent = 'Copy from the address bar';
  }
});

const sample = calendarDays(currentYear).map(({ key }, index) => {
  const score = (Math.imul(index + 73, 2654435761) >>> 19) % 100;
  const weekly = 15 * Math.sin(index / 12) + 12 * Math.cos(index / 27);
  const level = Math.max(0, Math.min(4, Math.floor((score + weekly - 20) / 18)));
  return { date: key, count: level ? level * (1 + score % 3) : 0, level };
});
render(currentYear, sample);

const params = new URLSearchParams(location.search);
const requestedYear = Number(params.get('year'));
if (Number.isInteger(requestedYear) && requestedYear >= 2008 && requestedYear <= currentYear) {
  year.value = requestedYear;
}
if (params.get('user')) {
  username.value = params.get('user');
  form.requestSubmit();
}
