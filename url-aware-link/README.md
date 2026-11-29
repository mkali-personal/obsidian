# URL-Aware Link

Normally, selecting text and pressing **Ctrl+K** (Cmd+K on Mac) puts the selection in the link's display text: `[selection]()`.
With this plugin, if the selection is a URL, it goes into the URL part instead: `[](https://example.com)`, with the cursor placed between the brackets so you can type the display text.
For any other selection, Ctrl+K works exactly as before.

Recognized as URLs: anything like `scheme://...` (`https://`, `obsidian://`, `file://`, ...), `www.something.tld`, and `mailto:someone@example.com`.
Surrounding spaces in the selection are kept outside the link.

## How Ctrl+K is taken over

The plugin does not change your hotkey settings. Instead, it intercepts Obsidian's built-in **Insert Markdown link** command, so Ctrl+K, the command palette entry, and any custom hotkey you gave that command all get the new behavior.
Disabling the plugin restores the original behavior immediately.

It also adds a separate command, **URL-Aware Link: Insert Markdown link (URL-aware)**, with no default hotkey, in case you prefer to bind it to a different key.

## Install

Copy the `url-aware-link/` folder into `<vault>/.obsidian/plugins/`, then enable it under Settings → Community Plugins.
