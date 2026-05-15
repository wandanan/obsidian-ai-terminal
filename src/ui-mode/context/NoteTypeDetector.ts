// NoteTypeDetector.ts — Detect the active note's type for context-aware quick actions

import type { NoteContext } from '../claude-types';
import type { App, View, TFile } from 'obsidian';

// Code file extensions mapped to language labels
const CODE_EXTENSIONS: Record<string, string> = {
  '.ts': 'typescript',
  '.js': 'javascript',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.java': 'java',
  '.cpp': 'cpp',
  '.c': 'c',
  '.h': 'c',
  '.css': 'css',
  '.html': 'html',
  '.json': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.toml': 'toml',
  '.sh': 'bash',
  '.bash': 'bash',
};

// Graph view type identifiers in Obsidian
const GRAPH_VIEW_TYPES = ['graph', 'localgraph'];

export class NoteTypeDetector {
  private app: App;
  private currentContext: NoteContext | null = null;
  private changeCallback: ((ctx: NoteContext | null) => void) | null = null;

  constructor(app: App) {
    this.app = app;
  }

  /** Detect the note type of the currently active view */
  detect(view: View): NoteContext | null {
    const viewType = view.getViewType();

    // Check for graph view first (no file associated)
    if (GRAPH_VIEW_TYPES.includes(viewType)) {
      const ctx: NoteContext = {
        type: 'graph',
        filePath: '',
        fileName: '',
        lineCount: 0,
      };
      this.setContext(ctx);
      return ctx;
    }

    // For file-based views, get the associated file
    const file = (view as { file?: TFile }).file;
    if (!file) {
      this.setContext(null);
      return null;
    }

    const ext = ('.' + file.extension).toLowerCase();
    const filePath = file.path;
    const fileName = file.name;

    // Check code extensions
    if (CODE_EXTENSIONS[ext]) {
      const ctx: NoteContext = {
        type: 'code',
        filePath,
        fileName,
        lineCount: 0,
        language: CODE_EXTENSIONS[ext],
      };
      this.setContext(ctx);
      return ctx;
    }

    // Check empty: use view.data for text-based views, fallback to file.stat.size
    let contentLength = 0;
    const dataProp = (view as { data?: string }).data;
    if (typeof dataProp === 'string') {
      contentLength = dataProp.length;
    } else {
      contentLength = file.stat.size;
    }

    if (contentLength < 10) {
      const ctx: NoteContext = {
        type: 'empty',
        filePath,
        fileName,
        lineCount: 0,
      };
      this.setContext(ctx);
      return ctx;
    }

    // Default: regular note (has content, not code, not graph) — no context actions
    this.setContext(null);
    return null;
  }

  /** Register a callback for context changes */
  onContextChange(callback: (ctx: NoteContext | null) => void): void {
    this.changeCallback = callback;
  }

  /** Get the current context */
  get context(): NoteContext | null {
    return this.currentContext;
  }

  private setContext(ctx: NoteContext | null): void {
    this.currentContext = ctx;
    if (this.changeCallback) {
      this.changeCallback(ctx);
    }
  }
}
