# Claudian 多提供商 AI 引擎架构分析文档

## 1. 项目概述

**Claudian** 是一个 Obsidian 插件，将 AI 对话引擎嵌入到侧边栏和行内编辑流程中。它采用**多提供商架构设计**，支持将 **Claude Code SDK** 和 **OpenAI Codex app-server** 作为 AI 引擎，并通过统一的运行时接口实现提供商抽象。

---

## 2. 核心架构模式

### 2.1 提供商抽象层

架构采用 **Registry + Interface** 模式实现提供商抽象：

```
┌─────────────────────────────────────────────────────────────────┐
│                      Feature Layer                               │
│         (src/features/chat, src/features/inline-edit)           │
└───────────────────────────┬─────────────────────────────────────┘
                            │ 依赖 core/contracts
┌───────────────────────────▼─────────────────────────────────────┐
│                    Core Layer                                    │
│  ┌──────────────────┐  ┌───────────────────────────────────────┐│
│  │ ProviderRegistry │  │ ProviderWorkspaceRegistry              ││
│  │ (运行时工厂)      │  │ (工作区服务：命令、Agent、MCP、设置Tab)││
│  └──────────────────┘  └───────────────────────────────────────┘│
│  ┌───────────────────────────────────────────────────────────────┐│
│  │ ChatRuntime Interface (Provider-Neutral Runtime Contract)    ││
│  └───────────────────────────────────────────────────────────────┘│
└───────────────────────────┬─────────────────────────────────────┘
                            │ 实现边界
┌───────────────────────────▼─────────────────────────────────────┐
│                   Provider Layer                                 │
│  ┌─────────────────────┐    ┌───────────────────────────────────┐│
│  │ Claude Provider     │    │ Codex Provider                    ││
│  │ (ClaudeChatRuntime) │    │ (CodexChatRuntime)               ││
│  └─────────────────────┘    └───────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 关键注册机制

**`ProviderRegistry`** (`src/core/providers/ProviderRegistry.ts:27-177`)
- 管理 **Chat-facing 服务工厂**：运行时创建、标题生成、指令精炼、行内编辑服务
- 通过 `ProviderRegistration` 接口定义提供商契约

**`ProviderWorkspaceRegistry`** (`src/core/providers/ProviderWorkspaceRegistry.ts:1-109`)
- 管理 **App-level 工作区服务**：命令目录、Agent Mention、CLI 解析、MCP 管理器、设置 Tab 渲染

---

## 3. 提供商支持详情

### 3.1 Claude Provider（默认提供商）

| 属性 | 值 |
|------|-----|
| **ProviderId** | `'claude'` |
| **默认状态** | `isEnabled: () => true` |
| **底层引擎** | `@anthropic-ai/claude-agent-sdk` |
| **通信协议** | SDK Persistent Query + Cold-start Query |

**核心运行时实现** (`src/providers/claude/runtime/ClaudeChatRuntime.ts`)
- **Persistent Query 模式**：跨 turn 保持活跃，消除冷启动延迟
- **动态更新**：通过 SDK API 动态调整模型、Thinking Tokens、Permission Mode、MCP Servers
- **消息通道队列**：`MessageChannel` 管理 turn 消息队列和合并
- **崩溃恢复**：检测 SDK 失败并自动重启 persistent query

**Claude 特有功能**：
- MCP Tools 支持
- Rewind（回滚）
- Plugin 系统
- Agent 系统
- 运行时发现的 Slash Commands

### 3.2 Codex Provider（可选提供商）

| 属性 | 值 |
|------|-----|
| **ProviderId** | `'codex'` |
| **默认状态** | `isEnabled: (settings) => getCodexProviderSettings(settings).enabled` |
| **底层引擎** | `codex app-server` |
| **通信协议** | JSON-RPC 2.0 over stdio |

**核心运行时实现** (`src/providers/codex/runtime/CodexChatRuntime.ts`)
- **Thread 管理**：`thread/start`, `thread/resume`, `thread/fork`, `thread/rollback`
- **Turn 流程**：`turn/start` → 通知流 → `turn/completed`
- **双工具源策略**：Session JSONL 文件尾读（transcript mode）+ RPC 通知
- **Turn Steer**：支持实时 steer 输入注入

**Codex 特有功能**：
- Turn Steer（实时输入注入）
- Skill 系统（`$skill` 语法）
- Subagent 定义（`.agents/` 目录）

---

## 4. 能力对比矩阵

| 能力 | Claude | Codex |
|------|:------:|:-----:|
| `supportsPersistentRuntime` | ✓ | ✓ |
| `supportsNativeHistory` | ✓ | ✓ |
| `supportsPlanMode` | ✓ | ✓ |
| `supportsRewind` | ✓ | ✗ |
| `supportsFork` | ✓ | ✓ |
| `supportsProviderCommands` | ✓ | ✗ |
| `supportsImageAttachments` | ✓ | ✓ |
| `supportsInstructionMode` | ✓ | ✓ |
| `supportsMcpTools` | ✓ | ✗ |
| `supportsTurnSteer` | ✗ | ✓ |
| `reasoningControl` | `'effort'` | `'effort'` |

*来源: `src/providers/claude/capabilities.ts` & `src/providers/codex/capabilities.ts`*

---

## 5. ChatRuntime 统一契约

所有提供商必须实现 `ChatRuntime` 接口 (`src/core/runtime/ChatRuntime.ts`)：

```typescript
export interface ChatRuntime {
  readonly providerId: ProviderId;

  // 核心方法
  getCapabilities(): Readonly<ProviderCapabilities>;
  prepareTurn(request: ChatTurnRequest): PreparedChatTurn;
  query(turn: PreparedChatTurn, history?: ChatMessage[], options?: ChatRuntimeQueryOptions): AsyncGenerator<StreamChunk>;
  cancel(): void;
  cleanup(): void;

  // 会话管理
  syncConversationState(conversation: ChatRuntimeConversationState | null, externalContextPaths?: string[]): void;
  getSessionId(): string | null;
  resetSession(): void;

  // 回调注册
  setApprovalCallback(callback: ApprovalCallback | null): void;
  setAskUserQuestionCallback(callback: AskUserQuestionCallback | null): void;
  setExitPlanModeCallback(callback: ExitPlanModeCallback | null): void;
  // ...
}
```

### StreamChunk 统一输出格式

所有提供商必须归一化到 `StreamChunk` 类型 (`src/core/types/chat.ts:137-151`)：

```typescript
export type StreamChunk =
  | { type: 'user_message_start'; content: string; itemId?: string }
  | { type: 'assistant_message_start'; itemId?: string }
  | { type: 'text'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string; isError?: boolean }
  | { type: 'error'; content: string }
  | { type: 'done' }
  | { type: 'usage'; usage: UsageInfo; sessionId?: string | null }
  | { type: 'subagent_tool_use'; subagentId: string; ... }
  // ...
```

---

## 6. 提供商注册流程

### 6.1 Claude 注册

```typescript
// src/providers/claude/registration.ts
export const claudeProviderRegistration: ProviderRegistration = {
  displayName: 'Claude',
  blankTabOrder: 20,
  isEnabled: () => true,  // 默认启用
  capabilities: CLAUDE_PROVIDER_CAPABILITIES,
  environmentKeyPatterns: [/^ANTHROPIC_/i, /^CLAUDE_/i],
  chatUIConfig: claudeChatUIConfig,
  settingsReconciler: claudeSettingsReconciler,
  createRuntime: ({ plugin }) => new ClaudeChatRuntime(plugin, services),
  createTitleGenerationService: (plugin) => new ClaudeTitleGenerationService(plugin),
  createInstructionRefineService: (plugin) => new ClaudeInstructionRefineService(plugin),
  createInlineEditService: (plugin) => new ClaudeInlineEditService(plugin),
  historyService: new ClaudeConversationHistoryService(),
  taskResultInterpreter: new ClaudeTaskResultInterpreter(),
};
```

### 6.2 Codex 注册

```typescript
// src/providers/codex/registration.ts
export const codexProviderRegistration: ProviderRegistration = {
  displayName: 'Codex',
  blankTabOrder: 10,
  isEnabled: (settings) => getCodexProviderSettings(settings).enabled,  // 默认禁用，需手动启用
  capabilities: CODEX_PROVIDER_CAPABILITIES,
  environmentKeyPatterns: [/^OPENAI_/i, /^CODEX_/i],
  chatUIConfig: codexChatUIConfig,
  settingsReconciler: codexSettingsReconciler,
  createRuntime: ({ plugin }) => new CodexChatRuntime(plugin),
  // ...
  subagentLifecycleAdapter: codexSubagentLifecycleAdapter,
};
```

---

## 7. Conversation 多提供商状态

`Conversation` 类型通过 `providerId` 和 `providerState` 实现提供商隔离：

```typescript
// src/core/types/chat.ts
export interface Conversation {
  id: string;
  providerId: ProviderId;              // 标识所属提供商
  providerState?: Record<string, unknown>;  // 提供商私有状态袋
  sessionId: string | null;
  messages: ChatMessage[];
  // ...
}
```

**Claude Provider State** (`src/providers/claude/types/providerState.ts`)：
```typescript
interface ClaudeProviderState {
  providerSessionId?: string;
  previousProviderSessionIds?: string[];
  forkSource?: ForkSource;
}
```

**Codex Provider State** (`src/providers/codex/types.ts`)：
```typescript
interface CodexProviderState {
  threadId?: string;
  sessionFilePath?: string;
  transcriptRootPath?: string;
  forkSource?: ForkSource;
}
```

---

## 8. 存储架构

| 路径 | 提供商 | 内容 |
|------|--------|------|
| `~/.claude/projects/{vault}/*.jsonl` | Claude | SDK 原生 transcripts |
| `~/.codex/sessions/**/*.jsonl` | Codex | app-server 原生 transcripts |
| `.claudian/sessions/*.meta.json` | Neutral | Provider-neutral 会话元数据 |
| `.claude/settings.json` | Claude | CC 兼容项目设置 |
| `.claude/mcp.json` | Claude | MCP 服务器配置 |
| `.claude/commands/**/*.md` | Claude | Slash 命令 |
| `.codex/skills/*/SKILL.md` | Codex | Vault skills |

---

## 9. 功能支持总结

### ✅ 两者都支持
- Send / Stream / Cancel / Resume
- History Reload / Fork
- Plan Mode
- Image Attachments
- Inline Edit
- `#` Instruction Mode
- `$` Skills
- Subagents

### ✅ Claude 独有
- Rewind（回滚）
- MCP Tools
- Runtime-discovered Provider Commands
- Plugin System
- In-app MCP Management

### ✅ Codex 独有
- Turn Steer（实时输入注入）

### ⚠️ Codex 不支持/受限
- Rewind
- MCP Tools
- Provider Commands（使用静态 Skill Catalog 替代）
- In-app MCP Management

---

## 10. 架构优势

1. **提供商隔离**：核心层不依赖具体提供商实现，Feature 层只依赖 core contracts
2. **统一运行时接口**：`ChatRuntime` 提供一致的对话 API，屏蔽底层差异
3. **统一 Stream 输出**：`StreamChunk` 归一化确保 Feature 层处理逻辑一致
4. **可扩展性**：通过 `ProviderRegistry.register()` 可添加新提供商
5. **提供商原生优先**：优先使用官方 SDK/API 行为，而非重新实现

---

## 11. 关键源码路径

| 模块 | 路径 |
|------|------|
| ProviderRegistry | `src/core/providers/ProviderRegistry.ts` |
| ProviderWorkspaceRegistry | `src/core/providers/ProviderWorkspaceRegistry.ts` |
| ChatRuntime Interface | `src/core/runtime/ChatRuntime.ts` |
| ProviderRegistration Types | `src/core/providers/types.ts` |
| StreamChunk Types | `src/core/types/chat.ts` |
| Claude Capabilities | `src/providers/claude/capabilities.ts` |
| Claude ChatRuntime | `src/providers/claude/runtime/ClaudeChatRuntime.ts` |
| Claude Registration | `src/providers/claude/registration.ts` |
| Codex Capabilities | `src/providers/codex/capabilities.ts` |
| Codex ChatRuntime | `src/providers/codex/runtime/CodexChatRuntime.ts` |
| Codex Registration | `src/providers/codex/registration.ts` |

---

**结论**：Claudian 通过精心设计的提供商抽象架构，成功支持 Claude Code 和 Codex 作为 AI 引擎。两者共享统一的运行时契约，但保留各自特有的能力边界。Claude 是全功能默认提供商，Codex 是可选提供商，两者可以无缝切换使用。