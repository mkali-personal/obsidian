'use strict';

const { Plugin, MarkdownView } = require('obsidian');

// Obsidian's own "Insert Markdown link" command (bound to Ctrl/Cmd+K by default).
const BUILTIN_ID = 'editor:insert-link';

// ── Helpers ───────────────────────────────────────────────────────────────────

// True if the text (no surrounding whitespace) looks like a URL.
function isUrl(text) {
  return /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(text)   // https://, obsidian://, file://, ...
      || /^www\.\S+\.\S+$/i.test(text)               // www.example.com
      || /^mailto:\S+@\S+$/i.test(text);             // mailto:someone@example.com
}

// A URL with unbalanced parentheses or "<"/">" would break the "(...)" part of
// a markdown link, so wrap it in <...>, which markdown allows.
function formatUrl(url) {
  let depth = 0;
  for (const ch of url) {
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) break;
  }
  return depth === 0 && !/[<>]/.test(url) ? url : `<${url}>`;
}

// ── Plugin ────────────────────────────────────────────────────────────────────

class UrlAwareLinkPlugin extends Plugin {
  onload() {
    // A separate command too, so it can be bound to another key if wanted.
    this.addCommand({
      id: 'insert-link',
      name: 'Insert Markdown link (URL-aware)',
      editorCallback: (editor) => {
        if (!this.linkFromUrl(editor)) this.app.commands.executeCommandById(BUILTIN_ID);
      },
    });

    // Take over the built-in command, so Ctrl+K (and the command palette entry)
    // get the new behavior without touching the user's hotkey settings.
    this.app.workspace.onLayoutReady(() => this.patchBuiltin());
  }

  patchBuiltin() {
    const commands = this.app.commands;
    if (!commands || typeof commands.executeCommand !== 'function') return;

    const plugin   = this;
    const original = commands.executeCommand;
    let enabled    = true;

    const patched = function (command, ...rest) {
      if (enabled && command && command.id === BUILTIN_ID) {
        try {
          const editor = plugin.activeEditor();
          if (editor && plugin.linkFromUrl(editor)) return true;
        } catch (e) {
          console.error('url-aware-link:', e);
        }
      }
      return original.call(this, command, ...rest);
    };

    commands.executeCommand = patched;
    this.register(() => {
      enabled = false;  // in case another plugin wrapped us and we can't unwrap
      if (commands.executeCommand === patched) commands.executeCommand = original;
    });
  }

  activeEditor() {
    const ws = this.app.workspace;
    if (ws.activeEditor && ws.activeEditor.editor) return ws.activeEditor.editor;
    const view = ws.getActiveViewOfType(MarkdownView);
    return view ? view.editor : null;
  }

  // If the selection is a single URL, turn it into "[](url)" with the cursor
  // between the brackets and return true. Otherwise change nothing, return false.
  linkFromUrl(editor) {
    if (editor.listSelections().length !== 1) return false;

    const m = editor.getSelection().match(/^(\s*)(\S+)(\s*)$/);
    if (!m || !isUrl(m[2])) return false;
    const [, before, url, after] = m;

    const start = editor.posToOffset(editor.getCursor('from'));
    editor.replaceSelection(`${before}[](${formatUrl(url)})${after}`);
    editor.setCursor(editor.offsetToPos(start + before.length + 1));
    return true;
  }
}

module.exports = UrlAwareLinkPlugin;
