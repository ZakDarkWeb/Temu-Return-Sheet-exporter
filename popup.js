const $ = id => document.getElementById(id);
const HEADERS = [
  'Order ID', 'Buyer Name', 'Return ID', 'Product Title', 'Return Method',
  'Reason for Request', 'Buyer Comment', 'Refund Status', 'Status Note', 'Revenue Deduction',
  'Amount Requested', 'Amount Refunded', 'Received Status', 'Return Address',
  'Tracking', 'Order Date', 'Requested Date', 'Completed Date'
];
let activeTabId = null, scope = 'page', onListPage = false;

const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtDate = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };

function download(base64, suffix = '') {
  const raw = atob(base64), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const a = document.createElement('a');
  a.href = url; a.download = `temu-returns-${suffix || `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function requestExcel(opts, suffix) {
  chrome.runtime.sendMessage({ action: 'GET_EXCEL_DATA', ...opts }, res => {
    if (!res?.base64) { alert(res?.error || 'No rows to download.'); return; }
    download(res.base64, suffix);
  });
}

// ── Export view ──────────────────────────────────────────────────────────────
function renderLog(logs = []) {
  const el = $('log'); el.innerHTML = '';
  if (!logs.length) { el.innerHTML = '<div class="t">Open Temu → Orders → Manage returns, pick a scope and press Start export.</div>'; return; }
  for (const l of logs) {
    const d = document.createElement('div'); d.className = l.type || 'info';
    d.innerHTML = `<span class="t">${fmtTime(l.t)}</span>`; d.append(l.msg); el.appendChild(d);
  }
  el.scrollTop = el.scrollHeight;
}
function renderJob(job, rowsCount) {
  const { status = 'idle', current = 0, total = 0, startedAt, finishedAt } = job;
  const pct = total ? Math.round((current / total) * 100) : 0;
  $('cur').textContent = current; $('tot').textContent = total; $('pct').textContent = `${pct}%`;
  $('barFill').style.width = `${pct}%`;
  $('bar').className = 'bar' + (status === 'paused' ? ' paused' : status === 'done' ? ' done' : status === 'running' ? ' running' : '');
  $('rowsText').textContent = `${rowsCount} rows collected`;
  const map = { idle: ['Idle', ''], running: ['Running', 'run'], paused: ['Paused', 'pause'], done: ['Complete', 'ok'], cancelled: ['Stopped', ''], error: ['Error', 'bad'] };
  const [txt, cls] = map[status] || map.idle;
  $('statusPill').textContent = txt; $('statusPill').className = `pill ${cls}`;
  const running = status === 'running' || status === 'paused';
  $('scopeCard').classList.toggle('hidden', running);
  $('runRow').classList.toggle('hidden', running || status === 'done' || status === 'cancelled');
  $('ctrlRow').classList.toggle('hidden', !running);
  $('doneRow').classList.toggle('hidden', !(status === 'done' || status === 'cancelled' || (status === 'error' && rowsCount > 0)));
  $('btnDownload').disabled = rowsCount === 0;
  $('btnPause').textContent = status === 'paused' ? 'Resume' : 'Pause';
  $('btnStart').disabled = !onListPage;
  let left = 'Ready', right = '';
  if (status === 'running') {
    left = total ? 'Opening detail pages in the background' : 'Collecting return IDs';
    if (startedAt && current > 0 && total > current) right = `~${fmtDur(((Date.now() - startedAt) / current) * (total - current))} left`;
  } else if (status === 'paused') left = 'Paused — nothing is being opened';
  else if (status === 'done') left = `Finished in ${fmtDur((finishedAt || Date.now()) - startedAt)}`;
  else if (status === 'cancelled') left = 'Stopped by you';
  else if (status === 'error') left = job.error || 'Something went wrong';
  $('metaLeft').textContent = left; $('metaRight').textContent = right;
  renderLog(job.logs);
}

// ── History view ─────────────────────────────────────────────────────────────
function renderHistory(history = []) {
  $('histN').textContent = history.length;
  const el = $('hist'); el.innerHTML = '';
  if (!history.length) { el.innerHTML = '<div class="empty">No exports yet. Finished or stopped exports will show up here so you can download them again later.</div>'; return; }
  for (const h of history) {
    const d = document.createElement('div'); d.className = 'h-item';
    const partial = h.status === 'cancelled' ? ` · stopped at ${h.count}/${h.total}` : '';
    d.innerHTML = `
      <div class="title">${h.count} returns<span class="tag ${h.status}">${h.status === 'done' ? 'Complete' : 'Stopped'}</span></div>
      <div class="acts"><button class="btn success sm" data-dl="${h.id}">Download</button><button class="btn ghost sm" data-del="${h.id}" title="Delete">✕</button></div>
      <div class="desc">${fmtDate(h.at)} · ${h.list || 'List'} · ${h.scope === 'all' ? 'all pages' : 'one page'} · ${fmtDur(h.duration)}${partial}</div>`;
    el.appendChild(d);
  }
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => {
    const h = history.find(x => x.id === b.dataset.dl);
    const dt = new Date(h.at), p = n => String(n).padStart(2, '0');
    requestExcel({ historyId: h.id }, `${dt.getFullYear()}${p(dt.getMonth() + 1)}${p(dt.getDate())}-${p(dt.getHours())}${p(dt.getMinutes())}`);
  });
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => chrome.runtime.sendMessage({ action: 'DELETE_HISTORY', id: b.dataset.del }));
}

// ── Settings view ────────────────────────────────────────────────────────────
function renderSettings(settings) {
  const enabled = settings?.columns || HEADERS;
  $('delay').value = settings?.delay ?? 1;
  updateColSummary(enabled);
  const el = $('cols'); el.innerHTML = '';
  for (const h of HEADERS) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" value="${h}" ${enabled.includes(h) ? 'checked' : ''}> ${h}`;
    el.appendChild(l);
  }
}
function updateColSummary(enabled) {
  $('colSummary').textContent = enabled.length === HEADERS.length ? `All ${HEADERS.length} columns` : `${enabled.length} of ${HEADERS.length} columns`;
}
let saveTimer;
function saveSettings() {
  const columns = [...$('cols').querySelectorAll('input:checked')].map(i => i.value);
  const delay = Math.max(0, Math.min(30, Number($('delay').value) || 0));
  updateColSummary(columns);
  chrome.storage.local.set({ settings: { columns, delay } });
  $('saved').classList.add('show'); clearTimeout(saveTimer); saveTimer = setTimeout(() => $('saved').classList.remove('show'), 1200);
}

// ── Page range (All pages) ───────────────────────────────────────────────────
let listInfo = { total: 0, pageSize: 10, pages: 1, current: 1 };
async function loadRange() {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: () => {
        const total = +((document.querySelector('li.PGT_totalText_123')?.innerText || '').match(/(\d+)/) || [])[1] || 0;
        const pageSize = +(document.querySelector('.PGT_sizeSelect_123 input')?.value || 10);
        const current = +(document.querySelector('.PGT_pagerItemActive_123')?.innerText || new URL(location.href).searchParams.get('pageNumber') || 1);
        return { total, pageSize, current };
      }
    });
    const r = res[0]?.result || {};
    listInfo = { total: r.total || 0, pageSize: r.pageSize || 10, current: r.current || 1, pages: Math.max(1, Math.ceil((r.total || 0) / (r.pageSize || 10))) };
  } catch (_) { listInfo = { total: 0, pageSize: 10, pages: 1, current: 1 }; }
  $('rangeInfo').textContent = listInfo.total ? `${listInfo.total} returns in this list · ${listInfo.pages} page${listInfo.pages > 1 ? 's' : ''} of ${listInfo.pageSize}` : 'Could not read the list size — enter pages manually.';
  $('pageFrom').max = $('pageTo').max = listInfo.pages;
  $('pageFrom').value = 1; $('pageTo').value = listInfo.pages;
  updateRangeCount();
}
function updateRangeCount() {
  const f = +$('pageFrom').value || 1, t = +$('pageTo').value || 1;
  if (t < f) { $('rangeCount').textContent = '"to" must be ≥ "from"'; return; }
  const n = t - f + 1;
  const approx = listInfo.total ? Math.min(listInfo.total, n * listInfo.pageSize) : n * listInfo.pageSize;
  $('rangeCount').textContent = `${n} page${n > 1 ? 's' : ''} · up to ${approx} returns`;
}

// ── Picker (Choose returns) ──────────────────────────────────────────────────
let pageItems = [];
async function loadPicker() {
  const el = $('pick'); el.innerHTML = '<div class="empty" style="padding:14px">Reading returns from the page…</div>';
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: () => {
        const items = [], seen = new Set();
        document.querySelectorAll('div._2sLmFMz0').forEach(card => {
          const t = card.innerText || '';
          const r = t.match(/Return ID:\s*(PO-\d{3}-\d+-D\d{2})/), o = t.match(/Order ID:\s*(PO-\d{3}-\d+)(?!-D)/);
          if (!r || seen.has(r[1])) return; seen.add(r[1]);
          items.push({
            returnId: r[1], orderId: o ? o[1] : r[1].replace(/-D\d{2}$/, ''),
            buyer: (t.match(/Buyer name:\s*(\S+)/) || [])[1] || '',
            product: card.querySelector('div._16kogu_Q')?.innerText?.trim() || '',
            reason: (t.match(/Reason for request:\s*([^\n]+)/) || [])[1]?.trim() || '',
            status: card.querySelector('div._3EPN3tjE')?.innerText?.trim() || card.querySelector('div._260PgGaG')?.firstChild?.textContent?.trim() || ''
          });
        });
        return items;
      }
    });
    pageItems = res[0]?.result || [];
  } catch (e) { pageItems = []; }
  el.innerHTML = '';
  if (!pageItems.length) { el.innerHTML = '<div class="empty" style="padding:14px">No returns found on this page. Scroll the list, wait for it to load, then press Reload.</div>'; updatePickHint(); return; }
  pageItems.forEach((it, i) => {
    const l = document.createElement('label'); l.className = 'p-item'; l.style.animationDelay = `${Math.min(i, 12) * 30}ms`;
    l.innerHTML = `<input type="checkbox" value="${it.returnId}">
      <div class="pt" title="${it.product}">${it.product || it.returnId}</div>
      ${it.status ? `<span class="st">${it.status}</span>` : '<span></span>'}
      <div class="ps">${[it.buyer, it.reason, it.returnId].filter(Boolean).join(' · ')}</div>`;
    el.appendChild(l);
  });
  updatePickHint();
}
function pastedItems() {
  const ids = ($('pasteIds').value.match(/PO-\d{3}-\d{15,22}(?:-D\d{2})?/g) || []);
  return ids.map(id => id.includes('-D') ? { returnId: id, orderId: id.replace(/-D\d{2}$/, '') } : { returnId: `${id}-D01`, orderId: id });
}
function selectedItems() {
  const ticked = [...$('pick').querySelectorAll('input:checked')].map(i => pageItems.find(p => p.returnId === i.value)).filter(Boolean);
  const map = new Map(); [...ticked, ...pastedItems()].forEach(it => map.set(it.returnId, { returnId: it.returnId, orderId: it.orderId }));
  return [...map.values()];
}
function updatePickHint() {
  const n = selectedItems().length;
  $('pickHint').textContent = n ? `${n} return${n > 1 ? 's' : ''} selected` : '0 selected';
}

// ── Boot ─────────────────────────────────────────────────────────────────────
async function refresh() {
  const s = await chrome.storage.session.get(['job', 'scrapedRows']);
  renderJob(s.job || {}, (s.scrapedRows || []).length);
  const l = await chrome.storage.local.get(['history']);
  renderHistory(l.history || []);
}

document.addEventListener('DOMContentLoaded', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url?.includes('seller.temu.com/return-refund-list.html')) {
    activeTabId = tab.id; onListPage = true;
    $('pageText').textContent = 'Manage returns list detected'; $('dot').className = 'dot ok';
  } else {
    $('pageText').textContent = 'Open Temu Seller Center → Orders → Manage returns';
  }

  document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
    document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === `view-${b.dataset.view}`));
  });

  const hints = {
    page: 'Exports every return visible on the current page.',
    all: 'Clicks through every page of the open list tab (View all, In progress or Completed) first, then exports all of them.',
    custom: 'Tick the returns you want below, or paste IDs. Only those will be exported.'
  };
  document.querySelectorAll('#scopeCard .seg button').forEach(b => b.onclick = () => {
    scope = b.dataset.scope;
    document.querySelectorAll('#scopeCard .seg button').forEach(x => x.classList.toggle('on', x === b));
    $('scopeHint').textContent = hints[scope];
    $('pickCard').classList.toggle('hidden', scope !== 'custom');
    $('rangeBox').classList.toggle('hidden', scope !== 'all');
    if (scope === 'custom' && !$('pick').children.length) loadPicker();
    if (scope === 'all') loadRange();
  });
  ['pageFrom', 'pageTo'].forEach(id => $(id).addEventListener('input', updateRangeCount));
  $('goSettings').onclick = () => document.querySelector('nav button[data-view="settings"]').click();
  $('pickAll').onclick = () => { $('pick').querySelectorAll('input').forEach(i => i.checked = true); updatePickHint(); };
  $('pickNone').onclick = () => { $('pick').querySelectorAll('input').forEach(i => i.checked = false); updatePickHint(); };
  $('pickReload').onclick = loadPicker;
  $('pick').addEventListener('change', updatePickHint);
  $('pasteIds').addEventListener('input', updatePickHint);

  $('btnStart').onclick = () => {
    if (scope === 'custom') {
      const items = selectedItems();
      if (!items.length) { $('pickHint').textContent = 'Select at least one return or paste an ID.'; return; }
      chrome.runtime.sendMessage({ action: 'START_EXTRACTION', tabId: activeTabId, scope, items });
      return;
    }
    const range = scope === 'all' ? { from: +$('pageFrom').value || 1, to: +$('pageTo').value || 1 } : null;
    if (range && range.to < range.from) { $('rangeCount').textContent = '"to" must be ≥ "from"'; return; }
    chrome.runtime.sendMessage({ action: 'START_EXTRACTION', tabId: activeTabId, scope, range });
  };
  $('btnPause').onclick = async () => { const { job } = await chrome.storage.session.get('job'); chrome.runtime.sendMessage({ action: job?.status === 'paused' ? 'RESUME' : 'PAUSE' }); };
  $('btnCancel').onclick = () => chrome.runtime.sendMessage({ action: 'CANCEL' });
  $('btnNew').onclick = () => chrome.runtime.sendMessage({ action: 'RESET' });
  $('btnDownload').onclick = () => requestExcel({});
  $('clearLog').onclick = async () => { const { job } = await chrome.storage.session.get('job'); if (job) await chrome.storage.session.set({ job: { ...job, logs: [] } }); };
  $('clearHist').onclick = () => { if (confirm('Delete all saved exports?')) chrome.runtime.sendMessage({ action: 'DELETE_HISTORY' }); };

  const { settings } = await chrome.storage.local.get('settings');
  renderSettings(settings);
  $('cols').addEventListener('change', saveSettings);
  $('delay').addEventListener('change', saveSettings);
  $('colsAll').onclick = () => { $('cols').querySelectorAll('input').forEach(i => i.checked = true); saveSettings(); };
  $('colsNone').onclick = () => { $('cols').querySelectorAll('input').forEach(i => i.checked = false); saveSettings(); };
  $('colsDefault').onclick = () => { $('cols').querySelectorAll('input').forEach(i => i.checked = true); saveSettings(); };

  chrome.storage.onChanged.addListener(() => refresh());
  await refresh();
  // setInterval removed — storage.onChanged handles live updates
});
