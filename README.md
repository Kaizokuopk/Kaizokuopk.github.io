# KAIZOKUO.PK Store

Live anime store catalog hosted on GitHub Pages at **https://kaizokuopk.github.io/**.

## How to update 200+ items easily (Google Sheets — same method as Touhou Store)

1. Open Google Sheets and import `stock-template.csv` (or create a sheet with these column headers):
   ```
   ID | Category | Title | Series | Price (PKR) | Qty | Image | Description | Condition
   ```
   - **Category**: `Manga`, `Figures`, `Merch`, `Plushies` (or type any new category name — the website creates the tab automatically!)
   - **Description**: Optional — leave blank if you don't want one.
   - **Condition**: Optional — e.g. `Brand New`, `Pre-Owned`, `Sealed`, or leave blank.
   - **Qty**: `0` marks an item as **Sold Out** and moves it to the bottom automatically.
   - **Image**: Either a direct image link, a Google Drive share link, or a filename uploaded into `images/` (e.g. `1.jpg` or `images/1.webp`).
2. In Google Sheets, click **File → Share → Publish to web**, choose your sheet tab and **Comma-separated values (.csv)**, and copy the link.
3. Paste that link into `SHEET_CSV_URL` at the top of `app.js` and commit.
4. From then on, editing a row or price in Google Sheets updates your live website automatically — no code editing needed!

## Fallback inventory (`data/stock.json`)

If `SHEET_CSV_URL` is blank, the website loads products from `data/stock.json`.

## Product photos

Upload photos into the `images/` folder (matching the filename in your sheet or `stock.json`), or paste a Google Drive link directly into the `Image` column.
