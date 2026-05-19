// types.ts — Shared types and module-level state for UI Mode

import type { ClaudeSDKProvider } from "./ClaudeSDKProvider";
import type { DeniedToolCall } from "./claude-types";
import type { TurnSlots } from "./ui-components";
import type { SessionRegistry } from "../core/session-registry";

export const UI_MODE_VIEW_TYPE = "ai-terminal-ui-mode";

// ── Module-level message store (survives view recreation) ──

export interface SavedTabContent {
  messagesHtml: string;
  inputValue: string;
}

export const savedTabsContent = new Map<string, SavedTabContent>();

// ── Interfaces ──

export interface UIModeOptions {
  toolName: string;
  cwd: string;
  pluginDir: string;
  onSwitchToTerminal: () => void;
  registry: SessionRegistry;
  permissionMode: 'manual' | 'auto';
  activeModelName?: string;
  onActiveModelChange?: (name: string) => void;
  enabledSkills?: string[];
  onSkillsChange?: (skills: string[]) => void;
  systemRules?: string;
}

export interface StreamingState {
  textContent: string;
  thinkingContent: string;
  currentBlockIndex: number;
  currentBlockType: "text" | "thinking" | "tool_use" | null;
  toolName: string;
  toolInput: string;
}

export interface UITab {
  id: string;
  cwd: string;
  client: ClaudeSDKProvider;

  // Metadata
  title: string;
  firstMessage: string;
  createdAt: number;
  lastActivityAt: number;

  // DOM
  containerEl: HTMLDivElement;
  messagesEl: HTMLDivElement;
  inputEl: HTMLTextAreaElement;
  sendBtn: HTMLButtonElement;
  headerStatusEl: HTMLElement | null;
  headerCwdEl: HTMLElement | null;
  lastCost: string;

  // Streaming state
  streamingState: StreamingState | null;
  turnCount: number;
  isProcessing: boolean;
  turnActive: boolean;
  messageQueue: string[];
  isComposing: boolean;
  deniedTools: DeniedToolCall[];
  slashCommands: string[];

  // Component references — fixed 3-tier turn structure
  currentTurnEl: HTMLElement | null;
  turnSlots: TurnSlots | null;
  currentToolRowEl: HTMLElement | null;
  compContentRef: { el: HTMLElement | null };

  // Status bar
  messageStartTime: number;
  statusTimer: number | null;
  currentOutputTokens: number;
  isThinking: boolean;
  wordRotator: number | null;
  wordIndex: number;

  // Tab UI
  tabBtnEl: HTMLDivElement;
  closeBtnEl: HTMLButtonElement;
}
