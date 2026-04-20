export interface XTermInstance {
  open(container: HTMLElement): void;
  write(data: string): void;
  writeln(data: string): void;
  focus(): void;
  loadAddon(addon: unknown): void;
  onData(callback: (data: string) => void): DisposableLike;
  onResize?(callback: (payload: { cols: number; rows: number }) => void): DisposableLike;
  dispose(): void;
}

export interface XTermFitAddonInstance {
  fit(): void;
  activate?(terminal: XTermInstance): void;
  dispose?(): void;
  proposedDimensions?: {
    cols: number;
    rows: number;
  };
}

export interface PtyProcess {
  pid: number;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
  onData(callback: (data: string) => void): DisposableLike;
  onExit(callback: (payload: { exitCode: number; signal?: number }) => void): DisposableLike;
}

export interface PtySpawnOptions {
  name?: string;
  cols?: number;
  rows?: number;
  cwd?: string;
  env?: Record<string, string | undefined>;
}

export interface DisposableLike {
  dispose(): void;
}

export interface TerminalSpawnConfig {
  shellPath: string;
  shellArgs: string[];
  cwd: string;
  env: Record<string, string | undefined>;
}

export interface PtyRuntime {
  spawn: (file: string, args: string[], options: PtySpawnOptions) => PtyProcess;
}
