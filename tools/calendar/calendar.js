const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long' });

const today = new Date();
let viewYear = today.getFullYear();
let viewMonth = today.getMonth();

document.getElementById('weekdays').innerHTML = WEEKDAYS.map(d => `<div>${d}</div>`).join('');

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// * * * Day types * * *
// Each type matches days by rule; the first matching type (in list order) wins.
// Later, manually assigned types can be added alongside `rule`.
// * * * Ontario statutory holidays (Employment Standards Act) * * *
// Rules verified against canada-holidays.ca for ON. Dates are the actual
// holiday, not the substitute day when it falls on a weekend.
function nthWeekday(year, month, weekday, n) {
  const first = new Date(year, month, 1);
  return new Date(year, month, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
}
function easterSunday(year) {
  // Anonymous Gregorian algorithm
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}
const holidayCache = new Map();
function ontarioHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const easter = easterSunday(year);
  const may25 = new Date(year, 4, 25);
  const list = [
    ["New Year's Day", new Date(year, 0, 1)],
    ['Family Day', nthWeekday(year, 1, 1, 3)],
    ['Good Friday', new Date(year, easter.getMonth(), easter.getDate() - 2)],
    ['Victoria Day', new Date(year, 4, 25 - (((may25.getDay() - 1 + 7) % 7) || 7))],
    ['Canada Day', new Date(year, 6, 1)],
    ['Labour Day', nthWeekday(year, 8, 1, 1)],
    ['Thanksgiving', nthWeekday(year, 9, 1, 2)],
    ['Christmas Day', new Date(year, 11, 25)],
    ['Boxing Day', new Date(year, 11, 26)],
  ];
  const byTime = new Map(list.map(([name, d]) => [d.getTime(), name]));
  holidayCache.set(year, byTime);
  return byTime;
}

const DAY_TYPES = [
  {
    id: 'today',
    title: 'Today',
    description: 'The current day.',
    color: '#1E1A3A',
    rule: d => sameDay(d, today),
  },
  {
    id: 'stat',
    title: 'Stat holiday',
    description: "Ontario statutory holidays: New Year's Day, Family Day, Good Friday, Victoria Day, Canada Day, Labour Day, Thanksgiving, Christmas Day, Boxing Day.",
    color: '#173A2E',
    rule: d => ontarioHolidays(d.getFullYear()).has(d.getTime()),
  },
];
const COLORS_KEY = 'calendar-type-colors';

function loadColors() {
  try { return JSON.parse(localStorage.getItem(COLORS_KEY)) || {}; } catch { return {}; }
}
function saveColors() {
  const out = {};
  DAY_TYPES.forEach(t => { out[t.id] = t.color; });
  try { localStorage.setItem(COLORS_KEY, JSON.stringify(out)); } catch {}
}

// Pick a readable number colour for a given background: a light tint on dark
// backgrounds, a dark shade on light ones.
function textFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.35
    ? `color-mix(in srgb, ${hex} 30%, #000)`
    : `color-mix(in srgb, ${hex} 25%, #fff)`;
}

function applyTypeColor(type) {
  const root = document.documentElement.style;
  root.setProperty(`--type-${type.id}`, type.color);
  root.setProperty(`--type-${type.id}-text`, textFor(type.color));
}

function typeOf(d) {
  return DAY_TYPES.find(t => t.rule(d));
}

const storedColors = loadColors();
DAY_TYPES.forEach(t => {
  if (/^#[0-9a-f]{6}$/i.test(storedColors[t.id] || '')) t.color = storedColors[t.id];
  applyTypeColor(t);
});

// * * * Legend * * *
const legend = document.getElementById('legend');
const legendBtn = document.getElementById('btn-legend');
const legendList = document.getElementById('legend-list');

function setPinned(pinned) {
  legend.classList.toggle('is-pinned', pinned);
  legendBtn.setAttribute('aria-expanded', pinned);
}

DAY_TYPES.forEach(type => {
  const row = document.createElement('div');
  row.className = 'legend__row';
  row.innerHTML = `
    <span class="legend__title"></span>
    <label class="swatch"><input type="color" aria-label="${type.title} colour"></label>`;
  row.querySelector('.legend__title').textContent = type.title;
  row.title = type.description;
  const swatch = row.querySelector('.swatch');
  const input = swatch.querySelector('input');
  swatch.style.background = type.color;
  input.value = type.color;
  // Keep the menu open while the colour picker is in use
  input.addEventListener('click', () => setPinned(true));
  input.addEventListener('input', () => {
    type.color = input.value;
    swatch.style.background = type.color;
    applyTypeColor(type);
    saveColors();
  });
  legendList.appendChild(row);
});

legendBtn.addEventListener('click', () => setPinned(!legend.classList.contains('is-pinned')));
document.addEventListener('mousedown', e => {
  if (!legend.contains(e.target)) setPinned(false);
});

const viewport = document.getElementById('viewport');
// Selected days, keyed by local-midnight timestamp
let selected = new Set();
// Active drag: { anchor, base, remove } — base is the selection before the drag started
let drag = null;

function paintSelection(grid) {
  const cells = [...grid.children];
  const isSel = i => i >= 0 && i < cells.length && selected.has(+cells[i].dataset.time);
  cells.forEach((cell, i) => {
    const sel = isSel(i);
    const col = i % 7;
    const t = sel && isSel(i - 7);
    const b = sel && isSel(i + 7);
    const l = sel && col > 0 && isSel(i - 1);
    const r = sel && col < 6 && isSel(i + 1);
    cell.classList.toggle('day--selected', sel);
    cell.classList.toggle('join-t', t);
    cell.classList.toggle('join-b', b);
    cell.classList.toggle('join-l', l);
    cell.classList.toggle('join-r', r);

    cell.querySelectorAll('.corner').forEach(c => c.remove());
    const corners = [];
    if (t && l && !isSel(i - 8)) corners.push('tl');
    if (t && r && !isSel(i - 6)) corners.push('tr');
    if (b && l && !isSel(i + 6)) corners.push('bl');
    if (b && r && !isSel(i + 8)) corners.push('br');
    for (const c of corners) {
      const el = document.createElement('span');
      el.className = `corner corner--${c}`;
      cell.appendChild(el);
    }
  });
}

function applyDrag(toTime) {
  const lo = Math.min(drag.anchor, toTime);
  const hi = Math.max(drag.anchor, toTime);
  selected = new Set(drag.base);
  for (const cell of viewport.lastElementChild.children) {
    const t = +cell.dataset.time;
    if (t < lo || t > hi) continue;
    if (drag.remove) selected.delete(t); else selected.add(t);
  }
  paintSelection(viewport.lastElementChild);
}

viewport.addEventListener('mousedown', e => {
  const cell = e.target.closest('.day');
  if (!cell || e.button !== 0) return;
  e.preventDefault();
  const t = +cell.dataset.time;
  if (e.ctrlKey) {
    // Ctrl: add to the existing selection, or remove if starting on a selected day
    drag = { anchor: t, base: new Set(selected), remove: selected.has(t) };
  } else {
    drag = { anchor: t, base: new Set(), remove: false };
  }
  applyDrag(t);
});

viewport.addEventListener('mouseover', e => {
  if (!drag) return;
  const cell = e.target.closest('.day');
  if (cell) applyDrag(+cell.dataset.time);
});

document.addEventListener('mouseup', () => { drag = null; });

const SLIDE_MS = 320;
const SLIDE_GAP = 32; // px between outgoing and incoming month while sliding

function buildGrid() {
  const first = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  const start = new Date(viewYear, viewMonth, 1 - first.getDay());

  document.getElementById('month-name').textContent = monthFmt.format(first);
  document.getElementById('month-year').textContent = viewYear;

  const grid = document.createElement('div');
  grid.className = 'grid';
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const cell = document.createElement('div');
    cell.className = 'day';
    if (d.getMonth() !== viewMonth) cell.classList.add('day--other');
    const type = typeOf(d);
    if (type) {
      cell.dataset.type = type.id;
      cell.style.background = `var(--type-${type.id})`;
    }
    cell.dataset.time = d.getTime();
    const num = document.createElement('span');
    num.className = 'day__num';
    num.textContent = d.getDate();
    if (type) num.style.color = `var(--type-${type.id}-text)`;
    cell.appendChild(num);
    grid.appendChild(cell);
  }
  paintSelection(grid);
  return grid;
}

function shiftMonth(delta) {
  drag = null;
  const d = new Date(viewYear, viewMonth + delta, 1);
  viewYear = d.getFullYear();
  viewMonth = d.getMonth();

  // Drop any grid still sliding out from a previous quick press
  const current = viewport.lastElementChild;
  while (viewport.firstElementChild !== current) viewport.firstElementChild.remove();
  current.getAnimations().forEach(a => a.finish());

  const next = buildGrid();
  viewport.appendChild(next);

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    current.remove();
    return;
  }

  const dist = `calc(${delta > 0 ? '' : '-'}100% ${delta > 0 ? '+' : '-'} ${SLIDE_GAP}px)`;
  const neg = `calc(${delta > 0 ? '-' : ''}100% ${delta > 0 ? '-' : '+'} ${SLIDE_GAP}px)`;
  const opts = { duration: SLIDE_MS, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' };
  current.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${neg})` }], opts)
    .finished.then(() => current.remove(), () => {});
  next.animate([{ transform: `translateX(${dist})` }, { transform: 'translateX(0)' }], opts);
}

document.getElementById('btn-prev').addEventListener('click', () => shiftMonth(-1));
document.getElementById('btn-next').addEventListener('click', () => shiftMonth(1));

document.addEventListener('keydown', e => {
  if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); shiftMonth(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); shiftMonth(1); }
});

viewport.appendChild(buildGrid());
