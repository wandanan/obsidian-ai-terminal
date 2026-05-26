// image-drop.ts — CodeMirror 6 extension: drag-and-drop images from
// system file manager directly into the Obsidian editor.
//
// Saves the image to the vault's attachment folder and inserts a
// wiki-link (![[filename.png]]) at the drop position.

import { EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { FileSystemAdapter, type App, type TFile } from "obsidian";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml", "image/bmp"];

function isImageFile(file: File): boolean {
  return IMAGE_TYPES.some((t) => file.type === t) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(file.name);
}

function findImageFiles(files: FileList): File[] {
  const result: File[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (f && isImageFile(f)) result.push(f);
  }
  return result;
}

/** Sanitize a filename: strip trailing dots/spaces, replace invalid chars. */
function sanitizeFilename(name: string): string {
  // Remove trailing dots and spaces (Windows disallows them)
  let cleaned = name.replace(/[.\s]+$/, "");
  // Replace Windows-invalid characters
  cleaned = cleaned.replace(/[<>:"|?*]/g, "_");
  return cleaned || "image.png";
}

/** Resolve the attachment folder path from Obsidian config. */
function resolveAttachmentDir(app: App): string {
  const config = (app.vault as any).getConfig?.("attachmentFolderPath") ?? "";
  if (!config || config === "/") return ""; // vault root
  if (config === "./") return ""; // same folder as note
  // Strip trailing slashes/dots/spaces
  return config.replace(/[/.\s]+$/, "");
}

/** Get the current markdown file's directory (relative to vault root). */
function currentFileDir(app: App): string {
  const active = app.workspace.getActiveFile();
  if (!active) return "";
  const parts = active.path.replace(/\\/g, "/").split("/");
  parts.pop(); // remove filename
  return parts.join("/");
}

class ImageDropPluginValue {
  private view: EditorView;
  private app: App;

  constructor(view: EditorView, app: App) {
    this.view = view;
    this.app = app;
  }

  update(_update: ViewUpdate): void {
    // No-op — this extension is event-driven only
  }

  destroy(): void {
    // No cleanup needed
  }

  dragover(event: DragEvent): void {
    if (!event.dataTransfer) return;

    const files = event.dataTransfer.files;
    if (!files || files.length === 0) return;

    // Only claim the event if we have image files to handle
    const images = findImageFiles(files);
    if (images.length === 0) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  drop(event: DragEvent): void {
    if (!event.dataTransfer) return;

    const files = event.dataTransfer.files;
    if (!files || files.length === 0) return;

    const images = findImageFiles(files);
    if (images.length === 0) return; // not our concern — let Obsidian handle it

    event.preventDefault();
    event.stopPropagation();

    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    const insertPos = pos !== null ? pos : this.view.state.selection.main.head;

    // Process each image: save to vault, collect link text, then batch-insert
    const links: string[] = [];
    let completed = 0;

    for (const file of images) {
      this.saveImage(file).then((filename) => {
        if (filename) links.push(`![[${filename}]]`);
        completed++;
        if (completed === images.length && links.length > 0) {
          const text = links.join("\n");
          this.view.dispatch({
            changes: { from: insertPos, insert: text },
            selection: { anchor: insertPos + text.length },
          });
        }
      });
    }
  }

  private async saveImage(file: File): Promise<string | null> {
    try {
      const vault = this.app.vault;
      const filename = sanitizeFilename(file.name);

      // Build attachment path manually to avoid getAvailablePathForAttachment
      // which can fail with "File names cannot end with a dot or a space"
      // when the vault's attachment folder config has trailing chars.
      const attachmentDir = resolveAttachmentDir(this.app);
      const dirPrefix = attachmentDir ? attachmentDir + "/" : "";

      // De-duplicate filename
      let targetPath = dirPrefix + filename;
      let existing = vault.getAbstractFileByPath(targetPath);
      if (existing) {
        const dot = filename.lastIndexOf(".");
        const base = dot > 0 ? filename.slice(0, dot) : filename;
        const ext = dot > 0 ? filename.slice(dot) : ".png";
        for (let i = 1; i < 100; i++) {
          targetPath = dirPrefix + base + " " + i + ext;
          existing = vault.getAbstractFileByPath(targetPath);
          if (!existing) break;
        }
      }

      // Ensure attachment directory exists
      if (attachmentDir) {
        const dirFile = vault.getAbstractFileByPath(attachmentDir);
        if (!dirFile) {
          await vault.createFolder(attachmentDir);
        }
      }

      const buffer = await file.arrayBuffer();
      await vault.createBinary(targetPath, buffer);

      // Extract filename from the full path for the wiki-link
      const parts = targetPath.replace(/\\/g, "/").split("/");
      return parts[parts.length - 1];
    } catch (err) {
      console.error("[image-drop] failed to save image:", err);
      return null;
    }
  }
}

export function createImageDropExtension(app: App) {
  return ViewPlugin.define(
    (view) => new ImageDropPluginValue(view, app),
    {
      eventHandlers: {
        dragover(event: DragEvent) { this.dragover(event); },
        drop(event: DragEvent) { this.drop(event); },
      },
    },
  );
}
