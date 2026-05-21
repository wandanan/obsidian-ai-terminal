// claude-types.ts — Claude Code JSON 流协议的类型定义

// ── Stream event type constants (single source of truth for switch cases) ──

export const STREAM_EVENT = {
  MESSAGE_START: "message_start",
  CONTENT_BLOCK_START: "content_block_start",
  CONTENT_BLOCK_DELTA: "content_block_delta",
  CONTENT_BLOCK_STOP: "content_block_stop",
  MESSAGE_DELTA: "message_delta",
  MESSAGE_STOP: "message_stop",
} as const;

// ─── 输出事件类型（Claude Code stdout 输出的 JSON） ───

export interface SystemInitEvent {
  type: "system";
  subtype: "init";
  session_id: string;
  tools: string[];
  model: string;
  slash_commands: string[];
  skills: string[];
  [key: string]: unknown;
}

export interface StreamContentBlockStart {
  type: "content_block_start";
  content_block: { type: "text"; text: string } | { type: "thinking"; thinking: string; signature: string } | { type: "tool_use"; id: string; name: string; input: object };
  index: number;
}

export interface StreamContentBlockDelta {
  type: "content_block_delta";
  delta:
    | { type: "text_delta"; text: string }
    | { type: "thinking_delta"; thinking: string }
    | { type: "input_json_delta"; partial_json: string };
  index: number;
}

export interface StreamContentBlockStop {
  type: "content_block_stop";
  index: number;
}

export interface StreamMessageDelta {
  type: "message_delta";
  delta: { stop_reason: string };
  usage: Record<string, unknown>;
}

export interface StreamEvent {
  type: "stream_event";
  event:
    | { type: "message_start"; message: { id: string; model: string; role: string; content: unknown[]; usage: Record<string, unknown> } }
    | StreamContentBlockStart
    | StreamContentBlockDelta
    | StreamContentBlockStop
    | StreamMessageDelta
    | { type: "message_stop" };
  session_id: string;
  parent_tool_use_id: string | null;
}

export interface AssistantEvent {
  type: "assistant";
  message: {
    model: string;
    id: string;
    role: "assistant";
    type: "message";
    content: Array<
      | { type: "text"; text: string }
      | { type: "thinking"; thinking: string; signature: string }
      | { type: "tool_use"; id: string; name: string; input: object }
    >;
    usage: Record<string, unknown>;
  };
  session_id: string;
}

export interface ResultEvent {
  type: "result";
  subtype: string;
  is_error: boolean;
  duration_ms: number;
  num_turns: number;
  result?: string;
  session_id: string;
  total_cost_usd: number;
  usage: Record<string, unknown>;
}

export interface ToolResultEvent {
  type: "user";
  message: {
    role: "user";
    content: Array<{
      tool_use_id: string;
      type: "tool_result";
      content: string;
      is_error?: boolean;
    }>;
  };
  session_id: string;
  parent_tool_use_id: string | null;
  timestamp?: string;
  tool_use_result?: {
    type: string;
    file?: {
      filePath: string;
      content: string;
      numLines: number;
      startLine: number;
      totalLines: number;
    };
    [key: string]: unknown;
  };
}

export type ClaudeOutputEvent = SystemInitEvent | StreamEvent | AssistantEvent | ResultEvent | ToolResultEvent;

// ─── 输入消息格式（写入 Claude Code stdin） ───

export interface UserMessage {
  type: "user";
  message: {
    role: "user";
    content: string | Array<{ type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } }>;
  };
}

// ─── 权限模式与审批类型 ───

export type PermissionMode = "auto-approve" | "ask-user";

export interface DeniedToolCall {
  toolUseId: string;
  toolName: string;
  toolInput: Record<string, unknown>;
  errorMessage: string;
}

// ─── 回调类型 ───

export interface CompactBoundaryEvent {
  type: "system";
  subtype: "compact_boundary";
  compact_metadata: {
    trigger: "manual" | "auto";
    pre_tokens: number;
    post_tokens?: number;
    duration_ms?: number;
    preserved_segment?: {
      head_uuid: string;
      anchor_uuid: string;
      tail_uuid: string;
    };
  };
  session_id: string;
}

export interface StatusEvent {
  type: "system";
  subtype: "status";
  status: "compacting" | "requesting" | null;
  compact_result?: "success" | "failed";
  compact_error?: string;
  session_id: string;
}

export interface ContextUsage {
  categories: { name: string; tokens: number; color: string }[];
  totalTokens: number;
  maxTokens: number;
  percentage: number;
  autoCompactThreshold?: number;
  isAutoCompactEnabled: boolean;
}

export interface ClaudeStreamCallbacks {
  onInit?: (event: SystemInitEvent) => void;
  onStreamEvent?: (event: StreamEvent) => void;
  onAssistant?: (event: AssistantEvent) => void;
  onToolResult?: (event: ToolResultEvent) => void;
  onPermissionDenied?: (deniedTools: DeniedToolCall[]) => void;
  onResult?: (event: ResultEvent) => void;
  onError?: (error: string) => void;
  onExit?: (code: number | null) => void;
  onCompactBoundary?: (event: CompactBoundaryEvent) => void;
  onStatus?: (event: StatusEvent) => void;
}

// ─── UI Mode 扩展类型 ───

export type NoteType = 'draft' | 'code' | 'graph' | 'empty';

export interface NoteContext {
  type: NoteType;
  filePath: string;
  fileName: string;
  lineCount: number;
  language?: string;
  tags?: string[];
}

export interface QuickActionDef {
  id: string;
  label: string;
  prompt: string;
  noteTypes: NoteType[];
}

export interface SlashCommandDef {
  id: string;
  label: string;
  description: string;
  category: 'system' | 'skill' | 'memory';
}

export interface FileMention {
  path: string;
  name: string;
}

export interface OutgoingMessage {
  text: string;
  mentions: FileMention[];
}

export interface MenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: string;
}

export type MenuState = 'closed' | 'open';

export interface InputState {
  text: string;
  mentions: FileMention[];
  activeMenu: 'slash' | 'at' | 'cap' | null;
  highlightedIndex: number;
  isSending: boolean;
}
