# UI Mode 能力差距与升级规划（SDK 方案）

> 本文档基于 `@anthropic-ai/claude-agent-sdk` 重构后的实现方案，梳理 UI Mode 相比终端原生 Claude Code TUI 尚未实现的复杂交互。
>
> 对应版本路线图：`docs/version-roadmap.md`
> 技术决策：v1.0 起全面采用 Agent SDK 替代 CLI 编程模式（`claude -p --output-format stream-json`）。

---

## 架构变更：从 CLI 到 SDK

### 为什么全面迁移到 SDK

| 维度 | 旧方案：CLI 编程模式 | 新方案：Agent SDK |
|:---|:---|:---|
| **接入方式** | `spawn("claude", ["-p", "--output-format", "stream-json", ...])` | `import { query } from "@anthropic-ai/claude-agent-sdk"` |
| **通信协议** | NDJSON 文本流（手动解析） | 原生 JS 异步迭代器（类型安全） |
| **进程模型** | 每轮 query 启动新进程，`--resume` 重启 | **Persistent Query**，进程保持活跃 |
| **权限控制** | 进程级静态标志，`--dangerously-skip-permissions` | `permissionMode` + **Hooks**，运行时动态干预 |
| **部署依赖** | 需用户单独安装 `claude` CLI | **捆绑 native binary**，纯 JS，开箱即用 |
| **Obsidian 兼容性** | Windows `shell: true` 有兼容性风险 | Claudian 已验证可行，无 spawn 问题 |

官方定位：_"Same capabilities, different interface"_ — SDK 与 Claude Code CLI 功能完全对等，且增加了 CLI 不具备的程序化控制能力。

### SDK 立即解决的原生痛点

迁移到 SDK 后，以下 CLI 方案无法优雅解决的问题已**全部实现**（✅）：

#### ✅ 1. 权限审批：从两轮执行到原生 Hook（已实现）

**旧方案（CLI）**：
```typescript
// 第一轮：不带 skip，危险工具被自动拒绝
spawn("claude", ["-p", "--output-format", "stream-json", "创建文件"]);
// 用户点击"允许"后
// 第二轮：带 skip 重新执行（浪费第一次的 token 和延迟）
spawn("claude", ["-p", "--dangerously-skip-permissions", "--resume", sessionId, "用户已允许"]);
```

**新方案（SDK）**：
```typescript
for await (const msg of query({
  prompt: "创建文件",
  options: {
    permissionMode: "acceptEdits",
    hooks: {
      PreToolUse: [{ matcher: "Write|Edit", hooks: [showApprovalUI] }]
    }
  }
})) {
  // Hook 在工具执行前拦截，弹出审批 UI
  // 用户允许后放行，拒绝则返回错误给模型
  // 单进程持续运行，零额外成本
}
```

#### ✅ 2. 多轮对话：消除冷启动（已实现）

**旧方案（CLI）**：每轮 `--resume` 重启进程，有明显的启动 + 配置加载 + 会话恢复延迟。

**新方案（SDK）**：Persistent Query，第一轮建立连接后，后续消息即时响应。`resume` option 在同一连接内恢复上下文，无需重启。

#### ✅ 3. 实时事件流：从 NDJSON 到原生迭代器（已实现）

**旧方案（CLI）**：`stdout.on("data")` 接收文本块，手动维护行缓冲区，`JSON.parse()` 解析，容错性差。

**新方案（SDK）**：`for await (const message of query(...))` 直接消费结构化消息对象，类型安全，无需手动解析。

---

## 差距清单（按影响优先级排序）

> 以下差距在 SDK 方案下**仍然存在**，因为它们属于**渲染层和 Obsidian 集成层**，与接入方式无关。

### P0 — 核心工作流阻塞

#### 1. 文件编辑 Diff 可视化

**终端表现**：
```
I'll edit src/main.ts:

- const x = 1;
+ const x = 2;

Apply changes? (Y/n)
```

**UI Mode 现状**：
- 仅显示 `Edit: main.ts` 工具行
- **看不到具体修改内容**（增删改哪些行、修改前后的对比）
- 用户必须盲目点击"允许"，或切换到终端查看

**技术方向**：
- 解析 `tool_result` 中的完整文件内容（SDK 返回的 `PostToolUse` hook 数据）
- 与本地文件做 diff，生成 side-by-side 或 inline diff 视图
- 复用 `src/streaming/` 中的 diff 算法（LCS / prefix-suffix）
- 在审批卡片中嵌入 diff 预览，用户查看后再决定

**对应版本**：v1.1

---

#### 2. Read 工具的文件内容展示

**终端表现**：Read 后文件内容直接内嵌在对话流中，带行号、语法高亮。

**UI Mode 现状**：
- 仅显示 `Read: main.ts (120 lines)`
- **不展示文件实际内容**
- 用户无法确认 Claude 读了什么

**技术方向**：
- 在 `PostToolUse` Hook 中检测 `Read` 工具的返回结果
- 在工具行下方展开文件内容卡片（可折叠）
- 使用 Obsidian 的 `MarkdownRenderer.renderMarkdown()` 或自研语法高亮

**对应版本**：v1.1

---

#### 3. Bash 命令的实时输出流

**终端表现**：`npm install` 时实时滚动 stdout。

**UI Mode 现状**：
- 仅显示 `执行: npm install` -> 最终 对勾 或 叉
- **中间过程完全黑盒**

**技术方向**：
- SDK 的 `Monitor` 工具支持"逐行输出作为事件"
- 普通 Bash 工具是否实时流式返回，需 SDK 实际验证
- **保底方案**：在工具行显示"执行中..."动画 + 已运行时长计数器
- **进阶方案**：若 SDK Bash 消息支持进度事件，则接入实时流

**对应版本**：v1.1（保底动画）/ v1.2（若 SDK 支持实时流则完善）

---

### P1 — 体验显著降级

#### 4. Markdown 渲染局限

**当前实现**（`src/ui-mode/ui-markdown.ts`）：
- 对勾 代码块、行内代码、标题、粗体/斜体、链接、列表、表格
- 叉 代码块无语法高亮（仅纯文本）
- 叉 无 Mermaid 图表、数学公式（LaTeX）
- 叉 无代码块行号、diff 高亮

**技术方向**：
- 引入 `Prism.js` 轻量版做语法高亮
- 或利用 Obsidian 内置的 `MarkdownRenderer.renderMarkdown()`（需处理异步回调）

**对应版本**：v1.1

---

#### 5. 审批流程精细度不足

**终端表现**：
- 多文件编辑时**逐文件确认**
- 可查看完整 diff 后再决定
- 可修改命令参数后执行

**UI Mode 现状**：
- 仅支持 **允许 / 拒绝 / 补充** 三选一
- 多文件编辑只能"全批通过"或"全部拒绝"
- 补充指令是文本提示，不能修改具体参数

**技术方向**：
- SDK `PreToolUse` Hook 返回 `{ approved: false }` 可拒绝单条工具
- 审批卡片增加"查看 Diff"按钮，展开 diff 预览
- 多个审批卡片按文件分组，支持单文件独立操作
- 补充指令时提供参数编辑表单（如 Bash 命令可编辑命令文本）

**对应版本**：v1.1（单文件独立审批）/ v1.2（参数编辑 + diff 预览）

---

#### 6. 与 Obsidian 笔记的上下文集成

**缺失功能**：
- 叉 无法 `@提及` 当前打开的笔记
- 叉 无法拖拽笔记到聊天窗口作为上下文
- 叉 编辑/创建文件后**不能点击文件名在 Obsidian 中打开**
- 叉 不知道当前 vault 哪些文件已被修改

**技术方向**：
- 监听 Obsidian `active-leaf-change` 事件，获取当前文件路径
- 在输入区上方显示"当前上下文文件"条，可点击移除
- 工具结果中的文件路径渲染为 `obsidian://` 链接或可点击按钮
- 调用 `app.vault.getAbstractFileByPath()` 打开文件

**对应版本**：v1.2

---

#### 7. 工具错误详情不可展开

**终端表现**：错误时展示完整堆栈、退出码、stderr 内容。

**UI Mode 现状**：
- 仅显示红色 叉 图标
- **错误详情被隐藏**

**技术方向**：
- SDK `PostToolUse` Hook 返回的工具结果中包含 `is_error` 和详细内容
- 在工具行下方展开错误详情卡片（stderr / 堆栈 / 退出码）
- 可折叠，默认收起

**对应版本**：v1.1

---

### P2 — 增强体验

#### 8. 会话管理与可观测性

**缺失功能**：
- 叉 聊天记录不持久化（刷新页面后历史丢失）
- 叉 不显示 token 消耗、上下文窗口占用
- 叉 不能查看多轮 agentic 循环的完整拓扑

**技术方向**：
- 内存中保存消息历史（切换视图时不丢失）
- 持久化到 `.obsidian/ai-terminal/sessions/`（JSON 格式）
- 在头部显示轻量级统计（轮次、token、费用）

**对应版本**：v1.2

---

#### 9. 多模态与富媒体

**SDK 支持**：`query()` 的 `prompt` 支持图片输入（base64）。

**UI Mode 现状**：
- 叉 不能粘贴/上传图片
- 叉 不能显示 Claude 返回的图表

**技术方向**：
- 输入区支持粘贴图片（`navigator.clipboard.read()`）
- 图片转为 base64 嵌入 prompt
- 消息气泡中渲染图片标签

**对应版本**：v1.2+

---

#### 10. 交互式工具结果

**终端表现**：Glob/Grep 结果可交互浏览（点击进入文件）。

**UI Mode 现状**：
- 仅显示文字摘要
- 无点击跳转、无结果列表

**技术方向**：
- 在工具行下方展开结果列表
- 文件路径可点击（跳转到 Obsidian 编辑器）
- 匹配行高亮显示

**对应版本**：v1.2

---

## SDK 核心模块重构规划

### 通信层：`ClaudeSDKProvider.ts` ✅ 已实现

替换原有的 `ClaudeStreamClient.ts`，实际实现通过 `canUseTool` + `streamInput` + `resume` 对接：

```typescript
import { query, type Query, type Options } from "@anthropic-ai/claude-agent-sdk";

export class ClaudeSDKProvider {
  private queryHandle: Query | null = null;

  start(initialPrompt?: string): void {
    this.queryHandle = query({
      prompt: initialPrompt || "",
      options: {
        cwd: this._cwd,
        canUseTool: this.handleCanUseTool.bind(this),
        includePartialMessages: true,
        persistSession: true,
      },
    });
    this.runLoop();
  }

  sendMessage(content: string): void {
    if (!this.queryHandle || !this.isRunning) {
      this.start(content);
      return;
    }
    this.queryHandle.streamInput(async function* () {
      yield { type: "user", message: { role: "user", content }, parent_tool_use_id: null };
    }());
  }

  resume(sessionId: string): void {
    this.queryHandle = query({
      prompt: "",
      options: {
        cwd: this._cwd,
        resume: sessionId,
        canUseTool: this.handleCanUseTool.bind(this),
        includePartialMessages: true,
        persistSession: true,
      },
    });
    this.runLoop();
  }

  private async handleCanUseTool(toolName, input, options): Promise<PermissionResult> {
    // 弹出 Obsidian UI 审批，返回 Promise 等待用户决策
    return new Promise((resolve) => {
      this.pendingApproval = { resolve, toolInfo: { toolUseId: options.toolUseID, toolName, toolInput: input } };
      this.callbacks.onPermissionDenied?.([this.pendingApproval.toolInfo]);
    });
  }

  kill(): void {
    this.queryHandle?.close();
    this.queryHandle = null;
  }
}
```

### 事件映射：SDK 消息类型 -> UI 组件

| SDK 消息类型 | UI 行为 |
|:---|:---|
| `system` (subtype: `init`) | 显示"已就绪"，提取 session_id |
| `stream_event` + `message_start` | 开始新一轮 AI 回复，显示等待动画 |
| `stream_event` + `content_block_delta` (text_delta) | 追加到内容组件 |
| `stream_event` + `content_block_delta` (thinking_delta) | 追加到思考组件 |
| `stream_event` + `content_block_delta` (input_json_delta) | 更新工具调用参数 |
| `assistant` | 工具调用快照，更新工具行状态 |
| `user` (tool_result) | 工具执行完成，更新状态图标 |
| `result` | 一轮结束，显示费用/时长，恢复输入 |
| `canUseTool` 回调 | 暂停执行，弹出审批卡片，等待用户决策 |
| `tool_result` 消息 | 展示工具结果（Read 内容 / 错误详情 / 文件摘要） |

---

## 版本映射汇总

| 差距项 | 优先级 | 对应版本 | 关键文件 | 状态 |
|:---|:---|:---|:---|:---|
| 权限审批原生 Hook | P0 | v1.0 ✅ | `ClaudeSDKProvider.ts` | **已完成** |
| Persistent Query | P0 | v1.0 ✅ | `ClaudeSDKProvider.ts` | **已完成** |
| Diff 可视化 | P0 | v1.1 | 新增 `ui-diff.ts` | 🔜 待办 |
| Read 文件内容展示 | P0 | v1.1 | `ClaudeSDKProvider.ts` + `ui-components.ts` | 🔜 待办 |
| Bash 实时输出 | P0 | v1.1（保底）| `ui-components.ts` | 🔜 待办 |
| 代码语法高亮 | P1 | v1.1 | `ui-markdown.ts` | 🔜 待办 |
| 审批精细度 | P1 | v1.1 / v1.2 | `ui-components.ts` | 🔜 待办 |
| 工具错误详情 | P1 | v1.1 | `ui-components.ts` | 🔜 待办 |
| Obsidian 上下文 | P1 | v1.2 | `UIModeView.ts` + `main.ts` | 🔜 待办 |
| 会话持久化 | P2 | v1.2 | 新增 `session-store.ts` | 🔜 待办 |
| 图片/多模态 | P2 | v1.2+ | `UIModeView.ts` | 🔜 待办 |
| 交互式搜索结果 | P2 | v1.2 | `ui-components.ts` | 🔜 待办 |

---

## 关键约束与提醒

1. **SDK 不是万能药**：迁移到 SDK 消除了 CLI 方案的架构性痛点（审批、冷启动、解析可靠性），但 **Diff 可视化、Read 内容展示、语法高亮、Obsidian 集成** 等渲染层问题仍需自行实现。

2. **优先利用 Obsidian 原生能力**：语法高亮优先尝试 `MarkdownRenderer.renderMarkdown()`，文件打开使用 `app.workspace.openLinkText()`，避免引入重型第三方库。

3. **保持与 Terminal Mode 的互补关系**：即使 SDK 方案成熟，Terminal Mode 仍是有价值的——它支持任意 AI CLI 工具（codex, aider, opencode），而 UI Mode 仅支持 Claude Code。

4. **SDK 版本锁定**：引入 `@anthropic-ai/claude-agent-sdk` 后，需关注其更新节奏。SDK 捆绑的 Claude Code binary 可能与用户单独安装的 CLI 版本不同，需在文档中说明。

5. **Hook 的异步边界**：当前实现使用 SDK 的 `canUseTool` 回调（而非 `PreToolUse` Hook）进行审批，已验证可正确阻塞执行并等待用户决策。

---

## 下一步代办（Next Steps）

> 按优先级排序，近期聚焦 **v1.1 渲染层补齐**。

### 🔴 P0 — 近期必做（v1.1）
- [ ] **Diff 可视化**：在审批卡片中嵌入文件改动的 side-by-side / inline diff 预览（复用 `src/streaming/` 的 diff 算法）。
- [ ] **Read 文件内容展示**：Read 工具完成后，在工具行下方展开可折叠的文件内容卡片（带语法高亮）。
- [ ] **Bash 实时输出流**：至少实现保底方案——工具行显示"执行中..."动画 + 已运行时长；若 SDK Bash 消息支持进度事件则接入实时流。

### 🟡 P1 — 体验优化（v1.1 ~ v1.2）
- [ ] **代码语法高亮**：引入 `Prism.js` 轻量版或利用 `MarkdownRenderer.renderMarkdown()` 为代码块添加高亮。
- [ ] **工具错误详情展开**：错误时在工具行下方展示 stderr / 退出码 / 堆栈的可折叠卡片。
- [ ] **审批精细度**：支持逐文件独立审批、在审批卡片中查看 diff、补充指令时提供参数编辑表单。
- [ ] **Obsidian 上下文集成**：监听 `active-leaf-change`，在输入区显示"当前上下文文件"；工具结果中的文件路径渲染为可点击链接。

### 🟢 P2 — 增强功能（v1.2+）
- [ ] **会话持久化**：将聊天记录保存到 `.obsidian/ai-terminal/sessions/`，支持多会话管理。
- [ ] **图片/多模态**：输入区支持粘贴图片，转为 base64 嵌入 prompt。
- [ ] **交互式搜索结果**：Glob/Grep 结果展开为可点击列表，支持跳转到编辑器并高亮匹配行。
