# Session Persistence & Multi-Tab UI — 产品需求文档

> 版本: v1.0 | 日期: 2026-05-13 | 状态: 待确认

---

## 产品定位

为 obsidian-ai-terminal 插件补齐会话持久化能力，使 CLI 终端模式与 UI 聊天模式之间的切换不再丢失对话状态，并让 UI 模式具备与终端模式同等的多会话管理能力。

## 目标用户

- 在 Obsidian 中使用 AI CLI 工具（Claude Code、Codex 等）的开发者
- 需要同时进行多个独立 AI 对话的深度用户
- 在不同项目目录间切换但不想丢失对话进度的用户

---

## 核心功能清单

### P0 — 必须实现

| ID | 功能 | 描述 |
|----|------|------|
| F1 | CLI ↔ UI 切换保留会话 | 用户在终端模式和 UI 模式间切换时，底层 Session 不被销毁，切换回来后自动重新挂载 |
| F2 | CLI/UI 独立工作路径 | 终端模式记住自己的工作目录，UI 模式记住自己的工作目录，互不干扰，各自独立修改 |
| F3 | UI 会话持久化恢复 | 关闭 UI 视图再重新打开时，自动恢复到上次的会话（包括完整的消息历史） |
| F4 | UI 模式多标签页 | UI 模式支持多个并发的 AI 对话标签页，每个标签页有独立的工作目录和对话上下文 |

### P1 — 应该实现

| ID | 功能 | 描述 |
|----|------|------|
| F5 | UI 最近对话列表 | UI 模式下可查看最近对话历史列表，点击可恢复历史会话（类似 IDE 的 Recent Projects） |
| F6 | 标签页重命名 | 用户可双击标签页名重命名，默认名基于工作目录或对话首条提示词 |

### P2 — 可以实现

| ID | 功能 | 描述 |
|----|------|------|
| F7 | 跨模式会话同步 | 终端和 UI 模式下的对话记录在切换时可被对方查看（非必需，技术复杂度高） |

---

## 功能详细描述

### F1: CLI ↔ UI 切换保留会话

**当前问题**：切换到对方视图时，视图的 `onClose()` 被触发，底层 Session（PTY 进程或 SDK session）被 `kill()` 销毁。切回来后从空白状态开始。

**期望行为**：
- 从 TerminalView 切到 UIModeView 时，所有终端标签页的 PTY 进程继续在后台运行
- 从 UIModeView 切到 TerminalView 时，SDK 会话保持运行（persistSession 已开启），下次切回来时恢复消息渲染
- 视图切换只是**前端 DOM 的卸载/挂载**，不应终结后端进程

**实现方向**：
- 将 Session 生命周期从视图生命周期中解耦
- 引入 SessionRegistry（会话注册表）作为独立于视图的单例，持有所有活跃 Session
- 视图 `onClose()` 不再调用 `session.dispose()`，改为将 session 所有权转移给 Registry
- 视图重新打开时从 Registry 取回 Session 并重新挂载 DOM/事件

### F2: CLI/UI 独立工作路径

**当前问题**：`captureInitialCwd()` 在每次打开视图时基于当前活跃文件计算 cwd，终端和 UI 共用同一个 `initialCwd`。终端切到 UI 时会把终端当前 tab 的 cwd 传给 UI，覆盖了 UI 之前可能已修改的路径。

**期望行为**：
- 终端模式维护自己的 cwd（可以是多标签页的各自 cwd）
- UI 模式维护自己的 cwd（多标签页各自 cwd）
- 切换模式时不传递 cwd；两个模式的工作路径设置完全独立
- 每个模式的 cwd 持久化到 Obsidian 设置中，重启后保留

**实现方向**：
- 插件设置中新增 `terminalCwd` 和 `uiCwd` 两个独立字段
- 移除切换时的 cwd 传递逻辑（terminal-view.ts:503 和 main.ts 中的相关代码）
- 每个模式的目录选择器只修改自己模式对应的 cwd

### F3: UI 会话持久化恢复

**当前问题**：UI 模式关闭后，即使 SDK 开启了 `persistSession`，重新打开 UIModeView 时也是 `start()` 创建新会话，从未调用 `resume()`。

**期望行为**：
- 关闭并重新打开 UIModeView 时，自动调用 `resume(sessionId)` 恢复上次会话
- 恢复后聊天消息历史完整显示在界面上（依赖 SDK 的 `includePartialMessages`）
- 如果 SDK session 已被清理或过期，fallback 为新建会话

**实现方向**：
- UIModeView 关闭时，不调用 `client.dispose()`，改为 `client.detach()`（只解除 DOM 绑定）
- 保存当前 sessionId 到 Registry
- 重新打开时从 Registry 获取 sessionId，调用 `resume()`
- 如果 resume 失败，创建新会话

### F4: UI 模式多标签页

**当前问题**：UIModeView 只有一个 messagesContainer 和一个 ClaudeSDKProvider，无标签页概念。

**期望行为**：
- UI 模式顶部出现标签栏，行为与终端模式类似
- 每个标签页拥有独立的 ClaudeSDKProvider 实例、独立的消息列表、独立的 cwd
- 用户可点击 `+` 创建新对话标签页
- 用户可点击 `×` 关闭标签页（关闭前确认）
- 切换标签页时消息区域无闪烁（保留已渲染的 DOM）

**实现方向**：
- UIModeView 内部引入 `UITab[]` 数组，结构类似 TerminalTab
- 每个 UITab 持有独立的 ClaudeSDKProvider、消息 DOM 容器、cwd
- 只有一个 active tab 的 DOM 可见（display 切换）
- 标签栏渲染逻辑参考 terminal-view.ts

---

## 非功能需求

- **兼容性**：不影响现有终端模式的多标签页行为
- **性能**：后台运行的 Session 不应消耗过多资源（PTY 进程空闲时 CPU 接近 0）
- **持久化**：会话元数据（sessionId、cwd、时间戳）写入 Obsidian data.json，不丢失
- **内存**：未使用的旧 Session 应可被手动清理（避免 PTY 进程泄漏）

## 技术约束

- node-pty 进程不能序列化，只能保持在内存中
- Claude Agent SDK session 的持久化机制依赖 SDK 自身（persistSession + resume）
- Obsidian 插件运行时在 Electron renderer 进程，node-pty 运行在独立子进程（pty-bridge.js）
- 现有 `leaf.setViewState()` 机制会触发旧视图的 `onClose()`，是 session 丢失的直接原因

---

## 附录：原始需求

1. 为 CLI 到 UI 的切换，保留对话记录不要切换就刷新
2. CLI 和 UI 都可以单独设置工作路径，互不干扰
3. UI 保留最近对话
4. UI 也支持多页面（多标签页）
