import { SEASONS, TIMES, dateParts, estimate, monthIndex, summarise } from './model.mjs';
import { copy } from './locale.mjs';

const isFukui = new URLSearchParams(location.search).get('prefecture') !== 'akita';
const data = isFukui ? window.FUKUI : window.ATLAS;
const region = copy.regionName(isFukui);
const regionAll = copy.regionAll(region);
const alertName = copy.alertName(isFukui);
const lang = document.documentElement.lang;
const alertUrl = isFukui ? 'https://tsukinowaguma.pref.fukui.lg.jp/' : 'https://kumadas.net/';
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat(lang);
const errorFmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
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
  return state.area === 'all' ? regionAll : copy.areaName(data.areas[Number(state.area)]);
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
    : copy.mapReadout(copy.areaName(data.areas[active]), fmt.format(history.municipalities[active]));
}
function selectArea(index) {
  setFilter('area', state.area === String(index) ? 'all' : String(index));
}
document.title = copy.pageTitle(region);
$('region-label').textContent = copy.regionLabel(region);
$('region-title').textContent = copy.regionTitle(region);
const companionRegionLabel = $('region-ja');
if (companionRegionLabel) companionRegionLabel.textContent = isFukui ? '福井県' : '秋田県';
const languageLink = $('language-link');
const alternatePage = new URL(languageLink.href);
alternatePage.search = location.search;
languageLink.href = alternatePage.href;
$('prefecture').value = isFukui ? 'fukui' : 'akita';
$('prefecture').addEventListener('change', event => {
  const url = new URL(location.href);
  if (event.target.value === 'akita') url.searchParams.set('prefecture', 'akita');
  else url.searchParams.delete('prefecture');
  url.hash = '';
  location.assign(url);
});
$('area').options[0].textContent = regionAll;
$('coverage').textContent = copy.coverage(data.areas.length);
$('map').setAttribute('aria-label', copy.mapLabel(region));
$('snapshot-source').textContent = alertName;
$('active-alerts').href = alertUrl;
$('active-alerts').textContent = alertName;
$('official-forecast').hidden = !isFukui;
$('fukui-source').hidden = !isFukui;
$('akita-source').hidden = isFukui;
$('source-coverage').textContent = copy.sourceCoverage(isFukui);
const startLabel = copy.monthLabel(monthIndex(data.modelStart));
const endLabel = copy.monthLabel(monthIndex(data.modelEnd));
$('model-window').textContent = copy.modelWindow(startLabel, endLabel);
if (isFukui) {
  const obama = data.areas.findIndex(area => area.ja === '小浜市');
  $('obama').hidden = false;
  $('obama').addEventListener('click', () => selectArea(obama));
} else {
  const companionIntro = $('region-summary-ja');
  if (companionIntro) companionIntro.textContent = '秋田県のクマ・イノシシ・ニホンジカの目撃情報を地図とグラフで確認できます。';
  $('region-intro').textContent = copy.akitaIntro;
  $('year-start').textContent = copy.akitaYearStart;
  $('footer-region').textContent = copy.akitaFooter;
  $('water-first').setAttribute('y', '197');
  $('water-second').setAttribute('y', '212');
}

const mapAreas = data.areas.map((area, index) => {
  $('area').add(new Option(copy.areaOption(area), index));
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
  text.textContent = copy.areaName(data.areas.find(area => area.name === name));
  $('map-labels').append(vector('circle', { cx: x, cy: y, r: 2.25 }), text);
}
for (const [id, label] of Object.entries(TIMES)) {
  $('time').add(new Option(id === 'unverified' ? copy.timeFilterUnverified(isFukui) : label, id));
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
    const description = copy.mapDescription(copy.areaName(data.areas[index]), fmt.format(count));
    title.textContent = description;
    path.setAttribute('aria-label', description);
    path.setAttribute('aria-pressed', selected);
    path.classList.toggle('selected', selected);
  });
  mapReadout();
}
function renderRecords() {
  const pageCount = Math.ceil(history.matching.length / pageSize);
  $('page-label').textContent = pageCount ? copy.pages(state.page + 1, fmt.format(pageCount)) : copy.noPages;
  $('previous').disabled = state.page === 0;
  $('next').disabled = state.page + 1 >= pageCount;
  const main = $('records');
  if (!pageCount) {
    main.replaceChildren(el('p', copy.noReports, 'empty'));
    return;
  }
  const end = history.matching.length - state.page * pageSize;
  const rows = history.matching.slice(Math.max(0, end - pageSize), end).reverse()
    .map(([stamp, area, key]) => {
      const [year, month, day, hour, minute] = dateParts(stamp);
      const time = hour === '00' && minute === '00' ? copy.timeUnverified(isFukui) : `${hour}:${minute}`;
      const cells = [copy.dateLabel(year, month, day), time, copy.areaOption(data.areas[area])];
      if (isFukui) {
        const link = el('a', copy.reportLink);
        link.href = `https://tsukinowaguma.pref.fukui.lg.jp/KUMA/top.aspx?d=${key}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        cells.push(link);
      }
      return cells;
    });
  const headings = [...copy.recordHeadings];
  if (isFukui) headings.push(copy.officialRecord);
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
  const peakMonths = copy.months.filter((_, index) => peak > 0 && history.months[index] === peak);
  $('report-count').textContent = fmt.format(total);
  $('peak-month').textContent = peakMonths.length ? peakMonths.join(lang === 'ja' ? '・' : ', ') : '—';
  $('peak-month-detail').textContent = peak ? copy.peakDetail(fmt.format(peak)) : copy.noMatching;
  $('timed-count').textContent = fmt.format(total - history.midnight);
  $('timed-detail').textContent = copy.timedDetail(fmt.format(history.midnight));
  const partial = state.year === 'all' || state.year === '2026' || (!isFukui && state.year === '2022');
  $('month-note').textContent = (partial ? copy.partialCoverage(isFukui) : '') + copy.monthNote;
  $('hour-note').textContent = history.midnight
    ? copy.hourUnverified(fmt.format(history.midnight))
    : copy.hourNote;
  renderMap();
  renderChart('month-chart', copy.months, history.months, monthInWindow);
  const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
  renderChart('hour-chart', hours, history.hours, hourInWindow);
  renderRecords();
}
function renderCaptures(captures) {
  const labels = copy.captures?.[state.species] ?? captures;
  $('capture-heading').textContent = labels.heading;
  $('capture-caption').textContent = labels.caption;
  $('capture-total').hidden = captures.total === undefined;
  if (captures.total !== undefined) $('capture-total').textContent = copy.captureTotal(fmt.format(captures.total));
  renderChart('capture-chart', captures.entries.map(([label]) => labels.label ? labels.label(label) : label),
    captures.entries.map(([, count]) => count), () => true);
  $('capture-source').textContent = labels.sourceName;
  $('capture-source').href = captures.sourceUrl;
}
function renderForecast(captures) {
  const cards = $('forecast-cards');
  const validation = $('validation');
  const summary = $('forecast-summary');
  const species = speciesNames[state.species][lang === 'ja' ? 1 : 0];
  $('forecast-validation').hidden = Boolean(captures);
  $('forecast-explanation').hidden = Boolean(captures);
  $('official-forecast').hidden = !isFukui || Boolean(captures);
  $('forecast-intro-text').hidden = Boolean(captures);
  if (captures) {
    $('forecast-title').textContent = copy.forecastTitle(species, regionAll);
    summary.hidden = true;
    cards.replaceChildren(el('p', copy.capturesOnly, 'empty'));
    return;
  }
  const { available, checks } = estimate(
    data.records[state.species], state.area, monthIndex(data.modelStart), monthIndex(data.modelEnd),
  );
  $('forecast-title').textContent = copy.forecastTitle(species, selectedPlace());
  const oneMonth = checks?.[0];
  summary.hidden = !oneMonth?.available;
  if (oneMonth?.available) {
    const latest = oneMonth.latestTest;
    summary.textContent = copy.forecastSummary(oneMonth.tested, errorFmt.format(oneMonth.seasonalMAE),
      copy.monthLabel(latest.target), fmt.format(latest.predicted), fmt.format(latest.actual));
  }
  if (!available) {
    cards.replaceChildren(el('p', copy.forecastUnavailable(region), 'empty'));
    validation.replaceChildren(el('p', copy.validationUnavailable, 'empty'));
    return;
  }
  cards.replaceChildren(...checks.map(check => {
    const box = el('div', undefined, 'card forecast-month');
    box.append(el('h3', copy.monthLabel(check.target)));
    if (check.available) {
      box.append(el('strong', fmt.format(check.central)),
        el('p', copy.forecastRange(fmt.format(check.low), fmt.format(check.high))));
    } else {
      box.append(el('p', copy.insufficientMonth));
    }
    return box;
  }));
  const qualified = checks.filter(check => check.available);
  const wins = qualified.filter(check => check.seasonalMAE < check.recentMAE).length;
  const ties = qualified.filter(check => check.seasonalMAE === check.recentMAE).length;
  const result = el('p', copy.forecastResult(wins, qualified.length, ties), 'validation-result');
  validation.replaceChildren(result, buildTable(
    copy.validationHeadings,
    checks.map((check, i) => [copy.leadTime(i + 1), check.tested,
      check.available ? errorFmt.format(check.seasonalMAE) : '—',
      check.available ? errorFmt.format(check.recentMAE) : '—']),
  ));
}
function render() {
  const companionSpecies = $('species-ja');
  if (companionSpecies) companionSpecies.textContent = speciesNames[state.species][1];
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
    $('obama').textContent = copy.obama(data.areas[Number(state.area)]?.ja === '小浜市');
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
