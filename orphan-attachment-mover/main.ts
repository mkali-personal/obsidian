import {
	App,
	FileSystemAdapter,
	Modal,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
	TFolder,
	normalizePath,
} from "obsidian";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "svg"]);
const ORPHAN_DIR_NAME = "obsidian orphan attachments";

interface OrphanMoverSettings {
	attachmentFolder: string;
}

const DEFAULT_SETTINGS: OrphanMoverSettings = {
	attachmentFolder: "",
};

export default class OrphanAttachmentMoverPlugin extends Plugin {
	settings: OrphanMoverSettings = DEFAULT_SETTINGS;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new OrphanMoverSettingTab(this.app, this));

		this.addCommand({
			id: "move-orphan-attachments",
			name: "Move orphan attachments to desktop",
			callback: () => this.run(),
		});
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private async run() {
		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) {
			new Notice("Orphan Attachment Mover only works on desktop.");
			return;
		}

		const folderPath = normalizePath(this.settings.attachmentFolder.trim());
		if (!folderPath || folderPath === "/") {
			new Notice("Set the attachment folder in the Orphan Attachment Mover settings first.");
			return;
		}
		const folder = this.app.vault.getAbstractFileByPath(folderPath);
		if (!(folder instanceof TFolder)) {
			new Notice(`Folder not found in vault: "${folderPath}"`);
			return;
		}

		const candidates = this.collectImages(folder);
		if (candidates.length === 0) {
			new Notice(`No .png/.jpg/.jpeg/.svg files found under "${folderPath}".`);
			return;
		}

		const progress = new Notice(`Scanning vault for references to ${candidates.length} attachment(s)…`, 0);
		let orphans: TFile[];
		try {
			orphans = await this.findOrphans(candidates);
		} finally {
			progress.hide();
		}

		if (orphans.length === 0) {
			new Notice(`All ${candidates.length} attachment(s) are referenced. Nothing to move.`);
			return;
		}

		new ConfirmMoveModal(this.app, orphans, candidates.length, () =>
			this.moveOrphans(adapter, orphans)
		).open();
	}

	/** All image files in the configured folder, including subfolders. */
	private collectImages(folder: TFolder): TFile[] {
		const prefix = folder.path + "/";
		return this.app.vault
			.getFiles()
			.filter(
				(f) =>
					f.path.startsWith(prefix) &&
					IMAGE_EXTENSIONS.has(f.extension.toLowerCase())
			);
	}

	private async findOrphans(candidates: TFile[]): Promise<TFile[]> {
		// Pass 1 (fast path): Obsidian's resolved link cache. Covers wikilinks and
		// markdown links in notes, including extension-less links like ![[image]].
		const referenced = new Set<string>();
		const resolvedLinks = this.app.metadataCache.resolvedLinks;
		for (const sourcePath in resolvedLinks) {
			for (const targetPath in resolvedLinks[sourcePath]) {
				referenced.add(targetPath);
			}
		}
		let remaining = candidates.filter((f) => !referenced.has(f.path));
		if (remaining.length === 0) return [];

		// Pass 2 (safety net): raw-text scan of .md and .canvas files. Catches
		// canvas embeds, HTML <img>, frontmatter fields, and anything else the
		// link cache does not index — and keeps this safe even if the cache is
		// not fully built yet. Any occurrence of the filename counts.
		const contentFiles = this.app.vault
			.getFiles()
			.filter((f) => f.extension === "md" || f.extension === "canvas");
		for (const file of contentFiles) {
			if (remaining.length === 0) break;
			const content = await this.app.vault.cachedRead(file);
			remaining = remaining.filter((img) => !mentionsFile(content, img.name));
		}
		return remaining;
	}

	private async moveOrphans(adapter: FileSystemAdapter, orphans: TFile[]) {
		let destDir: string;
		try {
			destDir = path.join(findDesktopDir(), ORPHAN_DIR_NAME);
			fs.mkdirSync(destDir, { recursive: true });
		} catch (e) {
			new Notice(`Could not create destination folder: ${e}`);
			return;
		}

		let moved = 0;
		const errors: string[] = [];
		for (const file of orphans) {
			try {
				// Copy first, then delete from the vault — safer than a rename
				// (works across drives) and lets Obsidian update its index.
				// copyFileSync overwrites an existing file with the same name.
				const src = adapter.getFullPath(file.path);
				fs.copyFileSync(src, path.join(destDir, file.name));
				await this.app.vault.delete(file);
				moved++;
			} catch (e) {
				errors.push(`${file.path}: ${e}`);
			}
		}

		if (errors.length > 0) {
			console.error("Orphan Attachment Mover — failed moves:", errors);
			new Notice(
				`Moved ${moved} file(s) to "${destDir}". ${errors.length} failed — see developer console (Ctrl+Shift+I).`,
				10000
			);
		} else {
			new Notice(`Moved ${moved} orphan attachment(s) to "${destDir}".`, 10000);
		}
	}
}

/** True if content mentions the filename, plainly or URL-encoded (as in markdown links). */
function mentionsFile(content: string, name: string): boolean {
	if (content.includes(name)) return true;
	const encodedURI = encodeURI(name);
	if (encodedURI !== name && content.includes(encodedURI)) return true;
	const encodedComponent = encodeURIComponent(name);
	return encodedComponent !== encodedURI && content.includes(encodedComponent);
}

function findDesktopDir(): string {
	if (process.platform === "win32") {
		// With OneDrive "Known Folder Move" the real Desktop lives under OneDrive.
		const oneDrive = process.env.OneDrive;
		if (oneDrive) {
			const redirected = path.join(oneDrive, "Desktop");
			if (fs.existsSync(redirected)) return redirected;
		}
	}
	return path.join(os.homedir(), "Desktop");
}

class ConfirmMoveModal extends Modal {
	constructor(
		app: App,
		private orphans: TFile[],
		private totalScanned: number,
		private onConfirm: () => void
	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: "Move orphan attachments?" });
		contentEl.createEl("p", {
			text:
				`${this.orphans.length} of ${this.totalScanned} scanned attachment(s) are not referenced anywhere in the vault. ` +
				`They will be moved to the "${ORPHAN_DIR_NAME}" folder on your desktop. ` +
				`Existing files there with the same name are overwritten. This cannot be undone from Obsidian.`,
		});

		const list = contentEl.createEl("ul");
		list.style.maxHeight = "300px";
		list.style.overflowY = "auto";
		for (const file of this.orphans) {
			list.createEl("li", { text: file.path });
		}

		new Setting(contentEl)
			.addButton((btn) => btn.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((btn) =>
				btn
					.setButtonText(`Move ${this.orphans.length} file(s)`)
					.setWarning()
					.onClick(() => {
						this.close();
						this.onConfirm();
					})
			);
	}

	onClose() {
		this.contentEl.empty();
	}
}

class OrphanMoverSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: OrphanAttachmentMoverPlugin) {
		super(app, plugin);
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Attachment folder")
			.setDesc(
				"Vault-relative path of the folder to scan for orphaned images (subfolders included), e.g. \"attachments\" or \"assets/images\"."
			)
			.addText((text) =>
				text
					.setPlaceholder("attachments")
					.setValue(this.plugin.settings.attachmentFolder)
					.onChange(async (value) => {
						this.plugin.settings.attachmentFolder = value;
						await this.plugin.saveSettings();
					})
			);
	}
}
