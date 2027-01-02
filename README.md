# Personal PDF Library

Your PDFs in one place: tagged, searchable inside, and kept on this laptop.

**Open it** with the *Personal PDF Library* shortcut on the desktop. It starts a small helper program and opens the app window. Nothing starts with Windows. To stop the helper, use Settings → Performance and backup → Stop the helper. **Restart the helper**, beside it, starts a fresh one and reloads the page.

## First things to do

1. Press **Browse…** to choose a folder, or paste its path, then press **Add folder**. Your PDFs stay where they are and are never changed.
2. In Settings → Performance and backup, add the program names of your games, so background work pauses while you play.
3. New files are found when you open the app, or when you come back to it after an hour. To find them sooner, press **Rescan** in Settings → Folders. Folders are never watched in between. The check waits while a game is running, and Settings → Performance and backup can turn it off.

## Where things are

| Folder | Holds |
| --- | --- |
| `data` | Your tags, notes and search index (`library.db`), thumbnails, dropped PDFs (`Inbox`) and the daily backups, with a copy made before each import (`backups`). **Don't delete it.** |
| `default` | PDFs you want to be **public**. They go to GitHub and onto the website. Everything else in your library stays off both |
| `helper` | The helper program (Node.js) |
| `shared` | The library's rules and database, used by the helper and by the website |
| `src` | The app's pages (Svelte). `src/web` is the website's library, which runs in the browser |
| `dist` | The built app. `npm run build` makes it again |
| `test` | Tests, run with `npm test` |

`npm run shortcut` puts the desktop shortcut back. If you move this folder, run it again.

**From a fresh copy** (needs Node.js 24 or newer): `npm install`, `npm run build`, then `npm run shortcut`. `data` and `dist` are not kept in Git.

## Backups

Once for each day the app is used, the helper saves your tags, notes, saved pages and settings in `data\backups` and keeps the newest 14. In Settings → Performance and backup you can also choose a second folder, ideally on another drive. To go back to one, press **Import backup…** there and choose the file. Backups don't hold the PDFs themselves.

## The website version

The same project also builds a website that anyone can open. It reads PDFs from folders on the visitor's own computer. No PDF, tag or note is uploaded: they stay in that browser, so export a backup now and then. The PC app and the website keep separate libraries, and a backup from one can be imported into the other.

`IS_PERSONAL` decides which version is built: `true`, the default, is the app on this PC and `false` is the website.

**To put it on Vercel:** in the project's Settings → Environment Variables add `IS_PERSONAL` with the value `false`, then redeploy. `vercel.json` holds the rest. Without the variable the build stops with a message, so the wrong version never goes online.

**The Default folder** is shown to every visitor. Add PDFs to it from the PC app (choose one, then *Add to Default…*, or Settings → Folders → *Add PDFs…*), then press **Commit to website**. It commits only the PDFs in `default` and their tags and product info (`default/tags.json`), pushes them to GitHub and Vercel updates the site. Those tags are read-only on the website, and visitors can add their own beside them. On the website, PDFs that are only in Default stay out of **All PDFs** until the × beside Default is pressed (it becomes a ✓), and Settings → Folders → *Hide Default* leaves them out everywhere. The button needs this folder to be on the `main` branch. A PDF stays in the project's history on GitHub even after you delete it, so only add what may be public for good.

Chrome and Edge on a computer remember your folders, though they may ask for permission again. Safari and Firefox can’t, so they offer to keep a copy of the folder’s PDFs in the browser’s own storage. Without the copy, you choose the folder on each visit.

**Copy link** on the website, for a PDF in Default, copies a link that opens it for anyone, at the page you are on. The link goes by the PDF's name and folder in `default`, so renaming the file there ends it.

**Show in Explorer** on the website opens a file window in the PDF's folder, which is as far as a browser lets a website go. It works in Chrome and Edge on a computer. PDFs in Default have no folder on the visitor's device.

The page itself is kept in the browser, so the website also opens without a connection. The public PDFs still need one.

## Help inside the app

The **?** at the bottom of the left panel opens *How it works*, a short guide. The website also shows it once to each new visitor.

## Shortcuts

`/` search · Alt+C, Alt+W and Alt+R in a search field for match case, whole word and regular expression · arrows and Enter choose and open · Ctrl or Shift + click select several · Ctrl+A select all · Ctrl+V uses a copied picture as the thumbnail of the chosen or open PDF · Esc clear · right-click for more. In the viewer: up and down or Page Up/Down turn pages, left and right go to the PDF before or after in the list (or move across a page that is zoomed in), the up and down buttons on the page scroll and then turn it, Ctrl+F finds, B saves the page with a name and a note, H highlights the selected text in the colour used last, Ctrl and the mouse wheel zoom the PDF around the pointer (Ctrl and + or − zoom the whole app, as in any browser).

**View** in the viewer chooses one page, scrolling through all pages, or two pages side by side, dark pages for the night, and turning this page or the whole PDF. All of it is remembered without changing the file.

## Finding things again

- **Highlights:** select text in a PDF and choose a colour. The same menu can use the text as the brand, model number or device. Click a highlight to change its colour, add a note or remove it. They are listed under Contents, in the details panel and in search. The PDF file isn’t changed.
- **Highlights as text:** *Copy as text* and *Save…*, under a PDF's highlights and saved pages, take them out with their notes and page numbers.
- **Tabs:** every PDF you open gets a tab beside *Library*, which keeps its page, zoom and place, also after the app was closed. Right-click a PDF and choose *Open in new tab*, or click it with the middle button, to open it without leaving the list. Drag tabs to reorder them, and right-click one for more. On a phone, the number at the top lists the open PDFs.
- **Continue reading:** PDFs you started are in a row above All PDFs, and a bar on each thumbnail shows how far you got. × takes one out of the row until you open it again.
- **Saved searches:** search or choose tags, then **Save this search**. It appears in the sidebar with its folder, tags and search text.
- **Suggested product info:** Settings → Suggested product info lists brands, model numbers and devices worked out from names, folders and first pages. Nothing is saved until you accept it.
- **Warranties:** in the sidebar, sorted by end date. A reminder appears when one ends within 30 days.

## Good to know

- Scanned pages are read in English only.
- Phones and other PCs on your home network can look but not change anything. This is off until you set a PIN and switch it on in Settings → Phones and other PCs. That traffic isn't encrypted, so never forward the port to the internet.
- On this laptop open `http://127.0.0.1:4817`. Phones and other PCs use this laptop's network address with port 4818, and enter the PIN. Port 4817 at that address leads there too.

## Frame-rate test

Play the same scene three times: with the app closed, with it open on the laptop screen, and while it is indexing with both pause options turned off. Compare average and lowest frame rates. The plan's pass mark is within 3% of the closed result.
