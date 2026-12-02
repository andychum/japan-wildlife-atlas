import { MONTHS, SEASONS, TIMES, dateParts, estimate, monthIndex, monthLabel, summarise } from './model.mjs';

const isFukui = new URLSearchParams(location.search).get('prefecture') !== 'akita';
const data = isFukui ? window.FUKUI : window.ATLAS;
const region = isFukui ? 'Fukui' : 'Akita';
const regionAll = 'All of ' + region;
const alertName = isFukui ? 'Fukui Bear Information' : 'Kumadas';
const alertUrl = isFukui ? 'https://tsukinowaguma.pref.fukui.lg.jp/' : 'https://kumadas.net/';
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('en-GB');
const errorFmt = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const speciesNames = {
  bear: ['Asian black bear', 'ツキノワグマ'],
  boar: ['Wild boar', 'イノシシ'],
  deer: ['Sika deer', 'ニホンジカ'],
};
const defaults = { species: 'bear', area: 'all', year: 'all', season: 'all', time: 'all' };
const state = { ...defaults, mode: 'history', page: 0 };
const svg = 'http://www.w3.org/2000/svg';
const pageSize = 8;
let history;
let mapFocus = null;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function vector(tag, attrs) {
  const node = document.createElementNS(svg, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
function selectedPlace() {
  return state.area === 'all' ? regionAll : data.areas[Number(state.area)].name;
}
function buildTable(headings, rows) {
  const wrap = el('div', undefined, 'table-wrap');
  const table = el('table');
  const head = table.createTHead().insertRow();
  for (const title of headings) {
    const cell = el('th', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of row) {
      const cell = line.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    }
  }
  wrap.append(table);
  return wrap;
}
function renderChart(id, labels, values, shown) {
  const node = $(id);
  const peak = Math.max(...values);
  const elements = labels.map((label, index) => {
    const value = values[index];
    const row = el('div', undefined, 'chart-row');
    if (value > 0 && value === peak) row.classList.add('peak');
    if (!shown(index)) row.classList.add('outside');
    const track = el('span', undefined, 'bar-track');
    track.setAttribute('aria-hidden', 'true');
    const bar = el('span', undefined, 'bar-fill');
    bar.style.setProperty('--pct', peak ? `${100 * value / peak}%` : '0%');
    track.append(bar);
    row.append(el('span', label), track, el('span', shown(index) ? fmt.format(value) : '—'));
    return row;
  });
  node.replaceChildren(...elements);
}
function mapReadout() {
  const active = mapFocus ?? (state.area === 'all' ? null : Number(state.area));
  $('map-readout').textContent = active === null ? regionAll
    : `${data.areas[active].name} · ${fmt.format(history.municipalities[active])} reports`;
}
function selectArea(index) {
  setFilter('area', state.area === String(index) ? 'all' : String(index));
}
document.title = 'Japan Wildlife Atlas · ' + region + ' · Andy Chum';
$('region-label').textContent = region + ' Prefecture';
$('region-title').textContent = 'Wildlife in ' + region;
$('region-ja').textContent = isFukui ? '福井県' : '秋田県';
$('prefecture').value = isFukui ? 'fukui' : 'akita';
$('prefecture').addEventListener('change', event => {
  const url = new URL(location.href);
  if (event.target.value === 'akita') url.searchParams.set('prefecture', 'akita');
  else url.searchParams.delete('prefecture');
  url.hash = '';
  location.assign(url);
});
$('area').options[0].textContent = regionAll;
$('coverage').textContent = `Covers all ${data.areas.length} municipalities for bear reports.`;
$('map').setAttribute('aria-label', 'Interactive map of ' + region + ' municipalities');
$('snapshot-source').textContent = alertName;
$('active-alerts').href = alertUrl;
$('active-alerts').textContent = alertName;
$('official-forecast').hidden = !isFukui;
$('fukui-source').hidden = !isFukui;
$('akita-source').hidden = isFukui;
$('source-coverage').textContent = isFukui
  ? 'Fukui Bear Information public sighting records from January 2022 to November 2026, retrieved on 2 December 2026. The source excludes captures and records withheld by municipalities. Recent sightings may take several days to appear. Missing and exact 00:00 times are shown separately.'
  : 'Kumadas records from 10 April 2022 to 30 November 2026. Calendar years 2022 and 2026 are partial. The current system began operating in July 2024. Exact 00:00 is kept in totals and separated for time comparisons.';
const startLabel = monthLabel(monthIndex(data.modelStart));
const endLabel = monthLabel(monthIndex(data.modelEnd));
$('model-window').textContent = `Estimates require at least 24 prior reports across at least 12 months with reports, plus at least 18 rolling tests at the given lead time. The model uses ${startLabel} through ${endLabel} and counts months without entries as zero reports.`;
if (isFukui) {
  const obama = data.areas.findIndex(area => area.ja === '小浜市');
  $('obama').hidden = false;
  $('obama').addEventListener('click', () => selectArea(obama));
} else {
  $('region-summary-ja').textContent = '秋田県のクマ・イノシシ・ニホンジカの目撃情報を地図とグラフで確認できます。';
  $('region-intro').textContent = 'Explore reported sightings of bears, wild boar and sika deer, and see how monthly report estimates compare with past records.';
  $('year-start').textContent = '2022 · from April';
  $('footer-region').textContent = 'Akita · Sightings through November 2026';
  $('water-first').setAttribute('y', '197');
  $('water-second').setAttribute('y', '212');
}

const mapAreas = data.areas.map((area, index) => {
  $('area').add(new Option(`${area.name} · ${area.ja}`, index));
  const path = vector('path', { d: area.path, class: 'municipality', tabindex: 0, role: 'button' });
  const title = vector('title', {});
  path.append(title);
  path.addEventListener('click', () => selectArea(index));
  path.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectArea(index);
    }
  });
  path.addEventListener('pointerenter', () => { mapFocus = index; mapReadout(); });
  path.addEventListener('pointerleave', () => { mapFocus = null; mapReadout(); });
  path.addEventListener('focus', () => { mapFocus = index; mapReadout(); });
  path.addEventListener('blur', () => { mapFocus = null; mapReadout(); });
  $('map-areas').append(path);
  return { path, title };
});
for (const { name, x, y, dx = 5, dy = -4 } of data.mapLabels) {
  const text = vector('text', { x: x + dx, y: y + dy });
  text.textContent = name;
  $('map-labels').append(vector('circle', { cx: x, cy: y, r: 2.25 }), text);
}
for (const [id, label] of Object.entries(TIMES)) {
  $('time').add(new Option(isFukui && id === 'unverified' ? 'Unverified time' : label, id));
}

function renderMap() {
  const max = Math.max(...history.municipalities);
  $('map-max').textContent = fmt.format(max);
  history.municipalities.forEach((count, index) => {
    const { path, title } = mapAreas[index];
    const selected = state.area === String(index);
    const ratio = max ? (count / max) ** .48 : 0;
    const lightness = 92 - 62 * ratio;
    path.style.fill = `hsl(${140 + 20 * ratio} ${23 + 39 * ratio}% ${lightness}%)`;
    const description = `${data.areas[index].name}: ${fmt.format(count)} reports`;
    title.textContent = description;
    path.setAttribute('aria-label', description);
    path.setAttribute('aria-pressed', selected);
    path.classList.toggle('selected', selected);
  });
  mapReadout();
}
function renderRecords() {
  const pageCount = Math.ceil(history.matching.length / pageSize);
  $('page-label').textContent = pageCount ? `Page ${state.page + 1} of ${fmt.format(pageCount)}` : '0 pages';
  $('previous').disabled = state.page === 0;
  $('next').disabled = state.page + 1 >= pageCount;
  const main = $('records');
  if (!pageCount) {
    main.replaceChildren(el('p', 'No reports match these filters.', 'empty'));
    return;
  }
  const end = history.matching.length - state.page * pageSize;
  const rows = history.matching.slice(Math.max(0, end - pageSize), end).reverse()
    .map(([stamp, area, key]) => {
      const [year, month, day, hour, minute] = dateParts(stamp);
      const time = hour === '00' && minute === '00' ? (isFukui ? 'Unverified' : '00:00 (unverified)') : `${hour}:${minute}`;
      const cells = [`${day} ${MONTHS[month - 1]} ${year}`, time, `${data.areas[area].name} · ${data.areas[area].ja}`];
      if (isFukui) {
        const link = el('a', 'View report');
        link.href = `https://tsukinowaguma.pref.fukui.lg.jp/KUMA/top.aspx?d=${key}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        cells.push(link);
      }
      return cells;
    });
  const headings = ['Date', 'Time (JST)', 'Municipality'];
  if (isFukui) headings.push('Official record');
  main.replaceChildren(buildTable(headings, rows));
}
function monthInWindow(index) {
  if (!isFukui && state.year === '2022' && index < 3) return false;
  if (state.year === '2026' && index === 11) return false;
  return !SEASONS[state.season] || SEASONS[state.season].includes(index + 1);
}
function hourInWindow(index) {
  if (state.time === 'all') return true;
  return { late: index < 6, morning: index >= 6 && index < 12,
    afternoon: index >= 12 && index < 18, evening: index >= 18, unverified: false }[state.time];
}
function renderHistory() {
  history = summarise(data.records[state.species], state, data.areas.length);
  const total = history.matching.length;
  const peak = Math.max(...history.months);
  const peakMonths = MONTHS.filter((_, index) => peak > 0 && history.months[index] === peak);
  $('report-count').textContent = fmt.format(total);
  $('peak-month').textContent = peakMonths.length ? peakMonths.join(', ') : '—';
  $('peak-month-detail').textContent = peak ? `${fmt.format(peak)} reports` : 'No matching reports';
  $('timed-count').textContent = fmt.format(total - history.midnight);
  $('timed-detail').textContent = `${fmt.format(history.midnight)} unverified`;
  const partial = state.year === 'all' || state.year === '2026' || (!isFukui && state.year === '2022');
  const coverageNote = isFukui ? '2026 covers January through November. ' : '2022 and 2026 have partial coverage. ';
  $('month-note').textContent = (partial ? coverageNote : '') + 'A dash indicates a month outside the selected season or coverage.';
  $('hour-note').textContent = history.midnight
    ? `${fmt.format(history.midnight)} entries have missing or exact 00:00 times and are excluded from these bars.`
    : 'Sighting times can be approximate. A dash indicates an hour outside the selected time band.';
  renderMap();
  renderChart('month-chart', MONTHS, history.months, monthInWindow);
  const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
  renderChart('hour-chart', hours, history.hours, hourInWindow);
  renderRecords();
}
function renderCaptures(captures) {
  $('capture-heading').textContent = captures.heading;
  $('capture-caption').textContent = captures.caption;
  $('capture-total').hidden = captures.total === undefined;
  if (captures.total !== undefined) $('capture-total').textContent = `${fmt.format(captures.total)} captures in the published Fukui total`;
  renderChart('capture-chart', captures.entries.map(([label]) => label),
    captures.entries.map(([, count]) => count), () => true);
  $('capture-source').textContent = captures.sourceName;
  $('capture-source').href = captures.sourceUrl;
}
function renderForecast(captures) {
  const cards = $('forecast-cards');
  const validation = $('validation');
  const summary = $('forecast-summary');
  $('forecast-validation').hidden = Boolean(captures);
  $('forecast-explanation').hidden = Boolean(captures);
  $('official-forecast').hidden = !isFukui || Boolean(captures);
  $('forecast-intro-text').hidden = Boolean(captures);
  if (captures) {
    $('forecast-title').textContent = `${speciesNames[state.species][0]} reports · ${regionAll}`;
    summary.hidden = true;
    cards.replaceChildren(el('p', 'An estimate needs a monthly sighting series. The available Fukui capture statistics cannot support one.', 'empty'));
    return;
  }
  const { available, checks } = estimate(
    data.records[state.species], state.area, monthIndex(data.modelStart), monthIndex(data.modelEnd),
  );
  $('forecast-title').textContent = `${speciesNames[state.species][0]} reports · ${selectedPlace()}`;
  const oneMonth = checks?.[0];
  summary.hidden = !oneMonth?.available;
  if (oneMonth?.available) {
    const latest = oneMonth.latestTest;
    summary.textContent = `Average miss across ${oneMonth.tested} one-month tests was ${errorFmt.format(oneMonth.seasonalMAE)} reports. The latest test for ${monthLabel(latest.target)} estimated ${fmt.format(latest.predicted)} against ${fmt.format(latest.actual)} recorded reports.`;
  }
  if (!available) {
    cards.replaceChildren(el('p', `There are too few qualifying sighting reports or past test months for an estimate here. Try a different municipality or all of ${region}.`, 'empty'));
    validation.replaceChildren(el('p', 'The monthly series did not meet the minimum for validation.', 'empty'));
    return;
  }
  cards.replaceChildren(...checks.map(check => {
    const box = el('div', undefined, 'card forecast-month');
    box.append(el('h3', monthLabel(check.target)));
    if (check.available) {
      box.append(el('strong', fmt.format(check.central)),
        el('p', `Exploratory range ${fmt.format(check.low)}–${fmt.format(check.high)} reports`));
    } else {
      box.append(el('p', 'Insufficient forecast history for this month.'));
    }
    return box;
  }));
  const qualified = checks.filter(check => check.available);
  const wins = qualified.filter(check => check.seasonalMAE < check.recentMAE).length;
  const ties = qualified.filter(check => check.seasonalMAE === check.recentMAE).length;
  const result = el('p', `The seasonal model had lower error at ${wins} of ${qualified.length} tested lead times${ties ? `, with ${ties} tied` : ''}.`, 'validation-result');
  validation.replaceChildren(result, buildTable(
    ['Lead time', 'Test months', 'Seasonal model', 'Recent-average comparison'],
    checks.map((check, i) => [`${i + 1} ${i ? 'months' : 'month'}`, check.tested,
      check.available ? errorFmt.format(check.seasonalMAE) : '—',
      check.available ? errorFmt.format(check.recentMAE) : '—']),
  ));
}
function render() {
  $('species-ja').textContent = speciesNames[state.species][1];
  const historical = state.mode === 'history';
  const captures = data.captures?.[state.species];
  $('history').hidden = !historical || Boolean(captures);
  $('captures').hidden = !historical || !captures;
  $('forecast').hidden = historical;
  $('municipality-field').hidden = Boolean(captures);
  $('history-filters').hidden = !historical || Boolean(captures);
  $('capture-filters-note').hidden = !captures;
  $('forecast-filters-note').hidden = historical || Boolean(captures);
  if (isFukui) {
    $('obama').textContent = data.areas[Number(state.area)]?.ja === '小浜市' ? 'Clear Obama City' : 'Show Obama City';
  }
  for (const tab of document.querySelectorAll('[data-mode]')) {
    tab.setAttribute('aria-pressed', tab.dataset.mode === state.mode);
  }
  if (!historical) renderForecast(captures);
  else if (captures) renderCaptures(captures);
  else renderHistory();
}
function setFilter(key, value) {
  state[key] = value;
  $(key).value = value;
  state.page = 0;
  render();
}
for (const key of Object.keys(defaults)) {
  $(key).value = state[key];
  $(key).addEventListener('change', event => setFilter(key, event.target.value));
}
for (const tab of document.querySelectorAll('[data-mode]')) {
  tab.addEventListener('click', () => {
    state.mode = tab.dataset.mode;
    render();
  });
}
$('reset').addEventListener('click', () => {
  Object.assign(state, defaults, { page: 0 });
  for (const key of Object.keys(defaults)) $(key).value = state[key];
  render();
});
$('previous').addEventListener('click', () => {
  if (state.page > 0) {
    state.page--;
    renderRecords();
  }
});
$('next').addEventListener('click', () => {
  if ((state.page + 1) * pageSize < history.matching.length) {
    state.page++;
    renderRecords();
  }
});
render();
