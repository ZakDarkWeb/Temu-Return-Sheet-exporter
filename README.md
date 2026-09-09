# Temu Return Sheet Exporter

Chrome extension (Manifest V3) that exports return / refund requests from **Temu Seller Center → Orders → Manage returns** into an Excel file.

## Features
- Export the current page, a page range (e.g. pages 2–5), or hand-picked returns (tick in the popup or paste Return / Order IDs)
- Pause / resume / cancel mid-run; progress, ETA and a timestamped log
- One row per product — multi-product returns get extra rows with IDs repeated and prices left blank
- 18 columns: Order ID, Buyer Name, Return ID, Product Title, Return Method, Reason, Buyer Comment, Refund Status, Status Note, Revenue Deduction, Amount Requested / Refunded, Received Status, Return Address, Tracking, Order / Requested / Completed dates
- Settings: choose which columns to export, pause between returns
- History: the last 20 exports are kept locally and can be downloaded again with the current column settings
- **v2.4:** Summary totals row at the bottom of every Excel sheet, duplicate-return detection, refreshed UI

## Install
1. Download or clone this repo.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder.
3. Open Temu Seller Center → Orders → Manage returns, click the extension icon and press **Start export**.

## How it works
The background service worker reads return IDs from the list page, opens each return-details page in a background tab, waits for Temu's React app to render, scrapes the details, closes the tab and builds the `.xlsx` with SheetJS.

## Notes
- Works on every list tab (View all, In progress, Completed, Awaiting seller action).
- Temu's CSS class names are hashed and may change with a Temu deploy; if columns come back as `-`, the selectors in `background.js` → `extractReturnDetails` need updating.

## Changelog
### v2.4
- **Fix:** Removed `__debug` field — no longer stored per-row (saves memory)
- **Fix:** Removed unnecessary `setInterval` polling in popup (uses storage events instead)
- **Fix:** Duplicate return detection — same Return ID is skipped with a log warning
- **New:** Summary row at the bottom of Excel (TOTAL count + Amount column sums)
- **New:** Redesigned popup UI — floating cards, gradient buttons, animated progress bar
