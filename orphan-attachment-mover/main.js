var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => OrphanAttachmentMoverPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var fs = __toESM(require("fs"));
var os = __toESM(require("os"));
var path = __toESM(require("path"));
var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set(["png", "jpg", "jpeg", "svg"]);
var ORPHAN_DIR_NAME = "obsidian orphan attachments";
var DEFAULT_SETTINGS = {
  attachmentFolder: ""
};
var OrphanAttachmentMoverPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
  }
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new OrphanMoverSettingTab(this.app, this));
    this.addCommand({
      id: "move-orphan-attachments",
      name: "Move orphan attachments to desktop",
      callback: () => this.run()
    });
  }
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  async run() {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof import_obsidian.FileSystemAdapter)) {
      new import_obsidian.Notice("Orphan Attachment Mover only works on desktop.");
      return;
    }
    const folderPath = (0, import_obsidian.normalizePath)(this.settings.attachmentFolder.trim());
    if (!folderPath || folderPath === "/") {
      new import_obsidian.Notice("Set the attachment folder in the Orphan Attachment Mover settings first.");
      return;
    }
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!(folder instanceof import_obsidian.TFolder)) {
      new import_obsidian.Notice(`Folder not found in vault: "${folderPath}"`);
      return;
    }
    const candidates = this.collectImages(folder);
    if (candidates.length === 0) {
      new import_obsidian.Notice(`No .png/.jpg/.jpeg/.svg files found under "${folderPath}".`);
      return;
    }
    const progress = new import_obsidian.Notice(`Scanning vault for references to ${candidates.length} attachment(s)\u2026`, 0);
    let orphans;
    try {
      orphans = await this.findOrphans(candidates);
    } finally {
      progress.hide();
    }
    if (orphans.length === 0) {
      new import_obsidian.Notice(`All ${candidates.length} attachment(s) are referenced. Nothing to move.`);
      return;
    }
    new ConfirmMoveModal(
      this.app,
      orphans,
      candidates.length,
      () => this.moveOrphans(adapter, orphans)
    ).open();
  }
  /** All image files in the configured folder, including subfolders. */
  collectImages(folder) {
    const prefix = folder.path + "/";
    return this.app.vault.getFiles().filter(
      (f) => f.path.startsWith(prefix) && IMAGE_EXTENSIONS.has(f.extension.toLowerCase())
    );
  }
  async findOrphans(candidates) {
    const referenced = /* @__PURE__ */ new Set();
    const resolvedLinks = this.app.metadataCache.resolvedLinks;
    for (const sourcePath in resolvedLinks) {
      for (const targetPath in resolvedLinks[sourcePath]) {
        referenced.add(targetPath);
      }
    }
    let remaining = candidates.filter((f) => !referenced.has(f.path));
    if (remaining.length === 0)
      return [];
    const contentFiles = this.app.vault.getFiles().filter((f) => f.extension === "md" || f.extension === "canvas");
    for (const file of contentFiles) {
      if (remaining.length === 0)
        break;
      const content = await this.app.vault.cachedRead(file);
      remaining = remaining.filter((img) => !mentionsFile(content, img.name));
    }
    return remaining;
  }
  async moveOrphans(adapter, orphans) {
    let destDir;
    try {
      destDir = path.join(findDesktopDir(), ORPHAN_DIR_NAME);
      fs.mkdirSync(destDir, { recursive: true });
    } catch (e) {
      new import_obsidian.Notice(`Could not create destination folder: ${e}`);
      return;
    }
    let moved = 0;
    const errors = [];
    for (const file of orphans) {
      try {
        const src = adapter.getFullPath(file.path);
        fs.copyFileSync(src, path.join(destDir, file.name));
        await this.app.vault.delete(file);
        moved++;
      } catch (e) {
        errors.push(`${file.path}: ${e}`);
      }
    }
    if (errors.length > 0) {
      console.error("Orphan Attachment Mover \u2014 failed moves:", errors);
      new import_obsidian.Notice(
        `Moved ${moved} file(s) to "${destDir}". ${errors.length} failed \u2014 see developer console (Ctrl+Shift+I).`,
        1e4
      );
    } else {
      new import_obsidian.Notice(`Moved ${moved} orphan attachment(s) to "${destDir}".`, 1e4);
    }
  }
};
function mentionsFile(content, name) {
  if (content.includes(name))
    return true;
  const encodedURI = encodeURI(name);
  if (encodedURI !== name && content.includes(encodedURI))
    return true;
  const encodedComponent = encodeURIComponent(name);
  return encodedComponent !== encodedURI && content.includes(encodedComponent);
}
function findDesktopDir() {
  if (process.platform === "win32") {
    const oneDrive = process.env.OneDrive;
    if (oneDrive) {
      const redirected = path.join(oneDrive, "Desktop");
      if (fs.existsSync(redirected))
        return redirected;
    }
  }
  return path.join(os.homedir(), "Desktop");
}
var ConfirmMoveModal = class extends import_obsidian.Modal {
  constructor(app, orphans, totalScanned, onConfirm) {
    super(app);
    this.orphans = orphans;
    this.totalScanned = totalScanned;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "Move orphan attachments?" });
    contentEl.createEl("p", {
      text: `${this.orphans.length} of ${this.totalScanned} scanned attachment(s) are not referenced anywhere in the vault. They will be moved to the "${ORPHAN_DIR_NAME}" folder on your desktop. Existing files there with the same name are overwritten. This cannot be undone from Obsidian.`
    });
    const list = contentEl.createEl("ul");
    list.style.maxHeight = "300px";
    list.style.overflowY = "auto";
    for (const file of this.orphans) {
      list.createEl("li", { text: file.path });
    }
    new import_obsidian.Setting(contentEl).addButton((btn) => btn.setButtonText("Cancel").onClick(() => this.close())).addButton(
      (btn) => btn.setButtonText(`Move ${this.orphans.length} file(s)`).setWarning().onClick(() => {
        this.close();
        this.onConfirm();
      })
    );
  }
  onClose() {
    this.contentEl.empty();
  }
};
var OrphanMoverSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian.Setting(containerEl).setName("Attachment folder").setDesc(
      'Vault-relative path of the folder to scan for orphaned images (subfolders included), e.g. "attachments" or "assets/images".'
    ).addText(
      (text) => text.setPlaceholder("attachments").setValue(this.plugin.settings.attachmentFolder).onChange(async (value) => {
        this.plugin.settings.attachmentFolder = value;
        await this.plugin.saveSettings();
      })
    );
  }
};
