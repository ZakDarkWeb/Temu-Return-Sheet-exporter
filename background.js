// Temu Return Exporter — background service worker
importScripts('xlsx.mini.min.js');

const HEADERS = [
  'Order ID', 'Buyer Name', 'Return ID', 'Product Title', 'Return Method',
  'Reason for Request', 'Buyer Comment', 'Refund Status', 'Status Note', 'Revenue Deduction',
  'Amount Requested', 'Amount Refunded', 'Received Status', 'Return Address',
  'Tracking', 'Order Date', 'Requested Date', 'Completed Date'
];
const WIDTHS = [30, 12, 34, 44, 30, 30, 40, 22, 60, 16, 16, 16, 18, 48, 26, 24, 24, 24];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─── Job state (lives in session storage so popup can close/reopen freely) ───
async function getJob() {
  return (await chrome.storage.session.get('job')).job || { status: 'idle', current: 0, total: 0, logs: [] };
}
async function setJob(patch) {
  const job = { ...(await getJob()), ...patch };
  await chrome.storage.session.set({ job });
  return job;
}
async function log(msg, type = 'info') {
  const job = await getJob();
  const logs = [...(job.logs || []), { t: Date.now(), msg, type }].slice(-80);
  await setJob({ logs });
}
async function control() { return (await chrome.storage.session.get('control')).control || {}; }
async function setControl(patch) {
  await chrome.storage.session.set({ control: { ...(await control()), ...patch } });
}
// Wait here while paused; return false if cancelled
async function checkpoint() {
  for (;;) {
    const c = await control();
    if (c.cancel) return false;
    if (!c.pause) return true;
    await sleep(500);
  }
}

// ─── Message router ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.action) {
    case 'START_EXTRACTION':
      startExtraction(message.tabId, message.scope || 'page', message.items || [], message.range || null);
      sendResponse({ ok: true });
      return;
    case 'PAUSE':
      setControl({ pause: true }).then(() => setJob({ status: 'paused' })).then(() => log('Paused. Resume whenever you are ready.', 'system'));
      return;
    case 'RESUME':
      setControl({ pause: false }).then(() => setJob({ status: 'running' })).then(() => log('Resumed.', 'system'));
      return;
    case 'CANCEL':
      setControl({ cancel: true, pause: false }).then(() => log('Cancelling after the current return…', 'system'));
      return;
    case 'RESET':
      chrome.storage.session.set({ job: { status: 'idle', current: 0, total: 0, logs: [] }, scrapedRows: [], control: {} });
      return;
    case 'GET_EXCEL_DATA':
      buildExcel({ historyId: message.historyId }).then(sendResponse);
      return true;
    case 'DELETE_HISTORY':
      chrome.storage.local.get('history').then(({ history = [] }) =>
        chrome.storage.local.set({ history: message.id ? history.filter(h => h.id !== message.id) : [] }));
      return;
    case 'SAVE_SETTINGS':
      // kept for external callers; popup.js saves directly via chrome.storage.local
      chrome.storage.local.set({ settings: message.settings });
      return;
  }
});

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { columns: HEADERS.slice(), delay: 1, ...(settings || {}) };
}

async function buildExcel({ historyId } = {}) {
  let rows;
  if (historyId) {
    const { history = [] } = await chrome.storage.local.get('history');
    rows = history.find(h => h.id === historyId)?.rows || [];
  } else {
    rows = (await chrome.storage.session.get('scrapedRows')).scrapedRows || [];
  }
  if (!rows.length) return { base64: null };
  const { columns } = await getSettings();
  const cols = HEADERS.filter(h => columns.includes(h));
  if (!cols.length) return { base64: null, error: 'No columns selected. Enable at least one column in Settings.' };
  try {
    const wb = XLSX.utils.book_new();
    const data = rows.map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? '-'])));
    const ws = XLSX.utils.json_to_sheet(data, { header: cols });
    ws['!cols'] = cols.map(c => ({ wch: WIDTHS[HEADERS.indexOf(c)] }));
    ws['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(cols.length - 1)}${rows.length + 1}` };
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };
    // ── Summary row at the bottom ──────────────────────────────────────────
    // Note: autofilter intentionally stops before summary row so filters don't hide it
    ws['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(cols.length - 1)}${rows.length + 1}` };
    const numCols = ['Amount Requested', 'Amount Refunded', 'Revenue Deduction'];
    const sumRow = Object.fromEntries(cols.map(c => {
      if (c === 'Order ID') return [c, `TOTAL: ${rows.length} returns`];
      if (numCols.includes(c)) {
        const total = rows.reduce((a, r) => {
          const n = parseFloat(String(r[c] || '').replace(/[^0-9.-]/g, ''));
          return a + (isNaN(n) ? 0 : n);
        }, 0);
        return [c, total > 0 ? `$${total.toFixed(2)}` : '-'];
      }
      return [c, ''];
    }));
    XLSX.utils.sheet_add_json(ws, [sumRow], { header: cols, skipHeader: true, origin: -1 });
    XLSX.utils.book_append_sheet(wb, ws, 'Returns');
    return { base64: XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }), count: rows.length };
  } catch (e) {
    return { base64: null, error: e.message };
  }
}

// Save a finished/stopped run to history (persists across browser restarts)
async function saveToHistory(status, scope, listLabel) {
  const rows = (await chrome.storage.session.get('scrapedRows')).scrapedRows || [];
  if (!rows.length) return;
  const { history = [] } = await chrome.storage.local.get('history');
  const job = await getJob();
  history.unshift({
    id: `${Date.now()}`, at: Date.now(), status, scope, list: listLabel || '',
    count: rows.length, total: job.total || rows.length,
    duration: Date.now() - (job.startedAt || Date.now()), rows
  });
  await chrome.storage.local.set({ history: history.slice(0, 20) });
}

// ─── Tab helpers ─────────────────────────────────────────────────────────────
function waitForTabLoad(tabId, maxMs = 15000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(listener); resolve(); } };
    function listener(id, info) { if (id === tabId && info.status === 'complete') finish(); }
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId, t => { if (t && t.status === 'complete') finish(); });
    setTimeout(finish, maxMs);
  });
}

// Poll until Temu's React app has rendered the return-details header + item table
async function waitForDetailContent(tabId, maxMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const res = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          // 1) URL has ?parent_after_sales_sn=PO-xxx — fastest check
          if (/[?&]parent_after_sales_sn=PO-/.test(location.search)) {
            // still wait for the item table to render
            return !!document.querySelector('table.TB_tableWrapper_123 tbody tr');
          }
          // 2) hashed class fallback (div._3Lo0nKQS = "Return ID: PO-..." header)
          return !!(document.querySelector('div._3Lo0nKQS') ||
                    /Return ID:\s*PO-/.test(document.body?.innerText || ''))
                 && !!document.querySelector('table.TB_tableWrapper_123 tbody tr');
        }
      });
      if (res[0]?.result) { await sleep(1500); return true; }
    } catch (_) {}
    await sleep(700);
  }
  return false;
}

async function run(tabId, func, args = []) {
  const res = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res[0]?.result;
}

// ─── Collect return IDs (current page, or a page range via ?pageNumber=) ────
async function waitForListContent(tabId, maxMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const ok = await run(tabId, () => !!document.querySelector('div._2sLmFMz0') || /\b0 requests\b|Total 0 items/i.test(document.body?.innerText || ''));
      if (ok) { await sleep(800); return true; }
    } catch (_) {}
    await sleep(600);
  }
  return false;
}

async function collectReturnIds(tabId, scope, range) {
  const seen = new Map();
  const add = items => items.forEach(it => { if (!seen.has(it.returnId)) seen.set(it.returnId, it); });

  if (scope !== 'all') { add(await run(tabId, extractReturnIdsFromList) || []); return [...seen.values()]; }

  const tab = await chrome.tabs.get(tabId);
  const base = new URL(tab.url);
  const from = Math.max(1, range?.from || 1);
  const to = Math.max(from, range?.to || from);
  await log(`Reading pages ${from} to ${to}…`, 'system');

  for (let p = from; p <= to; p++) {
    if (!(await checkpoint())) break;
    base.searchParams.set('pageNumber', String(p));
    await chrome.tabs.update(tabId, { url: base.toString() });
    await waitForTabLoad(tabId);
    await waitForListContent(tabId);
    const items = await run(tabId, extractReturnIdsFromList) || [];
    const before = seen.size;
    add(items);
    if (!items.length) { await log(`Page ${p}: empty — stopping here.`, 'system'); break; }
    if (seen.size === before) { await log(`Page ${p}: same returns as before — stopping here.`, 'system'); break; }
    await log(`Page ${p}: ${items.length} returns (${seen.size} total)`, 'info');
    await setJob({ total: seen.size, pagesDone: p - from + 1 });
  }
  return [...seen.values()];
}

// ─── Main orchestrator ───────────────────────────────────────────────────────
async function startExtraction(tabId, scope, customItems, range) {
  await chrome.storage.session.set({ scrapedRows: [], control: {}, job: { status: 'running', current: 0, total: 0, scope, startedAt: Date.now(), logs: [] } });
  const settings = await getSettings();
  const delayMs = Math.max(0, Number(settings.delay ?? 1)) * 1000;

  let sessn = '', listLabel = '';
  try {
    listLabel = await run(tabId, () => {
      const sel = document.querySelector('div._1Df0DsZn [class*="_2YJurMGo"], div._1Df0DsZn ._1K-GEGiz');
      const t = (sel?.innerText || '').replace(/\d+$/, '').trim();
      return t || 'View all';
    }) || '';
    const t = await chrome.tabs.get(tabId);
    const m = (t.url || '').match(/[?&]_x_sessn_id=([^&]+)/);
    if (m) sessn = `&_x_sessn_id=${m[1]}`;
  } catch (_) {}

  try {
    let items;
    if (scope === 'custom') {
      await log(`Using ${customItems.length} returns you selected.`, 'system');
      items = customItems;
    } else {
      await log(scope === 'all' ? 'Collecting return IDs from every page…' : 'Reading return IDs from the current page…', 'system');
      items = await collectReturnIds(tabId, scope, range);
    }
    if (!items.length) {
      await setJob({ status: 'error', error: 'No returns found. Make sure the list has loaded and shows at least one return.' });
      return;
    }
    await setJob({ total: items.length });
    await log(`${items.length} returns queued. Opening detail pages in the background…`, 'success');

    for (let i = 0; i < items.length; i++) {
      if (!(await checkpoint())) { await setJob({ status: 'cancelled' }); await log(`Stopped at ${i} of ${items.length}. Rows so far are still downloadable.`, 'system'); await saveToHistory('cancelled', scope, listLabel); return; }
      const item = items[i];
      const url = `https://seller.temu.com/return-details.html?parent_order_sn=${item.orderId}&parent_after_sales_sn=${item.returnId}${sessn}`;
      let tab = null;
      try {
        tab = await chrome.tabs.create({ url, active: false });
        await waitForTabLoad(tab.id);
        const ok = await waitForDetailContent(tab.id);
        let row = await run(tab.id, extractReturnDetails);
        if (!ok && (!row || Object.values(row).filter(v => v && v !== '-').length <= 3)) {
          // one retry: reload and wait again
          await chrome.tabs.reload(tab.id);
          await waitForTabLoad(tab.id);
          await waitForDetailContent(tab.id);
          row = await run(tab.id, extractReturnDetails);
        }
        if (row) {
          if (row['Return ID'] === '-') row['Return ID'] = item.returnId;
          if (row['Order ID'] === '-') row['Order ID'] = item.orderId;
          const products = row.__items || [];
          delete row.__items; // __debug removed — no longer stored
          const rows = (await chrome.storage.session.get('scrapedRows')).scrapedRows || [];
          // ── Duplicate detection ───────────────────────────────────────────
          if (rows.some(r => r['Return ID'] === row['Return ID'])) {
            await log(`${item.returnId}: duplicate — already exported, skipped.`, 'system');
          } else {
            rows.push(row);
            // Extra products of the same return → their own rows: IDs repeated, prices left blank
            for (const p of products.slice(1)) {
              rows.push({
                'Order ID': row['Order ID'], 'Buyer Name': row['Buyer Name'], 'Return ID': row['Return ID'],
                'Product Title': p.title, 'Reason for Request': p.reason, 'Buyer Comment': p.comment,
                'Refund Status': p.refundStatus,
                'Return Method': '', 'Status Note': '', 'Revenue Deduction': '', 'Amount Requested': '', 'Amount Refunded': '',
                'Received Status': '', 'Return Address': '', 'Tracking': '', 'Order Date': '', 'Requested Date': '', 'Completed Date': ''
              });
            }
            await chrome.storage.session.set({ scrapedRows: rows });
            await log(`${item.returnId} · ${products.length > 1 ? products.length + ' products · ' : ''}${row['Reason for Request']} · ${row['Refund Status']}`, 'info');
          }
        } else {
          await log(`${item.returnId}: page gave no data`, 'error');
        }
      } catch (err) {
        await log(`${item.returnId}: ${err.message}`, 'error');
      } finally {
        if (tab?.id) { try { await chrome.tabs.remove(tab.id); } catch (_) {} }
      }
      await setJob({ current: i + 1 });
      if (delayMs && i < items.length - 1) await sleep(delayMs);
    }

    const count = ((await chrome.storage.session.get('scrapedRows')).scrapedRows || []).length;
    await setJob({ status: 'done', finishedAt: Date.now() });
    await saveToHistory('done', scope, listLabel);
    await log(`Done. ${count} returns exported — download the Excel file below.`, 'success');
  } catch (err) {
    await setJob({ status: 'error', error: err.message });
    await log(err.message, 'error');
  }
}

// ─── List page scraper ───────────────────────────────────────────────────────
function extractReturnIdsFromList() {
  const items = [];
  const seen = new Set();
  // Preferred: the card layout (Return ID span is div._wY7LIHSS > ._28STvcgf)
  document.querySelectorAll('div._2sLmFMz0').forEach(card => {
    const t = card.innerText || '';
    const r = t.match(/Return ID:\s*(PO-\d{3}-\d+-D\d{2})/);
    const o = t.match(/Order ID:\s*(PO-\d{3}-\d+)(?!-D)/);
    if (r && !seen.has(r[1])) {
      seen.add(r[1]);
      items.push({
        returnId: r[1], orderId: o ? o[1] : r[1].replace(/-D\d{2}$/, ''),
        buyer: (t.match(/Buyer name:\s*(\S+)/) || [])[1] || '',
        product: card.querySelector('div._16kogu_Q')?.innerText?.trim() || '',
        reason: (t.match(/Reason for request:\s*([^\n]+)/) || [])[1]?.trim() || '',
        status: card.querySelector('div._3EPN3tjE')?.innerText?.trim() || card.querySelector('div._260PgGaG')?.firstChild?.textContent?.trim() || ''
      });
    }
  });
  if (items.length) return items;
  // Fallback: regex over the whole page
  const pt = document.body.innerText || '';
  [...pt.matchAll(/\bPO-\d{3}-\d{17,20}-D\d{2}\b/g)].forEach(m => {
    if (!seen.has(m[0])) { seen.add(m[0]); items.push({ returnId: m[0], orderId: m[0].replace(/-D\d{2}$/, '') }); }
  });
  return items;
}

// ─── Detail Page Scraper ─────────────────────────────────────────────────────
// All selectors verified against live Temu DOM (Sep 2026).
// Primary strategy: URL search params (100% stable, no CSS hashing).
// Secondary: confirmed hashed class selectors.
// Tertiary: innerText regex (survive future CSS renames).
function extractReturnDetails() {
  const txt = el => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const q   = (sel, root = document) => txt(root.querySelector(sel)) || '-';
  const pt  = (document.body?.innerText || '').replace(/\r/g, '');

  // ── Return ID & Order ID from URL (most stable — these are query params) ───
  const params = new URLSearchParams(window.location.search);
  const returnId = params.get('parent_after_sales_sn')
    || (q('div._3Lo0nKQS').match(/PO-\d{3}-\d{14,20}-D\d{2}/) || [])[0]
    || (pt.match(/PO-\d{3}-\d{14,20}-D\d{2}/) || [])[0]
    || '-';
  const orderId = params.get('parent_order_sn')
    || q('span._3EaTbW9P')   // <span class="_3EaTbW9P ...">PO-211-...</span>
    || ((pt.match(/Order ID:\s*(PO-\d{3}-\d+)/) || [])[1])
    || '-';

  // ── Buyer name ───────────────────────────────────────────────────────────────
  // DOM: <span class="_1l6BjFzu">dr***ds</span>
  const buyerName = (q('span._1l6BjFzu') !== '-' ? q('span._1l6BjFzu')
    : ((pt.match(/Buyer name:\s*(\S+)/) || [])[1] || '-')).replace(/[)\]，,;:]+$/, '');

  // ── Dates (div._1hQoQYzJ children; label=div._1c2yFmcg, value=div._1z0oYgS0) ─
  // DOM confirmed: "Order date", "Requested date", "Completed date"
  const dates = {};
  document.querySelectorAll('div._1hQoQYzJ > div').forEach(p => {
    const l = txt(p.querySelector('div._1c2yFmcg')).toLowerCase();
    const v = txt(p.querySelector('div._1z0oYgS0')) || '-';
    if      (l.includes('order'))     dates.order     = v;
    else if (l.includes('request'))   dates.requested = v;
    else if (l.includes('complet'))   dates.completed = v;
  });

  // ── Return method ─────────────────────────────────────────────────────────────
  // List page badge: div._260PgGaG → "Returnless refund"
  // Detail info row: div._gdkIVj9g with label div._cqeFj77Z "Return method", value div._3ACEwTIM
  let returnMethod = '-';
  const badge = document.querySelector('div._260PgGaG');
  if (badge) returnMethod = txt(badge.firstElementChild) || txt(badge);
  if (!returnMethod || returnMethod === '-') {
    for (const blk of document.querySelectorAll('div._gdkIVj9g')) {
      if (/^Return method/i.test(txt(blk.querySelector('div._cqeFj77Z')))) {
        returnMethod = q('div._3ACEwTIM', blk); break;
      }
    }
  }
  if (!returnMethod || returnMethod === '-') {
    const m = pt.match(/Return method[\s\S]{0,30}?\n([^\n]+)/i);
    if (m) returnMethod = m[1].trim();
  }

  // ── Return address & tracking ─────────────────────────────────────────────────
  // DOM: div._1KkV38FI (special address block) OR search by label "Return address"
  //      Recipient name: div._3lQkcl05 | address lines: div._26c0Qzz8
  let returnAddress = '-', tracking = '-';
  const addrBlk = document.querySelector('div._1KkV38FI') ||
    [...document.querySelectorAll('div._gdkIVj9g')].find(b =>
      /^Return address/i.test(txt(b.querySelector('div._cqeFj77Z'))));
  if (addrBlk) {
    const name = txt(addrBlk.querySelector('div._3lQkcl05'));
    const addr = txt(addrBlk.querySelector('div._26c0Qzz8'));
    returnAddress = [name, addr].filter(Boolean).join(', ') || '-';
  }
  if (returnAddress === '-') {
    const m = pt.match(/Return address[\s\S]{0,10}?\n([\s\S]*?)(?=\nReturn tracking|\nReturn shipping|\nItem details|\n\n|$)/i);
    if (m) returnAddress = m[1].split('\n').map(s => s.trim()).filter(Boolean).join(', ');
  }
  // Tracking: span._WbpfCisM contains "Courier: UPS, Tracking number: 1Z..."
  const trkEl = document.querySelector('span._WbpfCisM');
  if (trkEl) {
    const trkTxt = txt(trkEl);
    const trk = trkTxt.match(/Courier:\s*([^,]+),\s*Tracking number:\s*(\S+)/i);
    if (trk) tracking = `${trk[1].trim()} ${trk[2]}`;
    else if (trkTxt.length > 4) tracking = trkTxt; // raw fallback
  } else {
    const trk = pt.match(/Courier:\s*([^,\n]+),\s*Tracking number:\s*(\S+)/i);
    if (trk) tracking = `${trk[1].trim()} ${trk[2]}`;
  }

  // ── Item table ───────────────────────────────────────────────────────────────
  // table.TB_tableWrapper_123 (class is stable — it's a component class, not hashed)
  // thead th → "Item", "Reason for request", "Amount request to refund",
  //             "Amount refund to buyer", "Revenue deduction", "Refund status"
  // Item td:  div._3UIuUj8t (title) | div._1PEruwXl (variant)
  // Reason td: div._2ThunTEf (reason) | div._2TjxgpAE (comment, prefixed "Comment: ")
  // Amount td: div._2qDIeIQa
  // Refund status td: div._2IhoDkKp (inner text)
  const table = document.querySelector('table.TB_tableWrapper_123');
  const items = [];
  if (table) {
    const heads = [...table.querySelectorAll('thead th')].map(th => txt(th).toLowerCase());
    const col = re => heads.findIndex(h => re.test(h));
    for (const tr of table.querySelectorAll('tbody tr')) {
      const tds  = [...tr.querySelectorAll('td')];
      const cell = re => { const i = col(re); return i >= 0 ? tds[i] : null; };
      const it = {};
      const itemTd = cell(/^item/);
      it.title   = itemTd ? q('div._3UIuUj8t', itemTd) : '-';
      it.variant = itemTd ? q('div._1PEruwXl', itemTd) : '-';
      it.sku     = itemTd ? (txt(itemTd).match(/SKU ID:\s*(\d+)/) || [])[1] || '-' : '-';
      const rTd   = cell(/^reason/);
      it.reason  = rTd ? (q('div._2ThunTEf', rTd) !== '-' ? q('div._2ThunTEf', rTd) : txt(rTd)) : '-';
      it.comment = rTd ? q('div._2TjxgpAE', rTd).replace(/^Comment:\s*/i, '') : '-';
      const aqTd = cell(/amount request/);
      it.amtRequested = aqTd ? q('div._2qDIeIQa,span._2qDIeIQa', aqTd) : '-';
      const abTd = cell(/amount refund to buyer/);
      it.amtRefunded  = abTd ? q('div._2qDIeIQa,span._2qDIeIQa', abTd) : '-';
      const rvTd = cell(/revenue deduction/);
      it.revenueTable = rvTd ? q('div._2qDIeIQa,span._2qDIeIQa', rvTd) : '-';
      const rsTd = cell(/refund status/);
      // div._2IhoDkKp wraps "Not refunded yet", "Fully refunded", etc.
      it.refundStatus = rsTd ? (q('div._2IhoDkKp', rsTd) !== '-' ? q('div._2IhoDkKp', rsTd) : txt(rsTd)) : '-';
      if (it.title !== '-' || it.reason !== '-') items.push(it);
    }
  }
  if (!items.length) items.push({ title: '-', variant: '-', sku: '-', reason: '-', comment: '-', amtRequested: '-', amtRefunded: '-', revenueTable: '-', refundStatus: '-' });

  const first = items[0];
  let productTitle  = first.title,     reason      = first.reason;
  let refundStatus  = first.refundStatus;
  const amtRequested = first.amtRequested, amtRefunded = first.amtRefunded, revenueTable = first.revenueTable;

  // Fallbacks for title/reason when table cell is empty
  if (!productTitle || productTitle === '-') productTitle = q('div._3UIuUj8t');
  if (!reason || reason === '-') reason = q('div._2ThunTEf');
  if (!reason || reason === '-') {
    // After-sale history section: div._7Njbp-Ie rows with label div._1yBuB1Y2 / value div._3pzcFMPu
    for (const row of document.querySelectorAll('div._7Njbp-Ie')) {
      if (/reason for request/i.test(txt(row.querySelector('div._1yBuB1Y2')))) {
        reason = q('div._3pzcFMPu', row); break;
      }
    }
  }
  if (!refundStatus || refundStatus === '-') refundStatus = q('div._2IhoDkKp');

  // ── Status header badge & status note ────────────────────────────────────────
  // div._11E8sDXl = short badge like "Fully refunded automatically" (only present for some states)
  // span._1j6IPwAx = longer notice text → goes to Status Note column
  let statusNote = '-';
  const headerStatus = q('div._11E8sDXl');
  if (headerStatus !== '-') {
    if (headerStatus.length <= 50 && !/[.!]/.test(headerStatus)) {
      refundStatus = (refundStatus && refundStatus !== '-' && refundStatus !== headerStatus)
        ? `${headerStatus} (${refundStatus})` : headerStatus;
    } else {
      statusNote = headerStatus;
    }
  }
  if (statusNote === '-') {
    const n = q('span._1j6IPwAx');
    if (n !== '-') statusNote = n;
  }

  // ── Revenue deduction: refund summary row first, then table cell ─────────────
  // div._16dQuNGB div._3cGMljUG — only present after a refund is processed
  let revenueDeduction = q('div._16dQuNGB div._3cGMljUG');
  if (revenueDeduction === '-') revenueDeduction = revenueTable || '-';

  // ── Received status: after-sale timeline div._1CEOtaS8 entries ───────────────
  // Timeline: "Returned package received", "package has been sent", etc.
  let receivedStatus = '-';
  const events = [...document.querySelectorAll('div._1CEOtaS8')].map(txt);
  const hasEv = re => events.some(e => re.test(e)) || re.test(pt);
  if      (hasEv(/Returned package received/i))           receivedStatus = 'Item Received';
  else if (hasEv(/package has been sent/i))               receivedStatus = 'Package Sent';
  else if (hasEv(/issued a (?:full|partial )?refund/i))   receivedStatus = 'Refund Issued';
  else if (hasEv(/Waiting for your response/i))           receivedStatus = 'Waiting for Response';
  else if (hasEv(/Buyer requests? a return/i))            receivedStatus = 'Requested';

  // ── Buyer comment ─────────────────────────────────────────────────────────────
  // Primary: table Reason column div._2TjxgpAE (Comment: ...)
  // Fallback: history section div._7Njbp-Ie row with label "Comment"
  let comment = first.comment;
  if (!comment || comment === '-') {
    for (const row of document.querySelectorAll('div._7Njbp-Ie')) {
      if (/^Comment/i.test(txt(row.querySelector('div._1yBuB1Y2')))) {
        comment = q('div._3pzcFMPu', row); break;
      }
    }
  }

  return {
    'Order ID':           orderId,
    'Buyer Name':         buyerName,
    'Return ID':          returnId,
    'Product Title':      productTitle,
    'Return Method':      returnMethod,
    'Reason for Request': reason      || '-',
    'Buyer Comment':      comment     || '-',
    'Refund Status':      refundStatus || '-',
    'Status Note':        statusNote,
    'Revenue Deduction':  revenueDeduction,
    'Amount Requested':   amtRequested || '-',
    'Amount Refunded':    amtRefunded  || '-',
    'Received Status':    receivedStatus,
    'Return Address':     returnAddress,
    'Tracking':           tracking,
    'Order Date':         dates.order     || '-',
    'Requested Date':     dates.requested || '-',
    'Completed Date':     dates.completed || '-',
    __items: items
  };
}
