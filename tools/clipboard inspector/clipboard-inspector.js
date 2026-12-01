const output = document.getElementById('output');
const drop = document.getElementById('drop');
let objectUrls = [];

document.addEventListener('paste', (e) => {
  e.preventDefault();
  inspect(e.clipboardData);
});

drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('is-over');
  inspect(e.dataTransfer);
});

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of [].concat(children)) node.append(c);
  return node;
}

function pre(text) {
  return text === '' ? el('span', { className: 'empty', textContent: '(empty)' }) : el('pre', { textContent: text });
}

function copyButton(getText) {
  const btn = el('sp-button', { textContent: 'Copy as plain text' });
  btn.setAttribute('variant', 'secondary');
  btn.setAttribute('size', 'sm');
  let t;
  btn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(await getText());
    btn.textContent = 'Copied!';
    clearTimeout(t);
    t = setTimeout(() => btn.textContent = 'Copy as plain text', 1500);
  });
  return btn;
}

function section(title, count, noun, table) {
  return el('div', { className: 'section' }, [
    el('div', { className: 'section__head' }, [
      el('h2', { className: 'section__title', textContent: title }),
      el('span', { className: 'section__count', textContent: `${count} ${noun}(s) available` })
    ]),
    ...(count ? [table] : [])
  ]);
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileInfo(file) {
  if (!file) return el('span', { className: 'empty', textContent: '(null)' });
  const meta = el('div', { className: 'file-meta' }, [
    el('div', { textContent: `name: ${file.name}` }),
    el('div', { textContent: `type: ${file.type || '(none)'}` }),
    el('div', { textContent: `size: ${formatSize(file.size)}` }),
    el('div', { textContent: `lastModified: ${new Date(file.lastModified).toLocaleString()}` })
  ]);
  if (file.type.startsWith('image/')) {
    const url = URL.createObjectURL(file);
    objectUrls.push(url);
    meta.append(el('img', { src: url, alt: file.name }));
  }
  return meta;
}

async function inspect(dt) {
  objectUrls.forEach(URL.revokeObjectURL);
  objectUrls = [];

  // Everything on the DataTransfer must be read synchronously during the event.
  const types = Array.from(dt.types);
  const typeData = types.map(t => ({ type: t, data: dt.getData(t) }));
  const items = Array.from(dt.items || []).map(item => ({
    kind: item.kind,
    type: item.type,
    value: item.kind === 'string'
      ? new Promise(resolve => item.getAsString(resolve))
      : Promise.resolve(item.getAsFile())
  }));
  const files = Array.from(dt.files || []);

  // .types
  const typesTable = el('table', {}, [
    el('thead', {}, el('tr', {}, [
      el('th', { className: 'col-type', textContent: 'type' }),
      el('th', { className: 'mono', textContent: 'getData(type)' })
    ])),
    el('tbody', {}, typeData.map(({ type, data }) => el('tr', {}, [
      el('td', { className: 'mono type-cell' }, [type, el('br'), copyButton(() => data)]),
      el('td', {}, pre(data))
    ])))
  ]);

  // .items
  const itemRows = await Promise.all(items.map(async ({ kind, type, value }) => {
    const v = await value;
    return el('tr', {}, [
      el('td', { className: 'mono', textContent: kind }),
      el('td', { className: 'mono type-cell', textContent: type }),
      el('td', {}, kind === 'string' ? pre(v) : fileInfo(v))
    ]);
  }));
  const itemsTable = el('table', {}, [
    el('thead', {}, el('tr', {}, [
      el('th', { className: 'col-kind', textContent: 'kind' }),
      el('th', { className: 'col-type', textContent: 'type' }),
      el('th', { className: 'mono', textContent: 'getAsString() / getAsFile()' })
    ])),
    el('tbody', {}, itemRows)
  ]);

  // .files
  const filesTable = el('table', {}, [
    el('thead', {}, el('tr', {}, [
      el('th', { className: 'col-kind', textContent: 'index' }),
      el('th', { textContent: 'file' })
    ])),
    el('tbody', {}, files.map((f, i) => el('tr', {}, [
      el('td', { className: 'mono', textContent: i }),
      el('td', {}, fileInfo(f))
    ])))
  ]);

  output.replaceChildren(
    section('.types', types.length, 'type', typesTable),
    section('.items', items.length, 'item', itemsTable),
    section('.files', files.length, 'file', filesTable)
  );
}
