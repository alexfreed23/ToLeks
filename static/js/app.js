/* ═══════════════════════════════════════════════════════
   OHoLex  v2.0  – by Oleksii Horbachevskyi
   Performance-focused, hang-free rewrite.

   Key principles:
   • Optimistic UI         – server roundtrip never blocks user input
   • Request deduplication – debounced saves, cancelled stale fetches
   • Bound listeners once  – no listener accumulation on re-renders
   • Single source of truth – `state` drives all rendering
═══════════════════════════════════════════════════════ */

'use strict';

// ── Constants ─────────────────────────────────────────────
const EMOJIS = ['📋','📝','📌','🎯','💡','🔖','🗂','📂','🏠','💼','🎨','🎵','📚','🛒','✈️','💪','🌱','⭐','🔥','💎','🚀','🌙','☀️','🌈','💼','🎓','🍎','🐾','🎮','🧠'];

const PALETTE = ['#7c6af7','#6aafff','#34d399','#fbbf24','#fb923c','#f472b6','#f87171','#a78bfa','#60a5fa','#22d3ee','#e879f9','#84cc16'];

const TEXT_COLORS_DARK  = ['default','#f0f0fa','#7c6af7','#6aafff','#34d399','#fbbf24','#fb923c','#f472b6','#f87171','#a0a0bd'];
const TEXT_COLORS_LIGHT = ['default','#14141c','#7c6af7','#3b82f6','#10b981','#d97706','#ea580c','#db2777','#dc2626','#6b7280'];

const BG_COLORS_DARK  = ['none','#1c1c26','#1e2a1e','#2a1e1e','#1e2430','#2a2518','#241e2c','#1f2937'];
const BG_COLORS_LIGHT = ['none','#f5f5f9','#e7f7e7','#fde8e8','#e6f0fb','#fff4e0','#f5e8fb','#f0f4f8'];

const FONT_MAP = {
  'inter':   'font-inter',
  'grotesk': 'font-grotesk',
  'serif':   'font-serif',
  'display': 'font-display',
  'mono':    'font-mono',
};

// ── State ─────────────────────────────────────────────────
const state = {
  collections: [],
  activeId:    null,
  items:       [],
  theme:       localStorage.getItem('oholex.theme') || 'dark',

  // active in-flight requests
  loadingItemsToken: 0,   // cancels stale list fetches

  // recording
  rec: { active: false, itemId: null, recorder: null, stream: null },

  // modal scratch
  newCol:  { emoji: EMOJIS[0], color: PALETTE[0], type: 'tasks' },
  style:   { item: null, draft: defaultStyle() },
};

function defaultStyle() {
  return { font: 'inter', weight: '400', size: 14, italic: 'normal',
           textColor: 'default', bgColor: 'none', tagColor: 'none' };
}

// ── DOM helpers ───────────────────────────────────────────
const $  = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => Array.from(p.querySelectorAll(s));
const h  = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const k in props) {
    if (k === 'class') el.className = props[k];
    else if (k === 'dataset') Object.assign(el.dataset, props[k]);
    else if (k === 'style' && typeof props[k] === 'object') Object.assign(el.style, props[k]);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), props[k]);
    else el[k] = props[k];
  }
  for (const kid of kids) {
    if (kid == null) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(kid));
  }
  return el;
};
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const autoH = ta => { ta.style.height = '0'; ta.style.height = ta.scrollHeight + 'px'; };

// ── API ───────────────────────────────────────────────────
async function api(method, path, body, { signal } = {}) {
  const opts = { method, headers: {}, signal };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch('/api' + path, opts);
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// ── Toast ─────────────────────────────────────────────────
function toast(msg, type = 'ok') {
  const icon = type === 'ok' ? '✓' : '✕';
  const el = h('div', { class: `toast ${type}` },
    h('span', { class: 'toast-icon' }, icon),
    h('span', null, msg)
  );
  $('#toast').appendChild(el);
  setTimeout(() => {
    el.style.transition = 'all .3s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateX(40px)';
    setTimeout(() => el.remove(), 300);
  }, 2400);
}

// ── Modal management ──────────────────────────────────────
function openModal(id) { $('#' + id).classList.remove('hidden'); }
function closeModal(id) { $('#' + id).classList.add('hidden'); }

// universal close (delegated, once)
document.addEventListener('click', e => {
  if (e.target.matches('[data-close]') || e.target.closest('[data-close]')) {
    const modal = e.target.closest('[data-modal]');
    if (modal) closeModal(modal.id);
  } else if (e.target.classList.contains('modal-overlay')) {
    closeModal(e.target.id);
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    $$('.modal-overlay:not(.hidden)').forEach(m => closeModal(m.id));
  }
});

// confirm dialog (returns Promise<boolean>)
function confirmDialog(title, msg, okLabel = 'Delete', destructive = true) {
  return new Promise(resolve => {
    $('#cf-title').textContent = title;
    $('#cf-msg').textContent   = msg;
    const okBtn = $('#cf-ok');
    okBtn.textContent = okLabel;
    okBtn.classList.toggle('btn-destructive', destructive);

    const cleanup = (val) => {
      okBtn.onclick = null;
      $('#cf-cancel').onclick = null;
      closeModal('m-confirm');
      resolve(val);
    };
    okBtn.onclick = () => cleanup(true);
    $('#cf-cancel').onclick = () => cleanup(false);
    openModal('m-confirm');
  });
}

// ── Theme ─────────────────────────────────────────────────
function applyTheme(t) {
  state.theme = t;
  document.documentElement.classList.toggle('light', t === 'light');
  localStorage.setItem('oholex.theme', t);
  $('.ico-sun').classList.toggle('hidden',  t === 'light');
  $('.ico-moon').classList.toggle('hidden', t === 'dark');
}
applyTheme(state.theme);
$('#btn-theme').onclick = () => applyTheme(state.theme === 'dark' ? 'light' : 'dark');

// ╔══ COLLECTIONS ═════════════════════════════════════════╗

async function loadCollections() {
  try {
    state.collections = await api('GET', '/collections');
    renderSidebar();
  } catch (e) {
    console.error('loadCollections', e);
    toast('Could not load collections', 'err');
  }
}

function renderSidebar() {
  const list = $('#col-list');
  list.innerHTML = '';

  if (state.collections.length === 0) {
    list.appendChild(h('div', {
      style: { padding: '20px 11px', fontSize: '12.5px', color: 'var(--text3)', textAlign: 'center' }
    }, 'No collections yet'));
    return;
  }

  for (const col of state.collections) {
    const total = col.task_count || 0;
    const done  = col.done_count || 0;
    let meta;
    if (col.type === 'notes')       meta = 'Notes';
    else if (total === 0)            meta = 'Empty';
    else                             meta = `${done}/${total}`;

    const el = h('div', {
      class: 'col-item' + (col.id === state.activeId ? ' active' : ''),
      dataset: { id: col.id },
      onclick: () => openCollection(col.id),
    },
      h('span', { class: 'col-item-icon' }, col.icon),
      h('div', { class: 'col-item-body' },
        h('div', { class: 'col-item-name' }, col.title),
        h('div', { class: 'col-item-meta' }, meta),
      ),
    );
    list.appendChild(el);
  }
}

async function openCollection(id) {
  if (state.activeId === id) return;
  state.activeId = id;
  state.items = [];

  renderSidebar();
  $('#empty-view').classList.add('hidden');
  $('#col-view').classList.remove('hidden');

  const col = state.collections.find(c => c.id === id);
  if (!col) return;

  renderCollectionHeader(col);
  await loadItems(); // races handled inside via token
}

function renderCollectionHeader(col) {
  $('#col-head-icon').textContent = col.icon;
  $('#col-head-meta').textContent =
    col.type === 'tasks' ? 'Task list' :
    col.type === 'notes' ? 'Notes'     : 'Mixed (tasks + notes)';

  // Title — set textContent; listener is bound ONCE in init(), so no leak
  const titleEl = $('#col-head-title');
  titleEl.textContent = col.title;
  titleEl.dataset.collectionId = col.id; // for the bound listener to know which

  // Add-buttons – re-create cleanly
  const ab = $('#add-btns');
  ab.innerHTML = '';
  const addType = (label, type, icon) => ab.appendChild(h('button', {
    class: 'btn-add',
    onclick: () => addItem(type),
  },
    iconSVG(icon, 13),
    label
  ));
  if (col.type !== 'notes') {
    addType('Task',    'task',    'plus');
    addType('Heading', 'heading', 'hash');
  }
  if (col.type !== 'tasks') {
    addType('Note', 'note', 'note');
  }
}

// ── ITEMS ─────────────────────────────────────────────────

async function loadItems() {
  if (!state.activeId) return;
  const token = ++state.loadingItemsToken;
  try {
    const items = await api('GET', `/collections/${state.activeId}/items`);
    // cancel if a newer load started
    if (token !== state.loadingItemsToken) return;
    state.items = items;
    renderItems();
    renderProgress();
  } catch (e) {
    if (token === state.loadingItemsToken) {
      console.error('loadItems', e);
      toast('Could not load items', 'err');
    }
  }
}

function renderItems() {
  const list = $('#items');
  list.innerHTML = '';
  if (state.items.length === 0) {
    list.appendChild(h('div', { class: 'items-empty' },
      'No items yet — use the buttons above to add tasks or notes.'));
    return;
  }
  const frag = document.createDocumentFragment();
  for (const it of state.items) frag.appendChild(buildItem(it));
  list.appendChild(frag);
  bindDragDrop();
}

function renderProgress() {
  const col   = state.collections.find(c => c.id === state.activeId);
  const tasks = state.items.filter(i => i.type === 'task');
  const total = tasks.length;
  const done  = tasks.filter(i => i.done).length;
  const bar   = $('#progress-bar');
  if (!col || col.type === 'notes' || total === 0) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const pct = Math.round(done / total * 100);
  $('#progress-fill').style.width = pct + '%';
  $('#progress-text').textContent = `${done}/${total} · ${pct}%`;
}

function syncSidebarCounts() {
  const col = state.collections.find(c => c.id === state.activeId);
  if (!col) return;
  const tasks = state.items.filter(i => i.type === 'task');
  col.task_count = tasks.length;
  col.done_count = tasks.filter(i => i.done).length;
  // update only the active row's meta text – cheap
  const row = $(`.col-item[data-id="${col.id}"] .col-item-meta`);
  if (row) {
    row.textContent =
      col.type === 'notes' ? 'Notes' :
      col.task_count === 0 ? 'Empty' :
      `${col.done_count}/${col.task_count}`;
  }
}

// ── Build one item card ───────────────────────────────────
function buildItem(item) {
  const style = parseStyle(item.item_style);
  const card = h('div', {
    class: 'item'
      + (item.type === 'heading' ? ' heading-type' : '')
      + (item.type === 'note'    ? ' note-type'    : '')
      + (style.tagColor !== 'none' && style.tagColor ? ' has-tag' : ''),
    dataset: { id: item.id },
    draggable: true,
  });

  if (style.bgColor && style.bgColor !== 'none') {
    card.style.background = style.bgColor;
  }
  if (style.tagColor && style.tagColor !== 'none') {
    card.style.borderLeftColor = style.tagColor;
  }

  const row = h('div', { class: 'item-row' });

  // drag handle
  row.appendChild(h('div', { class: 'item-drag' }, iconSVG('drag', 14)));

  // checkbox (tasks only)
  let check;
  if (item.type === 'task') {
    check = h('div', {
      class: 'item-check' + (item.done ? ' done' : ''),
      onclick: () => toggleDone(item, check, titleEl),
    }, iconSVG('check', 12));
    row.appendChild(check);

    if (style.tagColor && style.tagColor !== 'none') {
      row.appendChild(h('span', {
        class: 'item-tag-dot',
        style: { background: style.tagColor }
      }));
    }
  }

  // body
  const body = h('div', { class: 'item-body' });

  // title
  const titleEl = h('textarea', {
    class: 'item-title' + (item.done ? ' done' : ''),
    value: item.title || '',
    rows:  1,
    placeholder: item.type === 'heading' ? 'Heading…'
              : item.type === 'note'    ? 'Note title…'
              :                            'New task…',
    oninput: e => { autoH(e.target); scheduleSave(item, { title: e.target.value }); },
    onkeydown: e => {
      if (e.key === 'Enter' && !e.shiftKey && item.type === 'task') {
        e.preventDefault();
        addItem('task');
      }
    },
  });
  applyTextStyle(titleEl, style);
  body.appendChild(titleEl);
  // size after appending
  setTimeout(() => autoH(titleEl), 0);

  // description (not for headings)
  if (item.type !== 'heading') {
    const desc = h('div', {
      class: 'item-desc',
      contentEditable: 'true',
      dataset: { ph: item.type === 'note' ? 'Note content…' : 'Description…' },
      innerHTML: item.content || '',
      oninput: e => scheduleSave(item, { content: e.target.innerHTML }),
    });
    applyTextStyle(desc, style);
    body.appendChild(desc);
  }

  row.appendChild(body);

  // actions
  const actions = h('div', { class: 'item-actions' });

  if (item.type !== 'heading') {
    actions.appendChild(iconBtn('Format', 'type', () => openStyleModal(item)));
    actions.appendChild(iconBtn('Attach file', 'paperclip', () => fileInput.click()));
    const recBtn = iconBtn('Record audio', 'mic', () => toggleRecording(item.id, recBtn));
    recBtn.dataset.recBtn = item.id;
    actions.appendChild(recBtn);
  }
  actions.appendChild(iconBtn('Delete', 'trash', () => deleteItem(item), true));

  row.appendChild(actions);
  card.appendChild(row);

  // attachments
  let fileInput;
  if (item.type !== 'heading') {
    const { row: attRow, input } = buildAttsRow(item);
    fileInput = input;
    card.appendChild(attRow);
  }

  return card;
}

function iconBtn(title, icon, onClick, danger = false) {
  return h('button', {
    class: 'ico-btn-sm' + (danger ? ' danger' : ''),
    title,
    onclick: onClick,
  }, iconSVG(icon, 14));
}

function parseStyle(raw) {
  if (!raw) return defaultStyle();
  try { return { ...defaultStyle(), ...JSON.parse(raw) }; }
  catch { return defaultStyle(); }
}

function applyTextStyle(el, st) {
  // font class
  for (const c of el.classList) {
    if (c.startsWith('font-')) el.classList.remove(c);
  }
  if (st.font && FONT_MAP[st.font]) el.classList.add(FONT_MAP[st.font]);

  // inline styles
  el.style.fontWeight = st.weight || '400';
  el.style.fontSize   = (st.size || 14) + 'px';
  el.style.fontStyle  = st.italic === 'italic' ? 'italic' : 'normal';
  el.style.color      = (st.textColor && st.textColor !== 'default') ? st.textColor : '';
}

// ── Attachments row ───────────────────────────────────────
function buildAttsRow(item) {
  const row = h('div', { class: 'atts', dataset: { attRow: item.id } });
  for (const a of (item.attachments || [])) {
    row.appendChild(buildChip(a, item.id));
  }
  const input = h('input', {
    type: 'file',
    multiple: true,
    style: { display: 'none' },
    onchange: () => handleFiles(item.id, input),
  });
  row.appendChild(input);
  return { row, input };
}

function buildChip(att, itemId) {
  const isImg   = att.mime_type.startsWith('image/');
  const isAudio = att.mime_type.startsWith('audio/');
  const isPdf   = att.mime_type === 'application/pdf';
  const icon    = isAudio ? '🎵' : isPdf ? '📄' : '📎';

  return h('div', {
    class: 'att',
    dataset: { attId: att.id },
    onclick: () => openViewer(att),
  },
    isImg
      ? h('img', { class: 'att-img', src: `/uploads/${att.filename}`, alt: '' })
      : h('div', { class: 'att-icon' }, icon),
    h('span', { class: 'att-name' }, att.original_name),
    h('button', {
      class: 'att-x',
      onclick: e => { e.stopPropagation(); deleteAttachment(att.id, itemId); },
    }, iconSVG('x', 9))
  );
}

async function handleFiles(itemId, input) {
  for (const file of input.files) {
    try {
      const fd = new FormData();
      fd.append('file', file);
      const att = await fetch(`/api/items/${itemId}/attachments`, { method: 'POST', body: fd })
                          .then(r => r.ok ? r.json() : Promise.reject(r.statusText));
      const row = $(`[data-att-row="${itemId}"]`);
      if (row) row.insertBefore(buildChip(att, itemId), row.querySelector('input'));
      const it = state.items.find(i => i.id === itemId);
      if (it) (it.attachments ||= []).push(att);
      toast(`Uploaded: ${file.name}`);
    } catch (e) {
      console.error(e);
      toast(`Failed: ${file.name}`, 'err');
    }
  }
  input.value = '';
}

async function deleteAttachment(attId, itemId) {
  try {
    await api('DELETE', `/attachments/${attId}`);
    $(`[data-att-id="${attId}"]`)?.remove();
    const it = state.items.find(i => i.id === itemId);
    if (it) it.attachments = (it.attachments || []).filter(a => a.id !== attId);
    toast('Attachment removed');
  } catch (e) { toast('Could not delete attachment', 'err'); }
}

function openViewer(att) {
  $('#v-title').textContent = att.original_name;
  const body = $('#v-body');
  body.innerHTML = '';
  const url = `/uploads/${att.filename}`;
  if      (att.mime_type.startsWith('image/'))  body.innerHTML = `<img src="${url}" style="max-width:100%;border-radius:10px">`;
  else if (att.mime_type.startsWith('audio/'))  body.innerHTML = `<audio controls src="${url}" style="width:100%;margin:16px 0;accent-color:var(--accent)"></audio>`;
  else if (att.mime_type === 'application/pdf') body.innerHTML = `<iframe src="${url}" style="width:100%;height:520px;border:none;border-radius:10px"></iframe>`;
  else                                          body.innerHTML = `<p style="color:var(--text2);margin-bottom:14px">No preview available for this file type.</p>`;
  body.innerHTML += `<div style="margin-top:14px;text-align:center"><a href="${url}" download="${esc(att.original_name)}" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;color:var(--text);text-decoration:none;font-size:13px;font-weight:500">⬇ Download</a></div>`;
  openModal('m-viewer');
}

// ── Audio recording ───────────────────────────────────────
async function toggleRecording(itemId, btnEl) {
  if (state.rec.active && state.rec.itemId === itemId) {
    state.rec.recorder?.stop();
    return;
  }
  if (state.rec.active) state.rec.recorder?.stop();

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const recorder = new MediaRecorder(stream);

    state.rec = { active: true, itemId, recorder, stream };
    btnEl.classList.add('rec-active');
    toast('🔴 Recording… click mic to stop');

    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      state.rec = { active: false, itemId: null, recorder: null, stream: null };
      btnEl.classList.remove('rec-active');

      const blob = new Blob(chunks, { type: 'audio/webm' });
      const fd = new FormData();
      fd.append('file', blob, `recording_${Date.now()}.webm`);
      try {
        const att = await fetch(`/api/items/${itemId}/attachments`, { method: 'POST', body: fd })
                            .then(r => r.json());
        const row = $(`[data-att-row="${itemId}"]`);
        if (row) row.insertBefore(buildChip(att, itemId), row.querySelector('input'));
        const it = state.items.find(i => i.id === itemId);
        if (it) (it.attachments ||= []).push(att);
        toast('Recording saved');
      } catch (e) { toast('Could not save recording', 'err'); }
    };
    recorder.start();
  } catch (e) {
    toast('Microphone access denied', 'err');
  }
}

// ── Item CRUD ─────────────────────────────────────────────
async function addItem(type) {
  if (!state.activeId) return;
  try {
    const item = await api('POST', `/collections/${state.activeId}/items`, {
      type, title: '', content: '', position: state.items.length,
    });
    item.attachments = [];
    state.items.push(item);

    const list = $('#items');
    list.querySelector('.items-empty')?.remove();
    const card = buildItem(item);
    list.appendChild(card);
    card.querySelector('.item-title')?.focus();
    renderProgress();
    syncSidebarCounts();
  } catch (e) { toast('Could not create item', 'err'); }
}

// Debounced save per-item (max one in-flight; latest changes always win)
const saveDebouncer = new Map();
function scheduleSave(item, changes) {
  Object.assign(item, changes); // update local state immediately
  const existing = saveDebouncer.get(item.id);
  if (existing) clearTimeout(existing.timer);

  const pending = existing?.pending || {};
  Object.assign(pending, changes);

  const timer = setTimeout(async () => {
    saveDebouncer.delete(item.id);
    try {
      await api('PUT', `/items/${item.id}`, pending);
    } catch (e) {
      console.warn('save failed', e);
    }
  }, 400);
  saveDebouncer.set(item.id, { timer, pending });
}

function toggleDone(item, checkEl, titleEl) {
  item.done = !item.done;
  // Optimistic UI – instant feedback
  checkEl.classList.toggle('done', item.done);
  titleEl.classList.toggle('done', item.done);
  renderProgress();
  syncSidebarCounts();
  // Persist in background; rollback on failure
  api('PUT', `/items/${item.id}`, { done: item.done }).catch(() => {
    item.done = !item.done;
    checkEl.classList.toggle('done', item.done);
    titleEl.classList.toggle('done', item.done);
    renderProgress();
    syncSidebarCounts();
    toast('Could not save change', 'err');
  });
}

async function deleteItem(item) {
  const ok = await confirmDialog(
    'Delete item?',
    'This action cannot be undone.',
    'Delete'
  );
  if (!ok) return;
  try {
    await api('DELETE', `/items/${item.id}`);
    state.items = state.items.filter(i => i.id !== item.id);
    $(`.item[data-id="${item.id}"]`)?.remove();
    if (state.items.length === 0) renderItems();
    renderProgress();
    syncSidebarCounts();
    toast('Item deleted');
  } catch (e) { toast('Could not delete', 'err'); }
}

// ── Collection actions ────────────────────────────────────
$('#btn-del-col').onclick = async () => {
  const col = state.collections.find(c => c.id === state.activeId);
  if (!col) return;
  const ok = await confirmDialog(
    'Delete collection?',
    `“${col.title}” and all its items will be permanently deleted.`,
    'Delete collection'
  );
  if (!ok) return;
  try {
    await api('DELETE', `/collections/${state.activeId}`);
    state.collections = state.collections.filter(c => c.id !== state.activeId);
    state.activeId = null;
    state.items = [];
    $('#col-view').classList.add('hidden');
    $('#empty-view').classList.remove('hidden');
    renderSidebar();
    toast('Collection deleted');
  } catch (e) { toast('Could not delete', 'err'); }
};

// Collection title — listener bound ONCE (cannot accumulate)
{
  const titleEl = $('#col-head-title');
  let savedValue = '';
  titleEl.addEventListener('focus', () => {
    savedValue = titleEl.textContent.trim();
  });
  titleEl.addEventListener('blur', async () => {
    const newVal = titleEl.textContent.trim();
    const id = titleEl.dataset.collectionId;
    if (!id || newVal === savedValue) return;
    const col = state.collections.find(c => c.id === id);
    if (!col) return;
    if (!newVal) { titleEl.textContent = savedValue || 'Untitled'; return; }
    try {
      await api('PUT', `/collections/${id}`, { title: newVal });
      col.title = newVal;
      renderSidebar();
    } catch (e) {
      titleEl.textContent = savedValue;
      toast('Could not rename', 'err');
    }
  });
  titleEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); }
    if (e.key === 'Escape') { titleEl.textContent = savedValue; titleEl.blur(); }
  });
}

// ╔══ NEW COLLECTION MODAL ════════════════════════════════╗
function openNewColModal() {
  state.newCol = { emoji: EMOJIS[0], color: PALETTE[0], type: 'tasks' };
  $('#m-new-title').value = '';

  // type buttons
  $$('#m-new-type .seg-btn').forEach((b, i) => {
    b.classList.toggle('active', b.dataset.val === 'tasks');
  });

  // emoji grid
  const eg = $('#m-new-emoji');
  eg.innerHTML = '';
  for (let i = 0; i < EMOJIS.length; i++) {
    const em = EMOJIS[i];
    eg.appendChild(h('div', {
      class: 'emoji-opt' + (i === 0 ? ' sel' : ''),
      onclick: e => {
        $$('.emoji-opt', eg).forEach(x => x.classList.remove('sel'));
        e.currentTarget.classList.add('sel');
        state.newCol.emoji = em;
      },
    }, em));
  }

  // color grid
  const cg = $('#m-new-color');
  cg.innerHTML = '';
  for (let i = 0; i < PALETTE.length; i++) {
    const c = PALETTE[i];
    cg.appendChild(h('div', {
      class: 'swatch' + (i === 0 ? ' sel' : ''),
      style: { background: c, color: c },
      onclick: e => {
        $$('.swatch', cg).forEach(x => x.classList.remove('sel'));
        e.currentTarget.classList.add('sel');
        state.newCol.color = c;
      },
    }));
  }

  openModal('m-new');
  setTimeout(() => $('#m-new-title').focus(), 100);
}

$('#btn-new-col').onclick = openNewColModal;
$('#btn-empty-new').onclick = openNewColModal;

// type segmented buttons (bound once)
$('#m-new-type').addEventListener('click', e => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  $$('#m-new-type .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.newCol.type = btn.dataset.val;
});

// confirm (bound once, no clone needed)
$('#m-new-confirm').onclick = async () => {
  const title = $('#m-new-title').value.trim();
  if (!title) { $('#m-new-title').focus(); return; }
  const btn = $('#m-new-confirm');
  btn.disabled = true;
  try {
    const col = await api('POST', '/collections', {
      title,
      icon:  state.newCol.emoji,
      color: state.newCol.color,
      type:  state.newCol.type,
    });
    col.task_count = 0;
    col.done_count = 0;
    state.collections.push(col);
    closeModal('m-new');
    await openCollection(col.id);
    toast('Collection created');
  } catch (e) { toast('Could not create collection', 'err'); }
  finally { btn.disabled = false; }
};

$('#m-new-title').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('#m-new-confirm').click(); }
});

// ╔══ STYLE MODAL ═════════════════════════════════════════╗
function openStyleModal(item) {
  state.style.item  = item;
  state.style.draft = parseStyle(item.item_style);

  $('#s-font').value = state.style.draft.font;
  $('#s-size-val').textContent = state.style.draft.size + 'px';

  setSegActive('s-weight', state.style.draft.weight);
  setSegActive('s-italic', state.style.draft.italic);

  const textColors = state.theme === 'light' ? TEXT_COLORS_LIGHT : TEXT_COLORS_DARK;
  const bgColors   = state.theme === 'light' ? BG_COLORS_LIGHT   : BG_COLORS_DARK;

  buildSwatches('#s-text-color', textColors,           state.style.draft.textColor, v => state.style.draft.textColor = v);
  buildSwatches('#s-bg-color',   bgColors,             state.style.draft.bgColor,   v => state.style.draft.bgColor   = v);
  buildSwatches('#s-tag-color',  ['none', ...PALETTE], state.style.draft.tagColor,  v => state.style.draft.tagColor  = v);

  openModal('m-style');
}

function setSegActive(groupId, val) {
  $$('#' + groupId + ' .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.val === val);
  });
}

function buildSwatches(sel, colors, current, onChange) {
  const grid = $(sel);
  grid.innerHTML = '';
  for (const c of colors) {
    const isNone = (c === 'none' || c === 'default');
    grid.appendChild(h('div', {
      class: 'swatch' + (isNone ? ' none' : '') + (c === current ? ' sel' : ''),
      title: c === 'none' ? 'None' : c === 'default' ? 'Default' : c,
      style: isNone ? {} : { background: c, color: c },
      onclick: e => {
        $$('.swatch', grid).forEach(x => x.classList.remove('sel'));
        e.currentTarget.classList.add('sel');
        onChange(c);
      },
    }));
  }
}

// Style modal handlers (bound once)
$('#s-font').addEventListener('change', e => state.style.draft.font = e.target.value);
$('#s-weight').addEventListener('click', e => {
  const b = e.target.closest('.seg-btn'); if (!b) return;
  setSegActive('s-weight', b.dataset.val);
  state.style.draft.weight = b.dataset.val;
});
$('#s-italic').addEventListener('click', e => {
  const b = e.target.closest('.seg-btn'); if (!b) return;
  setSegActive('s-italic', b.dataset.val);
  state.style.draft.italic = b.dataset.val;
});
$('#s-size-down').onclick = () => {
  state.style.draft.size = Math.max(10, state.style.draft.size - 1);
  $('#s-size-val').textContent = state.style.draft.size + 'px';
};
$('#s-size-up').onclick = () => {
  state.style.draft.size = Math.min(32, state.style.draft.size + 1);
  $('#s-size-val').textContent = state.style.draft.size + 'px';
};

$('#s-apply').onclick = async () => {
  const item = state.style.item;
  if (!item) return;
  const newStyle = JSON.stringify(state.style.draft);
  item.item_style = newStyle;
  try {
    await api('PUT', `/items/${item.id}`, { item_style: newStyle });
    // Re-render just this card
    const oldCard = $(`.item[data-id="${item.id}"]`);
    if (oldCard) oldCard.replaceWith(buildItem(item));
    closeModal('m-style');
    toast('Style applied');
  } catch (e) { toast('Could not save style', 'err'); }
};

// ╔══ DRAG & DROP ═════════════════════════════════════════╗
let dragNode = null;

function bindDragDrop() {
  const list = $('#items');
  $$('.item', list).forEach(card => {
    card.addEventListener('dragstart', e => {
      dragNode = card;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      dragNode = null;
      saveOrder();
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      if (!dragNode || dragNode === card) return;
      const rect = card.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      list.insertBefore(dragNode, after ? card.nextSibling : card);
    });
  });
}

async function saveOrder() {
  const ids = $$('.item', $('#items')).map((c, i) => ({ id: c.dataset.id, position: i }));
  // update local state order
  state.items.sort((a, b) => {
    const pa = ids.findIndex(x => x.id === a.id);
    const pb = ids.findIndex(x => x.id === b.id);
    return pa - pb;
  });
  state.items.forEach((it, i) => it.position = i);
  try { await api('POST', '/items/reorder', ids); } catch {}
}

// ╔══ ICONS ═══════════════════════════════════════════════╗
const ICONS = {
  plus:      '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  hash:      '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  note:      '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  check:     '<polyline points="20 6 9 17 4 12"/>',
  drag:      '<circle cx="9" cy="6" r="1.5" fill="currentColor"/><circle cx="15" cy="6" r="1.5" fill="currentColor"/><circle cx="9" cy="12" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="9" cy="18" r="1.5" fill="currentColor"/><circle cx="15" cy="18" r="1.5" fill="currentColor"/>',
  type:      '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  paperclip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  mic:       '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
  trash:     '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>',
  x:         '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
};

function iconSVG(name, size = 14) {
  const wrap = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wrap.setAttribute('viewBox', '0 0 24 24');
  wrap.setAttribute('fill', 'none');
  wrap.setAttribute('stroke', 'currentColor');
  wrap.setAttribute('stroke-width', '2');
  wrap.setAttribute('stroke-linecap', 'round');
  wrap.setAttribute('stroke-linejoin', 'round');
  wrap.style.width = size + 'px';
  wrap.style.height = size + 'px';
  wrap.innerHTML = ICONS[name] || '';
  return wrap;
}

// ╔══ BOOT ════════════════════════════════════════════════╗
loadCollections();
