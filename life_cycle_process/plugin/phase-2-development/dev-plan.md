# 开发计划: Session Persistence & Multi-Tab UI

> 对应 PRD: phase-0-prd/session-persistence-spec.md
> 设计文档: phase-1-design/docs/

---

## 架构概览

```
SessionRegistry (单例, 全局状态)
├── terminalSessions: Map<string, TerminalSessionEntry>   ← PTY sessions
├── uiSessions: Map<string, UISessionEntry>               ← SDK sessions
├── createTerminal() / createUI()
├── detach(id)         ← View 关闭时调用, 保留 Session
├── getEntry(id)       ← View 打开时调用, 取回 Session
├── dispose(id)        ← Tab 关闭时调用, 真正销毁
└── disposeAll()       ← 插件卸载时调用

View 的生命周期与 Session 生命周期解耦:
  onOpen()   → registry.getEntry(id) ?? registry.create()
  onClose()  → registry.detach(id)    (不再 dispose)
  Tab Close  → registry.dispose(id)   (用户主动关闭)
```

## 任务依赖图

```
A01 ──────────────────────────────────────┐
(SessionRegistry)                          │
                                           ▼
A02                                ┌──────────────┐
(ClaudeSDKProvider.detach) ───────→│   A04        │──────┐
                                  │  TerminalView │      │
A03                                │  Registry 集成 │      │
(Settings 扩展) ──────────────────→│              │      │
                                  └──────────────┘      │
                                       │                ▼
                                       │         ┌──────────────┐
                                       ├────────→│   A05        │
                                       │         │  独立 cwd 连线 │
                                       │         │  (main.ts)    │
                                       │         └──────┬───────┘
                                       │                │
                                       ▼                ▼
                                  ┌──────────────────────────┐
                                  │   A06                    │
                                  │  UIModeView 多 Tab 重构   │
                                  │  (依赖 A01, A02, A05)     │
                                  └───────────┬──────────────┘
                                              │
                                              ▼
                                  ┌──────────────────────────┐
                                  │   A07                    │
                                  │  最近对话 + Tab 重命名    │
                                  │  (依赖 A03, A06)          │
                                  └──────────────────────────┘
```

## 任务分解

---

### A01 — SessionRegistry 核心 (无依赖) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **新建** `src/core/session-registry.ts` |
| 估算 | ~250 行 |
| PRD 对应 | F1 (切换保留会话), F3 (会话持久化恢复) |

**接口定义:**

```typescript
interface TerminalSessionEntry {
  id: string; type: "terminal"; cwd: string;
  session: TerminalSession;
  createdAt: number; lastActivityAt: number;
}

interface UISessionEntry {
  id: string; type: "ui"; cwd: string;
  client: ClaudeSDKProvider;
  sessionId: string | null;
  createdAt: number; lastActivityAt: number;
}

type SessionEntry = TerminalSessionEntry | UISessionEntry;
```

**SessionRegistry API:**

- `static getInstance(): SessionRegistry` — 单例工厂
- `createTerminal(id, cwd, pluginDir, cols, rows): TerminalSessionEntry`
- `createUI(id, cwd, pluginDir, callbacks): UISessionEntry`
- `detach(id): void` — 释放不销毁
- `getEntry(id): SessionEntry | undefined`
- `dispose(id): void` — 真正销毁
- `disposeAll(): void` — 插件卸载
- `list(type?): SessionMeta[]` — 遍历
- `getLastActiveEntryId(type): string | null` — 默认恢复
- `exportMetaList(): SessionMeta[]` — 可持久化摘要
- `importMetaList(meta: SessionMeta[]): void` — 恢复摘要
- `setMaxSessions(max: number): void` — 配置上限

**内部逻辑:**

- 使用两个 `Map<string, ...>` 分别持有终端和 UI 的 Session
- `detach()` 只从 View 解绑，不 kill 进程
- `dispose()` 调用 `session.dispose()` 或 `client.dispose()`
- 超出上限时 LRU 淘汰已 detach 的 Session
- `exportMetaList()` 生成可 JSON 序列化的元数据

---

### A02 — ClaudeSDKProvider detach/reattach (无依赖) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **修改** `src/ui-mode/ClaudeSDKProvider.ts` |
| 估算 | ~80 行 (新增 ~50 行, 修改 ~30 行) |
| PRD 对应 | F1, F3 |

**新增方法:**

```typescript
/**
 * 解除回调绑定但不终止 query/session.
 * View 关闭时调用, 保留 SDK session 在后台运行.
 */
detach(): void {
  // 1. 保存 callbacks 引用到 detachedCallbacks
  // 2. 清空 this.callbacks (停止消息派发到旧 DOM)
  // 3. 清空 pendingApproval (避免悬空 Promise)
  // 4. 不清除 queryHandle — 让 runLoop 继续运转
}

/**
 * 重新绑定回调 (View 重新打开时调用)
 */
reattach(callbacks: ClaudeStreamCallbacks): void {
  // 1. 恢复 this.callbacks = callbacks
  // 2. 重新开始消息派发到新 DOM
}
```

**runLoop 修改:**
- `dispatchMessage()` 内部检查 `this.callbacks !== null` 再调用
- 如果 callbacks 为空, 消息静默丢弃 (但 runLoop 继续运行)

**潜在风险:**
- SDK native binary 在后台运行时消耗资源 — 需要超时自动清理策略 (Phase 2 考虑)
- `pendingApproval` 在 detach 期间悬空 — 需要在 reattach 时通知用户有未处理审批

---

### A03 — Settings 扩展 (无依赖) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **修改** `src/settings.ts` |
| 估算 | ~150 行 |
| PRD 对应 | F2 (独立 cwd), F5 (最近对话), F6 (重命名) |

**新增类型:**

```typescript
interface ConversationMeta {
  id: string; title: string; cwd: string;
  firstMessage: string; createdAt: number;
  lastActivityAt: number; turnCount: number;
}
```

**AIPluginSettings 新增字段:**

- `terminalCwd: string` — 终端默认工作目录
- `uiCwd: string` — UI 模式默认工作目录
- `recentConversations: ConversationMeta[]` — 最近对话列表
- `maxConversations: number` — 最大保留数 (默认 50)

**SettingTab 新增控件:**

- "Terminal working directory" — 文本输入 + placeholder
- "UI Chat working directory" — 文本输入 + placeholder
- "Max conversation history" — 下拉 (20/50/100)
- "Clear all conversation history" — 按钮 + 确认对话框

**DEFAULT_SETTINGS 更新:**
- `terminalCwd: ''`, `uiCwd: ''`, `recentConversations: []`, `maxConversations: 50`

---

### A04 — TerminalView Registry 集成 (依赖 A01) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **修改** `src/terminal/terminal-view.ts` |
| 估算 | ~200 行 |
| PRD 对应 | F1 |

**修改点:**

1. **constructor 新增参数**: `registry: SessionRegistry`
2. **`addTerminal()` 修改**: session 创建改为 `registry.createTerminal()` 而非直接 `new TerminalSession()`
3. **`onClose()` 修改**: 遍历 tabs 调用 `registry.detach(id)` 而非 `disposeTab()`
4. **`onOpen()` 修改**: 检查 registry 是否有之前 detach 的终端 session, 有则取回而非新建
5. **`closeTab()` 修改**: 调用 `registry.dispose(id)` 而非直接 `disposeTab()`
6. **`disposeTab()` 保留**: 作为清理 DOM 的辅助方法 (与 registry.dispose 配合)
7. **`switchToUIMode()` 修改**: 移除 cwd 传递 (已由 A05 独立处理)
8. **`restartTab()` 修改**: 使用 registry.dispose + registry.createTerminal

**拆分 `disposeTab()` 方法:**
- DOM 清理 (容器、xterm、tabBtn 的移除)
- Session 清理 (移交给 registry.dispose)

---

### A05 — 独立 cwd 连线 (依赖 A03, A04) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **修改** `src/main.ts`, `src/terminal/terminal-view.ts` `switchToUIMode()` 部分 |
| 估算 | ~120 行 |
| PRD 对应 | F2 |

**main.ts 修改点:**

1. **SessionRegistry 初始化**: `onload()` 中创建 registry 实例
2. **TerminalView 创建**: 传入 registry 引用: `new TerminalView(leaf, pluginDir, initialCwd, registry)`
3. **UIModeView 创建**: 传入 registry + settings.uiCwd: `new UIModeView(leaf, { ..., cwd: settings.uiCwd || getVaultPath(), registry })`
4. **`activateTerminalView()`**: 如果已有 TerminalView leaf 但被 detach, 直接 reveal (不用重新创建)
5. **`activateUIView()`**: 同上
6. **`switchToTerminalView()`**: 不再从 UIModeView 获取 cwd
7. **首次初始化**: settings.terminalCwd 为空时, 用 `captureInitialCwd()` 填充并保存
8. **`onunload()`**: 添加 `registry.disposeAll()`

**terminal-view.ts switchToUIMode() 修改:**
- 移除 `currentCwd` 获取和 `state: { initialCwd }` 传递
- 只做视图切换

---

### A06 — UIModeView 多 Tab 重构 (依赖 A01, A02, A05) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **大型修改** `src/ui-mode/UIModeView.ts` |
| 估算 | ~500 行 (新增 ~400 行, 重构 ~100 行) |
| PRD 对应 | F4 |

**核心变更: 单 Session → 多 Tab 结构**

```typescript
interface UITab {
  id: string; cwd: string; client: ClaudeSDKProvider;
  // DOM
  containerEl: HTMLDivElement;
  messagesEl: HTMLDivElement; inputEl: HTMLTextAreaElement;
  sendBtn: HTMLButtonElement; headerStatusEl: HTMLElement;
  // 流式状态
  streamingState: StreamingState | null;
  turnCount: number; isProcessing: boolean;
  turnActive: boolean; deniedTools: DeniedToolCall[];
  // 组件引用
  currentTurnEl: HTMLElement | null;
  compThinkingRef: { el: HTMLElement | null };
  compToolsRef: { el: HTMLElement | null };
  compContentRef: { el: HTMLElement | null };
  currentToolRowRef: { el: HTMLElement | null };
  // 状态栏
  messageStartTime: number; statusTimer: number | null;
  wordRotator: number | null; currentOutputTokens: number;
  isThinking: boolean; statusBarEl: HTMLElement | null;
  wordIndex: number;
  // Tab UI
  tabBtnEl: HTMLDivElement; closeBtnEl: HTMLButtonElement;
}
```

**UIModeView 结构重构:**

```
UIModeView
├── tabBarEl (新增)
│   ├── [Tab 1] [Tab 2] ...
│   ├── [+ 按钮]       ← 新建对话标签
│   ├── [cwd 按钮]     ← 修改当前 tab cwd
│   └── [CLI 按钮]     ← 切换到终端
├── surfaceEl (新增)
│   ├── tab-1-container (display: flex)
│   │   ├── header
│   │   ├── messagesEl
│   │   └── inputContainer
│   └── tab-2-container (display: none)
└── (无独立 statusEl)
```

**关键方法:**

- `addUITab(cwd): string` — 创建新 tab, 注册 Session, 渲染 DOM
- `switchToUITab(id)` — 切换 Tab (display 切换)
- `closeUITab(id)` — 关闭 Tab (确认 + dispose)
- `restartUITab(tab, newCwd)` — 修改 cwd 后重建
- `createTabCallbacks(tabId): ClaudeStreamCallbacks` — 闭包绑定
- `sendMessage()` → `getActiveTab().client.sendMessage()`
- 所有 onClientXxx 回调 → onTabXxx(tabId, ...) 模式

**回调委托模式:**
```typescript
private createTabCallbacks(tabId: string): ClaudeStreamCallbacks {
  return {
    onInit: (e) => this.onTabInit(tabId, e),
    onStreamEvent: (e) => this.onTabStreamEvent(tabId, e),
    // ... 每个回调通过 tabId 找到对应 tab 再操作
  };
}
```

**onClose 修改:**
- 不再 `client.dispose()`
- 改为遍历 tabs 调用 `registry.detach(tab.id)`
- 保存 ConversationMeta 到 settings.recentConversations

**onOpen 修改:**
- 检查 registry 是否有 detach 的 UI session
- 有 → 从 registry 取回, 重新挂载
- 无 → `addUITab(settings.uiCwd)` 新建

---

### A07 — 最近对话 + Tab 重命名 (依赖 A03, A06) ✅

| 项目 | 内容 |
|------|------|
| 文件 | **修改** `src/ui-mode/UIModeView.ts`, `src/settings.ts` |
| 估算 | ~250 行 |
| PRD 对应 | F5, F6 |

**最近对话面板 (F5):**

UIModeView 新增:
- 标签栏左侧 "History" 按钮
- 点击弹出最近对话面板 (浮层)
- 面板组件渲染: 搜索框 + 对话卡片列表
- 每条对话显示: 标题、cwd、turnCount、时间、首条消息预览
- 点击卡片 → 新建 tab → `client.resume(sessionId)` 恢复
- 删除按钮 → 从 settings.recentConversations 移除
- 关闭面板 → 恢复焦点

**Tab 重命名 (F6):**

- 默认标题: "New Chat" → 首条消息后取前 30 字符
- 双击 tab 标签 → 内联编辑 (input 替换 span)
- Enter 保存, Esc 取消, blur 保存
- 同步到 ConversationMeta.title

**Settings 持久化触发时机:**

- `onClose()` 时写入
- Tab 重命名时更新
- 对话轮次增加时更新 lastActivityAt, turnCount

---

## 风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| node-pty 进程中 detach 后资源泄漏 | 长期运行后性能下降 | Session 数量上限 + LRU 淘汰 |
| SDK session resume 后消息历史丢失 | 对话不完整 | includePartialMessages 必须为 true |
| 多 Tab 时 stream event 回调交叉 | UI 状态错乱 | 闭包绑定 tabId, 回调中先 find tab |
| Obsidian leaf.setViewState 深度链路过长 | 潜在的时序问题 | requestAnimationFrame 确保 DOM 就绪 |
| 权限审批在后台 Tab | 用户看不到审批卡片 | 在 Tab 按钮上显示红色提示圆点 |

## 分阶段里程碑

| 阶段 | 任务 | 可验证交付 |
|------|------|-----------|
| Phase 1 | A01, A02, A03 | 编译通过, 类型检查, 单元测试 |
| Phase 2 | A04, A05 | 终端 mode switch 不丢 session, 独立 cwd |
| Phase 3 | A06 | UI 多 tab 可用, 切换不丢会话 |
| Phase 4 | A07 | 最近对话可查看/恢复, tab 可重命名 |
