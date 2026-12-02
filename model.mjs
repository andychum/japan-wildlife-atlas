export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const SEASONS = { all: null, spring: [3, 4, 5], summer: [6, 7, 8], autumn: [9, 10, 11], winter: [12, 1, 2] };
export const TIMES = {
  unverified: '00:00 (unverified)',
  late: '00:01–05:59',
  morning: '06:00–11:59',
  afternoon: '12:00–17:59',
  evening: '18:00–23:59',
};

export function dateParts(stamp) {
  const date = String(stamp);
  return [date.slice(0, 4), Number(date.slice(4, 6)), date.slice(6, 8), date.slice(8, 10), date.slice(10, 12)];
}

export function timeBand(stamp) {
  const clock = stamp % 10000;
  if (clock === 0) return 'unverified';
  if (clock < 600) return 'late';
  if (clock < 1200) return 'morning';
  if (clock < 1800) return 'afternoon';
  return 'evening';
}

export function summarise(rows, filters, areaCount) {
  const municipalities = Array(areaCount).fill(0);
  const months = Array(12).fill(0);
  const hours = Array(24).fill(0);
  const matching = [];
  let midnight = 0;
  for (const row of rows) {
    const [stamp, area] = row;
    const year = Math.floor(stamp / 100000000);
    const month = Math.floor(stamp / 1000000) % 100;
    if (filters.year !== 'all' && Number(filters.year) !== year) continue;
    if (SEASONS[filters.season] && !SEASONS[filters.season].includes(month)) continue;
    if (filters.time !== 'all' && timeBand(stamp) !== filters.time) continue;
    municipalities[area]++;
    if (filters.area !== 'all' && Number(filters.area) !== area) continue;
    matching.push(row);
    months[month - 1]++;
    if (stamp % 10000 === 0) midnight++;
    else hours[Math.floor(stamp / 100) % 100]++;
  }
  return { municipalities, months, hours, midnight, matching };
}

export function monthIndex(yearMonth) {
  const [year, month] = yearMonth.split('-').map(Number);
  return year * 12 + month - 1;
}

export function monthLabel(index) {
  return `${MONTHS[index % 12]} ${Math.floor(index / 12)}`;
}

export function monthlySeries(rows, area, first, last) {
  const series = new Map();
  for (let month = first; month <= last; month++) series.set(month, 0);
  for (const [stamp, location] of rows) {
    if (area !== 'all' && Number(area) !== location) continue;
    const month = Math.floor(stamp / 100000000) * 12 + Math.floor(stamp / 1000000) % 100 - 1;
    if (series.has(month)) series.set(month, series.get(month) + 1);
  }
  return series;
}

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

function eligible(series, origin) {
  const nonzero = [...series].filter(([month, count]) => month <= origin && count > 0);
  return nonzero.length >= 12 && nonzero.reduce((sum, [, count]) => sum + count, 0) >= 24;
}

export function seasonalMean(series, target, origin) {
  const past = [12, 24, 36].map(lag => target - lag)
    .filter(month => month <= origin && series.has(month));
  return past.length >= 2 ? average(past.map(month => series.get(month))) : null;
}

function quantile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  return sorted[lower] + (sorted[Math.ceil(position)] - sorted[lower]) * (position - lower);
}

export function estimate(rows, area, start, end) {
  const series = monthlySeries(rows, area, start, end);
  if (!eligible(series, end)) return { available: false };
  const checks = [];
  for (let lead = 1; lead <= 3; lead++) {
    const errors = [];
    const recentErrors = [];
    let latestTest;
    for (let target = start + 24; target <= end; target++) {
      const origin = target - lead;
      const seasonal = seasonalMean(series, target, origin);
      if (seasonal === null || !eligible(series, origin)) continue;
      const recent = average([0, 1, 2].map(lag => series.get(origin - lag)));
      const actual = series.get(target);
      errors.push(actual - seasonal);
      recentErrors.push(Math.abs(actual - recent));
      latestTest = { target, actual, predicted: Math.round(seasonal) };
    }
    const target = end + lead;
    const central = seasonalMean(series, target, end);
    if (central === null || errors.length < 18) {
      checks.push({ target, available: false, tested: errors.length });
      continue;
    }
    checks.push({
      target,
      available: true,
      tested: errors.length,
      central: Math.round(central),
      low: Math.max(0, Math.floor(central + Math.min(0, quantile(errors, .1)))),
      high: Math.ceil(central + Math.max(0, quantile(errors, .9))),
      seasonalMAE: average(errors.map(Math.abs)),
      recentMAE: average(recentErrors),
      latestTest,
    });
  }
  return { available: checks.some(check => check.available), checks };
}
