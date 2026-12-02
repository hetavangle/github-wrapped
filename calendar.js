const dayMs = 86_400_000;
const now = new Date();
export const currentYear = now.getFullYear();
export const today = new Date(Date.UTC(currentYear, now.getMonth(), now.getDate())).toISOString().slice(0, 10);
export const years = Array.from({ length: currentYear - 2007 }, (_, i) => currentYear - i);
export const normalizeUser = (value) => value.trim().replace(/^@/, '').toLowerCase();
export const validUser = (value) => /^(?=.{1,39}$)[a-z\d]+(?:-[a-z\d]+)*$/.test(value);
export const validYear = (value) => Number.isInteger(value) && years.includes(value);

const cacheKey = 'github-wrapped:calendars';
const cacheLifetime = 60 * 60 * 1000;
const emptyDay = { count: 0, level: 0 };
const inFlight = new Map();
let saved;

export function readStorage(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Recaps remain usable when browser storage is unavailable.
  }
}

export async function getCalendar(user, year) {
  const key = `${user}/${year}`;
  saved ??= readStorage(cacheKey);
  const hit = saved.find((item) => item?.key === key && Date.now() - item.time < cacheLifetime && Array.isArray(item.entries));
  if (hit) return hit.entries;
  if (!inFlight.has(key)) {
    const request = fetchCalendar(user, year).then((entries) => {
      saved = [{ key, time: Date.now(), entries }, ...saved.filter((item) => item?.key !== key)].slice(0, 8);
      writeStorage(cacheKey, saved);
      return entries;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, request);
  }
  return inFlight.get(key);
}

async function fetchCalendar(user, year) {
  let response;
  try {
    response = await fetch(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(user)}?y=${year}`, {
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new Error('Could not reach the calendar service. Try again in a moment.');
  }
  if (response.status === 404) throw new Error('GitHub user not found. Check the username and try again.');
  if (response.status === 429) throw new Error('Too many requests. Try again in a moment.');
  if (!response.ok) throw new Error('The calendar service is unavailable. Try again in a moment.');
  const data = await response.json().catch(() => ({}));
  if (!Array.isArray(data?.contributions)) throw new Error('The calendar service returned an unexpected response.');

  // Zero days are filled in when building the calendar, so the cache only needs active days.
  return data.contributions.filter((day) => typeof day?.date === 'string' && Number.isSafeInteger(day.count) && day.count > 0)
    .map(({ date, count, level }) => [date, count, Math.max(1, Math.min(4, Number(level) || 1))]);
}

export function makeCalendar(year, entries, sampleDay) {
  const values = new Map(entries.map(([date, count, level]) => [date, { count, level }]));
  const start = Date.UTC(year, 0, 1);
  const finish = Date.UTC(year + 1, 0, 1);
  const firstWeekday = new Date(start).getUTCDay();
  const weeks = Math.ceil(((finish - start) / dayMs + firstWeekday) / 7);
  const days = [];
  const months = Array.from({ length: 12 }, () => ({ total: 0, active: 0, first: null }));

  for (let time = start; time < finish; time += dayMs) {
    const date = new Date(time);
    const key = date.toISOString().slice(0, 10);
    if (key > today) break;
    const { count, level } = values.get(key) ?? sampleDay?.(days.length) ?? emptyDay;
    const month = months[date.getUTCMonth()];
    month.first ??= key;
    month.total += count;
    if (count) month.active++;
    days.push({ key, count, level });
  }
  return { year, weeks, firstWeekday, days, months, stats: summarize(days) };
}

export function summarize(days, through = '12-31') {
  let total = 0;
  let active = 0;
  let streak = 0;
  let longest = 0;
  let busiest = null;

  for (const day of days) {
    if (day.key.slice(5) > through) break;
    total += day.count;
    if (day.count) active++;
    streak = day.count ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    if (day.count > (busiest?.count ?? 0)) busiest = day;
  }
  return { total, active, longest, busiest };
}

export function weeklyRhythm(days) {
  const weekdays = Array(7).fill(0);
  let total = 0;
  let best = null;
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    weekdays[(new Date(day.key).getUTCDay() + 6) % 7] += day.count;
    total += day.count - (days[i - 7]?.count ?? 0);
    if (i >= 6 && total > (best?.total ?? 0)) best = { total, first: days[i - 6].key, last: day.key };
  }
  return { weekdays, best };
}
