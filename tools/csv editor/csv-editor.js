const grid = document.getElementById('grid');
const copyBtn = document.getElementById('copy-btn');

let headers = ['', '', ''];
let data = [['', '', ''], ['', '', ''], ['', '', '']];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row);
      row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }

  // Pad ragged rows so every row has the same number of columns.
  const width = Math.max(1, ...rows.map(r => r.length));
  rows.forEach(r => { while (r.length < width) r.push(''); });
  return rows.length ? rows : [['']];
}

function toCsv(rows) {
  return rows.map(r => r.map(v => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\r\n');
}

function columnName(i) {
  let name = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) name = String.fromCharCode(65 + (i - 1) % 26) + name;
  return name;
}

const DEFAULT_WIDTH = 140;
const ROW_NUM_WIDTH = 48;
let colWidths = data[0].map(() => DEFAULT_WIDTH);
let sort = null; // { col, dir: 1 | -1 }

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of [].concat(children)) node.append(c);
  return node;
}

function tableWidth() {
  return ROW_NUM_WIDTH + colWidths.reduce((a, b) => a + b, 0);
}

function render() {
  const cols = data[0].length;
  const colgroup = el('colgroup', {}, [
    el('col', { style: `width:${ROW_NUM_WIDTH}px` }),
    ...colWidths.map(w => el('col', { style: `width:${w}px` }))
  ]);

  const head = el('tr', {}, el('th', { className: 'row-num' }));
  for (let c = 0; c < cols; c++) {
    const sortIcon = sort?.col === c ? (sort.dir === 1 ? '↑' : '↓') : '↕';
    const th = el('th', { className: 'col-head' }, [
      el('div', { className: 'col-head__inner' }, [
        el('span', {
          className: 'col-head__name' + (headers[c] ? '' : ' is-placeholder'),
          textContent: headers[c] || columnName(c),
          title: 'Double-click to rename'
        }),
        el('button', { className: 'sort-btn' + (sort?.col === c ? ' is-active' : ''), title: 'Sort by this column', textContent: sortIcon })
      ]),
      el('div', { className: 'resizer' })
    ]);
    head.append(th);
  }

  const rows = data.map((row, r) => {
    const tr = el('tr', {}, el('td', { className: 'row-num', textContent: r + 1 }));
    row.forEach((value, c) => {
      const cell = el('div', { className: 'cell', textContent: value });
      cell.contentEditable = 'plaintext-only';
      cell.addEventListener('input', () => { data[r][c] = cell.textContent; });
      tr.append(el('td', {}, cell));
    });
    return tr;
  });

  grid.style.width = `${tableWidth()}px`;
  grid.replaceChildren(colgroup, head, ...rows);
  applySelection();
}

// Size each column to its longest line of text, between MIN_FIT and MAX_FIT.
const MIN_FIT = 60;
const MAX_FIT = 400;
const CELL_PADDING = 16 + 2; // .cell horizontal padding + border
const HEADER_EXTRA = 24; // sort icon + gap
const measureCtx = document.createElement('canvas').getContext('2d');

function fitWidths() {
  const style = getComputedStyle(grid);
  measureCtx.font = `${style.fontSize} ${style.fontFamily}`;
  return data[0].map((_, c) => {
    let widest = 0;
    for (const row of data) {
      for (const line of row[c].split(/\r?\n/)) {
        widest = Math.max(widest, measureCtx.measureText(line).width);
      }
    }
    // Header text is bold and shares its space with the sort icon.
    measureCtx.font = `600 ${style.fontSize} ${style.fontFamily}`;
    widest = Math.max(widest, measureCtx.measureText(headers[c]).width + HEADER_EXTRA);
    measureCtx.font = `${style.fontSize} ${style.fontFamily}`;
    return Math.round(Math.min(MAX_FIT, Math.max(MIN_FIT, widest + CELL_PADDING)));
  });
}

function load(text) {
  // The first line of the pasted CSV becomes the column titles.
  const rows = parseCsv(text);
  headers = rows.shift();
  data = rows.length ? rows : [headers.map(() => '')];
  colWidths = fitWidths();
  sort = null;
  sel = null;
  render();
}

// ── Sorting ──
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function sortBy(c) {
  const dir = sort?.col === c ? -sort.dir : 1;
  sort = { col: c, dir };
  data.sort((a, b) => {
    // Empty values always go last.
    if (a[c] === '' || b[c] === '') return (a[c] === '') - (b[c] === '');
    return dir * collator.compare(a[c], b[c]);
  });
  sel = null;
  render();
}

// ── Column resizing ──
let resize = null;

document.addEventListener('mousemove', (e) => {
  if (!resize) return;
  colWidths[resize.c] = Math.max(40, resize.startW + e.clientX - resize.startX);
  grid.querySelector('colgroup').children[resize.c + 1].style.width = `${colWidths[resize.c]}px`;
  grid.style.width = `${tableWidth()}px`;
});

// ── Selection ──
// cells: rectangle from anchor (ar, ac) to focus (fr, fc)
// rows:  base (Set, rows kept from earlier ctrl+clicks) plus the range ar..fr (ar null = no range)
// cols:  range ac..fc
let sel = null;
let dragging = false;

function range(a, b) {
  const out = [];
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(i);
  return out;
}

function selectedRows() {
  if (!sel) return [];
  if (sel.mode === 'cells') return range(sel.ar, sel.fr);
  if (sel.mode === 'rows') {
    const set = new Set(sel.base);
    if (sel.ar !== null) range(sel.ar, sel.fr).forEach(r => set.add(r));
    return [...set].filter(r => r < data.length).sort((a, b) => a - b);
  }
  return [];
}

function selectedCols() {
  if (!sel) return [];
  if (sel.mode === 'rows') return range(0, data[0].length - 1);
  return range(sel.ac, sel.fc);
}

function selectedData() {
  const cols = selectedCols();
  if (sel.mode === 'cols') return [cols.map(c => headers[c]), ...data.map(row => cols.map(c => row[c]))];
  return selectedRows().map(r => cols.map(c => data[r][c]));
}

function applySelection() {
  grid.querySelectorAll('.selected').forEach(n => n.classList.remove('selected'));
  if (!sel) return;
  const cols = selectedCols();
  const rows = sel.mode === 'cols' ? range(0, data.length - 1) : selectedRows();
  if (sel.mode === 'cols') cols.forEach(c => grid.rows[0].cells[c + 1]?.classList.add('selected'));
  for (const r of rows) {
    const tr = grid.rows[r + 1];
    if (!tr) continue;
    if (sel.mode === 'rows') tr.cells[0].classList.add('selected');
    for (const c of cols) tr.cells[c + 1]?.classList.add('selected');
  }
}

function cellPos(target) {
  const cell = target.closest?.('td, th');
  if (!cell || !grid.contains(cell)) return null;
  const r = cell.parentElement.rowIndex - 1;
  const c = cell.cellIndex - 1;
  if (r === -1) return c === -1 ? null : { kind: 'header', c };
  return { kind: c === -1 ? 'rownum' : 'cell', r, c };
}

function stopTextSelection() {
  document.activeElement?.blur();
  window.getSelection().removeAllRanges();
  grid.classList.add('dragging');
}

// ── Renaming columns ──
grid.addEventListener('dblclick', (e) => {
  const name = e.target.closest('.col-head__name');
  if (!name) return;
  const c = name.closest('th').cellIndex - 1;
  const input = el('input', { className: 'col-head__input', value: headers[c] });
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    if (save) headers[c] = input.value;
    render();
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') finish(true);
    else if (ev.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  name.replaceWith(input);
  input.focus();
  input.select();
});

grid.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('.col-head__input')) return;

  if (e.target.closest('.sort-btn')) {
    e.preventDefault();
    sortBy(e.target.closest('th').cellIndex - 1);
    return;
  }
  if (e.target.closest('.resizer')) {
    e.preventDefault();
    const c = e.target.closest('th').cellIndex - 1;
    resize = { c, startX: e.clientX, startW: colWidths[c] };
    document.body.classList.add('resizing');
    return;
  }

  const pos = cellPos(e.target);
  if (!pos) return;

  if (pos.kind === 'rownum') {
    e.preventDefault();
    stopTextSelection();
    if (e.shiftKey && sel?.mode === 'rows') {
      if (sel.ar === null) sel.ar = pos.r;
      sel.fr = pos.r;
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl+click adds a row, or removes it if it was already highlighted.
      const current = sel?.mode === 'rows' ? new Set(selectedRows()) : new Set();
      if (current.has(pos.r)) {
        current.delete(pos.r);
        sel = { mode: 'rows', base: current, ar: null, fr: null };
      } else {
        sel = { mode: 'rows', base: current, ar: pos.r, fr: pos.r };
      }
    } else {
      sel = { mode: 'rows', base: new Set(), ar: pos.r, fr: pos.r };
    }
  } else if (pos.kind === 'header') {
    e.preventDefault();
    stopTextSelection();
    if (e.shiftKey && sel?.mode === 'cols') sel.fc = pos.c;
    else sel = { mode: 'cols', ac: pos.c, fc: pos.c };
  } else if (e.shiftKey && sel?.mode === 'cells') {
    e.preventDefault();
    stopTextSelection();
    sel.fr = pos.r; sel.fc = pos.c;
  } else {
    sel = { mode: 'cells', ar: pos.r, ac: pos.c, fr: pos.r, fc: pos.c };
  }
  dragging = true;
  applySelection();
});

grid.addEventListener('mouseover', (e) => {
  if (!dragging || !sel) return;
  const pos = cellPos(e.target);
  if (!pos) return;
  if (sel.mode === 'rows') {
    if (pos.kind === 'header' || sel.ar === null) return;
    sel.fr = pos.r;
  } else if (sel.mode === 'cols') {
    if (pos.kind === 'rownum') return;
    sel.fc = pos.c;
  } else {
    if (pos.kind !== 'cell' || (pos.r === sel.fr && pos.c === sel.fc)) return;
    sel.fr = pos.r; sel.fc = pos.c;
    stopTextSelection();
  }
  applySelection();
});

document.addEventListener('mouseup', () => {
  dragging = false;
  resize = null;
  grid.classList.remove('dragging');
  document.body.classList.remove('resizing');
});

document.addEventListener('mousedown', (e) => {
  if (!grid.contains(e.target) && !e.target.closest?.('.toolbar')) {
    sel = null;
    applySelection();
  }
});

// Ctrl+C copies the highlighted cells, unless text inside a cell is selected.
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'c' || !sel || e.target.matches?.('input')) return;
  const textSel = window.getSelection();
  if (!textSel.isCollapsed && grid.contains(textSel.anchorNode)) return;
  e.preventDefault();
  navigator.clipboard.writeText(toCsv(selectedData()));
});

document.addEventListener('paste', (e) => {
  if (e.target.closest?.('.cell, input')) return; // normal paste inside a cell or title
  e.preventDefault();
  load(e.clipboardData.getData('text/plain'));
});

document.getElementById('paste-btn').addEventListener('click', async () => {
  load(await navigator.clipboard.readText());
});

let copyTimer;
copyBtn.addEventListener('click', async () => {
  await navigator.clipboard.writeText(toCsv([headers, ...data]));
  copyBtn.textContent = 'Copied!';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => copyBtn.textContent = 'Copy CSV', 1500);
});

document.getElementById('add-row-btn').addEventListener('click', () => {
  data.push(data[0].map(() => ''));
  render();
});

function deleteSelectedRows() {
  const remove = new Set(selectedRows());
  if (!remove.size) return;
  const cols = data[0].length;
  data = data.filter((_, r) => !remove.has(r));
  if (!data.length) data.push(Array(cols).fill(''));
  sel = null;
  render();
}

document.getElementById('delete-rows-btn').addEventListener('click', deleteSelectedRows);

// Delete key removes whole rows highlighted via the row numbers.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Delete' && sel?.mode === 'rows' && !e.target.closest?.('.cell, input')) {
    e.preventDefault();
    deleteSelectedRows();
  }
});

document.getElementById('add-col-btn').addEventListener('click', () => {
  headers.push('');
  data.forEach(r => r.push(''));
  colWidths.push(DEFAULT_WIDTH);
  render();
});

render();
