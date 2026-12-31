# KAIZOKUO.PK Store

Anime store catalog hosted on GitHub Pages at **https://kaizokuopk.github.io/**.

## How to update stock easily (Google Sheets)

1. Open Google Sheets and import `stock-template.csv` (or create a sheet with these column headers):
   ```
   Category | Title | Series | Price (PKR) | Qty | Images | Description | Condition
   ```
   - **Category**: `Manga`, `Figures`, `Funko`, `Merch`, `Plushies` (or type any new category name — the website creates the tab automatically).
   - **Images**: One photo or **multiple photos separated by commas** (e.g. `images/1.jpg, images/1b.jpg, images/1c.jpg` or Google Drive share links). Clicking a listing opens a larger view with swipe/arrow navigation and bottom dots.
   - **Description**: Completely optional — leave blank unless you want to write a note.
   - **Condition**: Optional — e.g. `Original w/ Box`, `Slightly Rough`, or leave blank.
   - **Qty**: `1+` for available (or delete sold rows).
2. In Google Sheets, click **File → Share → Publish to web**, choose your sheet tab and **Comma-separated values (.csv)**, and copy the link.
3. Paste that link into `SHEET_CSV_URL` at the top of `app.js` and commit.

## Fallback inventory (`data/stock.json`)

If `SHEET_CSV_URL` is blank, the website loads products from `data/stock.json`. Each item accepts an `"images"` array (`["images/1.jpg", "images/1b.jpg"]`) for multiple photos.
