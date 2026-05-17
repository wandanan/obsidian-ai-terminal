# Obsidian AI Terminal — 版本升级路线图

> 基于"务实路线"的产品设计文档
>
> 核心定位：**Terminal Mode 支持任意 AI 工具，UI Mode 是 Claude Code 的专属聊天界面**

---

## 1. 架构决策

### 1.1 为什么 UI Mode 不做"通用解析"

| 尝试过的方案 | 结论 |
|---|---|
| PTY + 启发式 StreamParser | 不可靠，每个工具的终端输出格式不同且会随版本变化，无法保证解析正确性 |
| Claudian 式多 Provider 抽象 | 每支持一个新工具就要手写一个 Provider，本质是独立开发 AI 客户端，维护成本高 |
| 直接调 AI API（HTTP） | 等于从零写 AI 客户端，丧失 CLI 工具的全部能力（文件操作、MCP、Agent 等） |

### 1.2 Claude Code 通信方案选择

两种可选方案：

| 方案 | 当前状态 | 适用阶段 |
|---|---|---|
| **`claude -p stream-json`**（spawn CLI） | 已实现 | v1.0：快速验证 |
| **`@anthropic-ai/claude-agent-sdk`**（npm 包） | 未引入 | v1.1+：体验优化 |

**决策：先用 CLI 方案跑通，再迁移到 SDK。**

理由：
- CLI 方案实现简单、无额外依赖、Electron 兼容性好
- `--resume` 多轮对话存在冷启动延迟（每轮重启进程），这是 SDK 方案的核心优势
- 但在 v1.0 阶段，"能用"优先于"流畅"，先验证 UI Mode 的用户价值
- SDK 是纯 JS 包，无 native 模块，Claudian 已在 Obsidian 中验证可行
- 迁移路径清晰：SDK 替换 ClaudeStreamClient，上层 UI 代码不变

**迁移触发条件**：v1.0 验证完基础功能后，多轮对话的 `--resume` 延迟成为用户投诉时。

### 1.3 务实路线

```
┌─────────────────────────────────────────────────────────────┐
│                      用户入口                                │
│                  Ribbon Icon / 命令面板                       │
└──────────┬──────────────────────────┬────────────────────────┘
           │                          │
    设置默认模式                  手动选择
           │                          │
     ┌─────▼──────┐          ┌───────▼────────┐
     │ Terminal   │          │  UI Mode       │
     │ Mode       │          │  (Claude Only) │
     ├────────────┤          ├────────────────┤
     │ xterm.js   │          │ Chat Bubbles   │
     │ node-pty   │          │ Stream-JSON    │
     │            │          │ Protocol       │
     │ 支持任意   │          │                │
     │ AI CLI 工具│          │ 仅 Claude Code │
     └────────────┘          └────────────────┘
```

**核心原则**：

- **Terminal Mode** 是一等公民，支持 `claude`、`codex`、`opencode`、`aider` 等任意 CLI 工具
- **UI Mode** 是 Claude Code 的专属增值体验，面向不需要终端操作的小白用户
- 两者共享同一个窗口位置，可一键切换
- 不追求"一个 UI 支持所有工具"，而是"一个工具做到极致体验"

---

## 2. 当前状态（v0.x）

### 已实现

- Terminal Mode：多标签 xterm.js 终端，workspace picker，拖放，复制粘贴
- UI Mode：ClaudeStreamClient 结构化通信（`claude -p --output-format stream-json --input-format stream-json`）
- 聊天气泡 UI：用户消息、AI 回复流式渲染、思考块、工具调用指示
- 双模式切换：leaf.setViewState() 一键切换
- 流式文本动画：AI 创建文件的 CodeMirror 6 动画效果
- 插件设置：默认模式选择、工具名称配置

### 已知问题

- UI Mode 未验证在 Windows 上的完整运行状态（`shell: true` 修复已部署但未确认）
- 多轮对话的 resume 逻辑需要测试
- 快捷命令按钮（/compact, /clear, /model）在 UI Mode 下无法使用（stdin 模式下不支持交互式命令）
- StreamParser.ts 和 styles.css 残留文件未清理

---

## 3. 版本规划

### v1.0 — 稳定 Claude Code UI Mode

**目标**：UI Mode 可日常使用，体验流畅，不崩溃。

**范围**：

| 项目 | 内容 | 优先级 |
|---|---|---|
| 修复 Windows 启动 | 验证 `shell: true` + `claude -p stream-json` 在 Windows 上完整工作 | P0 |
| 多轮对话 | `--resume <session_id>` 续接会话，保持上下文 | P0 |
| 流式渲染 | text_delta / thinking_delta / tool_use 增量渲染到气泡 | P0 |
| 会话生命周期 | start → chat → result → resume 循环，异常恢复 | P0 |
| 错误处理 | claude 不存在、网络错误、进程崩溃的友好提示 | P1 |
| 发送状态管理 | 处理中禁用输入、显示等待指示、完成恢复 | P1 |

**不做**：

- 不做 Markdown 完整渲染（用简化版够用）
- 不做消息持久化
- 不做文件拖拽上传
- 不做其他 AI 工具支持

**验收标准**：

1. 打开 UI Mode → 看到"Claude 已就绪" → 输入问题 → 看到流式回复 → 再输入 → 多轮对话正常
2. 切换到 CLI Mode → 切换回 UI Mode → 会话不丢失
3. Claude Code 进程异常退出 → UI 显示错误信息，可重新开始

---

### v1.1 — 通信层升级 + 体验打磨

**目标**：消除多轮对话延迟，从"能用"到"好用"。

**核心变更：迁移到 `@anthropic-ai/claude-agent-sdk`**

```typescript
// v1.0: CLI spawn 方案
class ClaudeStreamClient {
  // 每轮 --resume 重启进程
  start(): void { spawn("claude", ["-p", "--output-format", "stream-json", ...]) }
  resume(sessionId: string): void { spawn("claude", ["-p", "--resume", sessionId, ...]) }
}

// v1.1: SDK 方案
class ClaudeSDKProvider {
  // Persistent Query — 进程保持活跃，多轮无冷启动
  private query: PersistentQuery;

  start(): void { /* SDK 初始化 */ }
  sendMessage(content: string): void { /* 直接发送到活跃连接 */ }
}
```

迁移范围：仅替换 `ClaudeStreamClient.ts` → `ClaudeSDKProvider.ts`，上层 UIModeView 消费的事件类型不变。

**范围**：

| 项目 | 内容 | 优先级 |
|---|---|---|
| SDK 集成 | 引入 `@anthropic-ai/claude-agent-sdk`，实现 Persistent Query | P0 |
| 消除 resume 延迟 | 多轮对话即时响应，无需重启进程 | P0 |
| Markdown 增强 | 列表、链接、表格渲染；代码块语法高亮 | P0 |
| 代码块操作 | 复制按钮、插入到当前笔记 | P1 |
| 思考块 UX | 可折叠思考过程，默认收起，点击展开 | P1 |
| 工具调用可视化 | 文件读写显示文件路径，终端命令显示命令内容 | P1 |
| 会话历史 | 当前会话的消息可滚动回看（内存中） | P1 |
| 输入体验 | 自动 focus、Shift+Enter 换行、输入框自适应高度 | P2 |

**思考块交互设计**：

```
┌─ 💭 思考过程（点击展开）───────────────────────┐
│                                                 │
│  用户想了解这个函数的时间复杂度...               │
│  需要分析递归调用的分支数量...                   │
│  ...                                            │
│                                                 │
└─────────────────────────────────────────────────┘
```

**工具调用卡片设计**：

```
┌─ 📝 Edit src/main.ts ──────────────────────────┐
│  替换第 42-58 行                                │
│  ┌─────────────────────────────────────────┐   │
│  │ + const result = await process(data);   │   │
│  │ - const result = process(data);         │   │
│  └─────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
```

---

### v1.2 — 集成与便利

**目标**：UI Mode 与 Obsidian 工作流深度整合。

**范围**：

| 项目 | 内容 | 优先级 |
|---|---|---|
| 上下文感知 | 自动将当前打开的文件作为上下文发送 | P0 |
| 笔记集成 | AI 回复可一键保存为笔记或追加到当前笔记 | P0 |
| 会话持久化 | 对话历史保存到 `.obsidian/ai-terminal/sessions/` | P1 |
| 多会话 | 支持新建/切换多个 AI 对话标签 | P1 |
| 设置增强 | 模型选择、系统提示词、权限模式配置 | P2 |

**上下文感知设计**：

```
┌──────────────────────────────────────────────────┐
│ 🤖 Claude                          [CLI] [⚙]    │
├──────────────────────────────────────────────────┤
│                                                   │
│ 📎 当前文件: notes/project-plan.md               │  ← 自动检测
│                                                   │
│ ┌──────────────────────────────────────────────┐ │
│ │ 你                                            │ │
│ │ 帮我优化第三节的计划                            │ │
│ └──────────────────────────────────────────────┘ │
│                                                   │
│ ┌──────────────────────────────────────────────┐ │
│ │ Claude                                       │ │
│ │ 我看了你的 project-plan.md，第三节关于...      │ │
│ └──────────────────────────────────────────────┘ │
│                                                   │
├──────────────────────────────────────────────────┤
│ 📎 附加文件...  [保存到笔记]             [发送]   │
└──────────────────────────────────────────────────┘
```

---

### v2.0 — Provider 扩展（条件触发）

**触发条件**：当有第二个 AI CLI 工具提供了可靠的结构化输出协议时。

**为什么不是现在**：

- 目前只有 Claude Code 有成熟的 `stream-json` 协议
- Codex 有 JSON-RPC 但需要 `codex app-server`（非标准 CLI 用法）
- 其他工具（aider, opencode）没有结构化输出
- 过早抽象只会增加代码复杂度，不解决实际问题

**当条件满足时要做**：

```
src/ui-mode/
├── providers/
│   ├── ProviderInterface.ts        # 统一接口
│   ├── StreamChunk.ts              # 归一化事件类型
│   ├── claude/
│   │   ├── ClaudeProvider.ts       # 从 ClaudeStreamClient 重构
│   │   └── ClaudeCapabilities.ts
│   └── codex/
│       ├── CodexProvider.ts        # 新增
│       └── CodexCapabilities.ts
├── UIModeView.ts                   # 消费 StreamChunk，不关心具体 Provider
└── ProviderRegistry.ts             # 简单注册表
```

**Provider 接口设计（预留参考）**：

```typescript
interface AIProvider {
  readonly id: string;
  readonly displayName: string;
  readonly capabilities: ProviderCapabilities;

  start(cwd: string): void;
  sendMessage(content: string): void;
  endInput(): void;
  resume(sessionId: string): void;
  kill(): void;

  // 统一的事件回调，归一化为 StreamChunk
  setCallbacks(callbacks: ProviderCallbacks): void;
}

interface ProviderCallbacks {
  onChunk: (chunk: StreamChunk) => void;
  onError: (error: string) => void;
  onExit: (code: number | null) => void;
}

type StreamChunk =
  | { type: 'connected'; model: string; sessionId: string }
  | { type: 'text'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_use'; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; name: string; content: string }
  | { type: 'done'; costUsd: number; durationMs: number }
  | { type: 'error'; content: string };
```

**关键约束**：v2.0 的 Provider 抽象只在实际有第二个 Provider 需要支持时才启动。不预先实现。

---

## 4. Terminal Mode 增强路线

Terminal Mode 是"支持任意工具"的答案，本身也需要持续改进：

| 版本 | 增强 | 说明 |
|---|---|---|
| v1.0 | 分屏支持 | Terminal 和笔记编辑器可并排显示 |
| v1.1 | 终端主题适配 | xterm 主题跟随 Obsidian 主题变化 |
| v1.2 | Workspace 快捷切换 | 侧栏下拉快速切换 cwd |
| v2.0 | 终端录制 | 可选记录终端会话为笔记中的代码块 |

---

## 5. 用户引导设计

### 5.1 首次使用

当用户首次安装插件时：

1. 默认打开 **Terminal Mode**（降低认知负担）
2. 终端显示欢迎信息：

```
════════════════════════════════════════
  Obsidian AI Terminal 已就绪
  
  输入 AI 工具命令开始使用：
    claude          Claude Code
    codex           OpenAI Codex
    aider           Aider
  
  切换到聊天模式：点击右上角 [UI] 按钮
════════════════════════════════════════
```

### 5.2 UI Mode 入口

- Terminal Mode 右上角的 `[UI]` 按钮
- 命令面板 "Open AI Chat (UI Mode)"
- Ribbon 图标（可在设置中配置默认打开哪个）

### 5.3 模式切换提示

首次从 UI 切换到 Terminal 时，显示 Notice 提示：
> "已切换到终端模式。这里可以使用任意 AI 工具。"

---

## 6. 不做的事

明确排除，避免范围蔓延：

| 不做 | 原因 |
|---|---|
| 自己调 AI HTTP API | 那是 Claudian 的路线，我们是 CLI wrapper |
| 启发式解析终端输出 | 已证明不可靠，废弃 |
| 支持所有 AI 工具的 UI Mode | 没有结构化协议就无法可靠解析 |
| AI 对话作为笔记内嵌块 | 超出插件范围 |
| Agent/MCP 管理 UI | 复杂度过高，留给 CLI 工具自身管理 |
| 多语言 UI | 先做好功能，国际化后考虑 |

---

## 7. 文件清理计划

当前代码库中需要清理的遗留文件：

| 文件 | 状态 | 处理 |
|---|---|---|
| `src/ui-mode/StreamParser.ts` | 已废弃（启发式解析） | v1.0 时删除 |
| `src/ui-mode/styles.css` | 已废弃（样式内联在 UIModeView） | v1.0 时删除 |
| `docs/ui-mode-architecture.md` | 过时（描述旧的 StreamParser 方案） | 保留作为历史参考，标注 deprecated |
| `src/ui-mode/UIModeView.ts` | 当前使用 | v1.0 稳定后不需要大改 |
| `src/ui-mode/ClaudeStreamClient.ts` | 当前使用 | v1.0 稳定后不需要大改 |

---

## 8. 里程碑总结

```
v0.x ──── v1.0 ──────── v1.1 ────────────── v1.2 ──────── v2.0
 │          │              │                   │              │
 │      稳定基础     SDK迁移+打磨        Obsidian 集成    Provider
 │      CLI方案      消除延迟            上下文感知       扩展
 │      Windows修复  Markdown增强         笔记集成      (条件触发)
 │      多轮对话     代码块/思考块UX      会话持久化
 │
 └─ 当前位置
```
