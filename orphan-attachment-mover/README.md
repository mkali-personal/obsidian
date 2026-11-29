# Orphan Attachment Mover

Obsidian plugin that scans a configured folder for `.png`, `.jpg`, `.jpeg`, and `.svg` files (subfolders included) and moves any that are not referenced anywhere in the vault to an **"obsidian orphan attachments"** folder on your desktop (created if needed).

## Install

Copy `manifest.json` and `main.js` into your vault at:

```
<vault>/.obsidian/plugins/orphan-attachment-mover/
```

Then enable **Orphan Attachment Mover** in *Settings → Community plugins* (turn off Restricted Mode if needed).

## Use

1. In the plugin's settings, set **Attachment folder** to the vault-relative path of your attachments folder (e.g. `attachments`).
2. Run the command **"Move orphan attachments to desktop"** from the command palette.
3. Review the list of orphans in the confirmation dialog, then click **Move**.

## How references are detected

Two passes; a file is kept if either finds it:

1. **Obsidian's resolved-link cache** — wikilinks and markdown links in notes, including extension-less links like `![[image]]`.
2. **Raw-text scan** of all `.md` and `.canvas` files — any occurrence of the filename (plain or URL-encoded) counts. This catches canvas embeds, HTML `<img>` tags, and frontmatter fields (e.g. `banner:`), and keeps the scan safe even if Obsidian's cache isn't fully built yet.

## Notes and limitations

- **Desktop only** (uses Node `fs` to move files out of the vault). No undo from Obsidian — files are copied to the desktop folder, then deleted from the vault.
- On Windows with OneDrive folder redirection, the redirected Desktop (`%OneDrive%\Desktop`) is used automatically when it exists.
- If a file with the same name already exists in the destination folder (including two orphans with the same name in different subfolders), it is **overwritten**.
- References that live outside `.md`/`.canvas` files — e.g. CSS snippets, other plugins' config, Excalidraw drawings stored as non-markdown — are not detected; such images would be treated as orphans.
- A plain-text mention of a filename in a note counts as a reference (deliberately conservative).

## Build from source

```
npm install
npm run build
```
