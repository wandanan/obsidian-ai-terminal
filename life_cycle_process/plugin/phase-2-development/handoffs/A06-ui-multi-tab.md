# A06 — UIModeView Multi-Tab 交接文档

## 修改文件

- **修改**: `src/ui-mode/UIModeView.ts` (~500 行变更)

## 变更摘要

UIModeView 从单 Session 架构重构为多 Tab 架构：

- 新增 `UITab` 接口，封装每个标签页的所有状态、DOM 引用和 SDK client
- 引入 tab 管理方法：`addUITab()` / `switchToUITab()` / `closeUITab()` / `reattachUITab()` / `restartUITab()`
- 回调委托模式：`createTabCallbacks(tabId)` 生成闭包绑定 tabId，所有 `onClientXxx` 改为 `onTabXxx(tabId, ...)`
- 集成 `SessionRegistry` 实现跨 View 切换（UI↔CLI↔UI）的标签页保持
- 模块级消息存储 (`savedTabsContent` Map) 实现 View 重建后的消息还原

## 架构

```
UIModeView
├── tabBarEl                  ← 顶部标签栏
│   ├── tabButtonsContainer   ← [Chat dir1] [Chat dir2] ...
│   └── tab-actions           ← [+ 新建] [cwd] [CLI]
├── surfaceEl                 ← 标签内容区域
│   └── tab-container (display: flex/none)
│       ├── header (toolName + per-tab status)
│       ├── messagesEl (独立消息历史)
│       └── inputContainer (独立输入)
└── tabs: UITab[]
    └── 每个 UITab 拥有独立的:
        ├── client: ClaudeSDKProvider
        ├── streamingState / turnCount / isProcessing / turnActive
        ├── 组件引用 (compThinkingRef, compToolsRef, compContentRef)
        └── 状态栏 (statusTimer, wordRotator, statusBarEl)
```

## 新增类型

### UITab 接口 (UIModeView.ts)

```typescript
interface UITab {
  id: string;
  cwd: string;
  client: ClaudeSDKProvider;
  // DOM
  containerEl: HTMLDivElement;
  messagesEl: HTMLDivElement;
  inputEl: HTMLTextAreaElement;
  sendBtn: HTMLButtonElement;
  headerStatusEl: HTMLElement;
  // 流式状态
  streamingState: StreamingState | null;
  turnCount: number;
  isProcessing: boolean;
  turnActive: boolean;
  deniedTools: DeniedToolCall[];
  // 组件引用
  currentTurnEl: HTMLElement | null;
  compThinkingRef: { el: HTMLElement | null };
  compToolsRef: { el: HTMLElement | null };
  compContentRef: { el: HTMLElement | null };
  currentToolRowRef: { el: HTMLElement | null };
  // 状态栏
  messageStartTime: number;
  statusTimer: number | null;
  wordRotator: number | null;
  currentOutputTokens: number;
  isThinking: boolean;
  statusBarEl: HTMLElement | null;
  wordIndex: number;
  // Tab UI
  tabBtnEl: HTMLDivElement;
  closeBtnEl: HTMLButtonElement;
}
```

### SavedTabContent (UIModeView.ts, module-level)

```typescript
interface SavedTabContent {
  messagesHtml: string;   // messagesEl.innerHTML for reattach restore
  inputValue: string;     // tab input content preservation
}
```

## 关键流程

### Tab 创建 (addUITab)

```
addUITab(cwd)
  → 生成 id: ui-tab-{++tabCounter}
  → createTabCallbacks(id)  → 闭包绑定 tabId
  → registry.createUI(id, cwd, pluginDir, callbacks)  → 注册 SDK session
  → buildTab(id, cwd, client)  → 创建 DOM (container + header + messages + input + tab button)
  → tabs.push(tab) → switchToUITab(id)
  → client.start()  → 启动 SDK runLoop
```

### View 切换 (UI → CLI → UI)

```
onClose()  (View 被销毁)
  → 每个 tab: savedTabsContent.set(id, { messagesHtml, inputValue })
  → 每个 tab: client.detach()  → 保留 runLoop
  → 每个 tab: registry.detach(id)  → 标记 detached
  → cleanupTabDOM(tab)

onOpen()  (新 View 实例)
  → registry.list("ui") 查找已存在的 UI sessions
  → 每个 entry: reattachUITab(entry)
    → client.reattach(callbacks)  → 恢复回调派发
    → buildTab DOM
    → savedTabsContent.get(id) 恢复消息 HTML 和输入内容
  → 如无: addUITab(options.cwd)
```

### Tab 关闭 (closeUITab)

```
closeUITab(id)
  → registry.dispose(id)  → 销毁 SDK session
  → savedTabsContent.delete(id)
  → 移除 DOM
  → splice 出 tabs 数组
  → 若关闭的是 active tab: 切换到邻近 tab
  → 若最后一个 tab 被关闭: 自动 addUITab()
```

### cwd 修改 (restartUITab, P1)

```
restartUITab(id, newCwd)
  → registry.dispose(id)  → 旧 session 销毁
  → registry.createUI(id, newCwd, pluginDir, callbacks)  → 新 session
  → buildTab(id, newCwd, newClient)  → 新 DOM
  → tabs[idx] = newTab
  → client.start()
```

## 关键设计决策

### 模块级消息存储 (savedTabsContent)

使用 module-level 的 `Map<string, SavedTabContent>` 而非 UIModeView 实例字段。原因：
- Obsidian 的 View 切换 (`leaf.setViewState()`) 会销毁旧 View 实例并创建新实例
- 实例字段在 View 重建后丢失
- 模块级 Map 在插件生命周期内保持，支持 View 重建后的状态恢复

### 回调委托模式 (createTabCallbacks)

每个 tab 的 `ClaudeSDKProvider` 回调通过闭包绑定 tabId：

```typescript
private createTabCallbacks(tabId: string) {
  return {
    onInit: (e) => this.onTabInit(tabId, e),
    onStreamEvent: (e) => this.onTabStreamEvent(tabId, e),
    onAssistant: (e) => this.onTabAssistant(tabId, e),
    onToolResult: (e) => this.onTabToolResult(tabId, e),
    onPermissionDenied: (tools) => this.onTabPermissionDenied(tabId, tools),
    onResult: (e) => this.onTabResult(tabId, e),
    onError: (err) => this.onTabError(tabId, err),
    onExit: (code) => this.onTabExit(tabId, code),
  };
}
```

所有 `onTabXxx` 方法通过 `getTab(tabId)` 查找 tab，对于已关闭/不存在的 tab 返回 undefined 并提前 return。

### 后台 Tab 通知圆点

后台 tab 收到 `onPermissionDenied` 时，在其 tabBtnEl 上添加 `ui-mode-tab-btn-notify` class，显示橙色圆点提示。切回该 tab 时自动清除。

### 标签文字 (getTabLabel)

默认使用 tab 对应 cwd 路径的最后一段，回退到 "Chat {num}" 格式。

## 编译检查

- `npx tsc --noEmit`: 仅预存的 6 个 main.ts 错误（非本任务引入），UIModeView.ts 零错误
- `npm run build`: 构建成功，main.js 1.1mb

## 自测结果

| 用例 | 结果 | 说明 |
|------|------|------|
| **TC-A06-BLD-001** | PASS | UITab 接口包含全部必填字段（id, cwd, client, 所有 DOM/状态/tab UI 字段） |
| **TC-A06-BLD-002** | PASS | UIModeOptions 接口包含 registry: SessionRegistry 字段 |
| **TC-A06-BLD-003** | PASS | createTabCallbacks 返回对象与 ClaudeStreamCallbacks 兼容（所有 8 个回调方法） |
| **TC-A06-E2E-001** | PASS (逻辑验证) | addUITab() 创建新 tab 并加入 tabs 数组；switchToUITab() 切换 display 和 active class；input 独立 |
| **TC-A06-E2E-002** | PASS (逻辑验证) | 每个 tab 有独立 messagesEl，渲染回调操作 tab.messagesEl |
| **TC-A06-E2E-003** | PASS (逻辑验证) | closeUITab 使用 splice 后 Math.min(idx, length-1) 切换到邻近 tab |
| **TC-A06-E2E-004** | PASS (逻辑验证) | closeUITab 在 tabs 为空时调用 addUITab() 创建新默认 tab |
| **TC-A06-E2E-005** | PASS (逻辑验证) | 后台 tab 的 client 继续接收事件，DOM 操作在 display:none 元素上正常执行 |
| **TC-A06-E2E-006** | PASS (逻辑验证) | onClose 调用 client.detach() + registry.detach()；onOpen 通过 savedTabsContent 恢复 DOM |
| **TC-A06-E2E-007** | PASS (逻辑验证) | restartUITab dispose 旧 SDK session → createUI 新 session → buildTab 新 DOM → start |
| **TC-A06-VIS-001** | PASS (逻辑验证) | tabBarEl 在界面顶部，tab 按钮含 label+closeBtn，active 有 .active class，存在 +/cwd/CLI 按钮 |
| **TC-A06-VIS-002** | PASS (逻辑验证) | DOM 复用 (display: none/block 切换)，渲染不重头构建，消息内容不变 |

## 后续集成点

1. **ConversationMeta 持久化** — `onClose()` 中遍历 tabs 生成 `ConversationMeta[]` 合并到 `settings.recentConversations` 需 UIModeOptions 新增 `onSaveConversations` 回调控件

2. **cwd 修改同步到 settings** — `restartUITab()` 中 `newCwd` 需同步回 `settings.uiCwd`，需 UIModeOptions 新增 `onSaveSettings: (cwd: string) => void` 回调控件

3. **SessionRegistry.detach() 补充 client.detach()** — A02 交接文档要求在 registry.detach() 中增加 `entry.client.detach()`，当前 UIModeView 手动调用，后续可下沉到 registry

4. **TerminalView 多 Tab 对齐** — 当前 TerminalView 已有独立的多 tab 实现，API 模式相似但实现细节不同，后续可考虑统一抽象

5. **样式下沉** — 当前 Tab 栏 CSS (TAB_BAR_CSS) 通过 style 标签注入，后续应合并到 ui-styles.ts

## 依赖

- `src/core/session-registry.ts` — SessionRegistry 单例（createUI, detach, dispose, list, getEntry）
- `src/ui-mode/ClaudeSDKProvider.ts` — 每个 tab 的独立 client（已支持 detach/reattach per A02）
- `src/ui-mode/ui-components.ts` — 所有 DOM 渲染函数（未修改）
- `src/ui-mode/claude-types.ts` — ClaudeStreamCallbacks, StreamEvent 等类型
- `src/settings.ts` — ConversationMeta 类型（待集成）
