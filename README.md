# Personal PDF Library

Your PDF manuals in one place: tagged, searchable inside, and kept on this laptop.

**Open it** with the *Personal PDF Library* shortcut on the desktop. It starts a small helper program and opens the app window. Nothing starts with Windows. To stop the helper, use Settings → Performance and backup → Stop the helper. **Restart the helper**, beside it, starts a fresh one and reloads the page.

## First things to do

1. Press **Browse…** to choose a folder, or paste its path, then press **Add folder**. Your PDFs stay where they are and are never changed.
2. In Settings → Performance and backup, add the program names of your games, so background work pauses while you play.
3. Press **Rescan** in Settings → Folders after adding or moving files. Folders are never watched.

## Where things are

| Folder | Holds |
| --- | --- |
| `data` | Your tags, notes and search index (`library.db`), thumbnails, dropped PDFs (`Inbox`) and automatic copies made before an import (`backups`). **Don't delete it.** |
| `helper` | The helper program (Node.js) |
| `src` | The app's pages (Svelte) |
| `dist` | The built app. `npm run build` makes it again |
| `test` | Tests, run with `npm test` |

`npm run shortcut` puts the desktop shortcut back. If you move this folder, run it again.

**From a fresh copy** (needs Node.js 24 or newer): `npm install`, `npm run build`, then `npm run shortcut`. `data` and `dist` are not kept in Git.

## Shortcuts

`/` search · arrows and Enter choose and open · Ctrl or Shift + click select several · Ctrl+A select all · Esc clear · right-click for more. In the viewer: arrows or Page Up/Down turn pages, the up and down buttons on the page scroll and then turn it, Ctrl+F finds, Ctrl and + or − zoom.

## Good to know

- Scanned pages are read in English only.
- Phones and other PCs on your home network can look but not change anything. Each is off until you set a PIN and switch it on in Settings → Phone and other PCs. That traffic isn't encrypted, so never forward the ports to the internet.
- The helper uses port 4817, and 4818 for the phone. On this laptop open `http://127.0.0.1:4817`; other PCs use this laptop's network address with port 4817, and enter the PIN.

## Frame-rate test

Play the same scene three times: with the app closed, with it open on the laptop screen, and while it is indexing with both pause options turned off. Compare average and lowest frame rates. The plan's pass mark is within 3% of the closed result.
