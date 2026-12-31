# KAIZOKUO.PK Store

Anime store catalog hosted on GitHub Pages at **https://kaizokuopk.github.io/**.

## Live Google Sheet (manage everything yourself — no coding needed!)

- **Your Sheet:** https://docs.google.com/spreadsheets/d/1bVUyTSfUOGm9mB1ROm0xnyIuQ3d5o2DXsM2-Tm7elG4/edit
- **One-time setup (5 seconds):** Open the Sheet → click **Share** → under *General access* pick **Anyone with the link** → **Viewer** → **Done**. Your website switches to reading the Sheet live immediately!

### How to manage stock
- **Delete a listing:** Right-click the row number → **Delete row**.
- **Mark an item Sold Out (keep it visible so shoppers see what they missed):** Set `Qty` to `0`. It dims automatically and moves to the bottom (shoppers can also tick **In stock only** next to Sort).
- **Add a listing:** Add a new row, pick a category from the **Category dropdown** (`Manga`, `Figures`, `Funko`, `Merch`, `Plushies` — or type a new one to create a new tab automatically).
- **Multiple photos:** Separate filenames or Google Drive share links with commas in the `Images` column (e.g. `images/12.jpg, images/12b.webp`).
- **Custom description:** Optional — only shown inside the enlarged popup when you write something.

## Fallback inventory (`data/stock.json`)

If the Google Sheet isn't publicly viewable yet or fails to load, the website automatically falls back to `data/stock.json`.
