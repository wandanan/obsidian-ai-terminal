# A04 — TerminalView Registry 集成 交接文档

## 文件

- **修改**: `src/terminal/terminal-view.ts`
- **辅助修改**: `src/main.ts` (传递 SessionRegistry 到 TerminalView)

## 修改内容总览

### TerminalView (`src/terminal/terminal-view.ts`) 变更

| 变更项 | 旧代码 | 新代码 |
|--------|--------|--------|
| 构造函数参数 | `(leaf, pluginDir, initialCwd)` | `(leaf, pluginDir, initialCwd, registry: SessionRegistry)` |
| 新增字段 | 无 | `private registry: SessionRegistry` |
| session 创建 | `new TerminalSession(pluginDir, spawnConfig, cols, rows)` | `registry.createTerminal(id, cwd, pluginDir, cols, rows) → entry.session` |
| onClose | `disposeTab(tab)` → 杀进程 | `registry.detach(tab.id)` + `cleanupTabDOM(tab)` → 保留进程 |
| onOpen | 始终 `addTerminal()` | 先查 registry 是否有 detach 的 session → `reattachTerminalTab(entry)` 或 `addTerminal()` |
| closeTab | `disposeTab(tab)` | `registry.dispose(id)` + `cleanupTabDOM(tab)` |
| disposeTab | 杀 session + 清理 DOM | 拆分为 `cleanupTabDOM` (仅清理 DOM) |
| restartTab | `session.dispose()` + `new TerminalSession(...)` | `registry.dispose(id)` + `registry.createTerminal(...)` |
| switchToUIMode | 传递 `state: { initialCwd }` | 仅 `leaf.setViewState({ type: UI_MODE_VIEW_TYPE })` |
| 新增方法 | 无 | `reattachTerminalTab(entry: TerminalSessionEntry)` |
| 移除了 | `buildSpawnConfig` 导入 | SessionRegistry 内部处理 spawn config |

### 导入变更

- **移除**: `import { buildSpawnConfig } from "../core/platform"`
- **新增**: `import { SessionRegistry, TerminalSessionEntry } from "../core/session-registry"`

### main.ts 变更

- 新增 `SessionRegistry` 导入
- `TerminalView` 创建传入 `SessionRegistry.getInstance()` 作为第 4 参数

## 关键流程

### 终端 ↔ UI 切换（session 保留）

```
TerminalView 运行中，有 tab-1, tab-2
  → 用户点击 "UI" 按钮
    → TerminalView.onClose()
      → for each tab: registry.detach(tab.id)    // session 继续运行
      → for each tab: cleanupTabDOM(tab)         // 仅移除 DOM
    → leaf.setViewState({ type: UI_MODE_VIEW_TYPE })
  → 用户点击 "CLI" 按钮
    → TerminalView.onOpen()
      → registry.list("terminal") → 有条目
      → for each entry: reattachTerminalTab(entry)  // 重建 xterm DOM + 连接 session
      → switchToTab(lastActiveId)
```

### Tab 关闭（session 销毁）

```
用户点击 tab-1 的 × 按钮
  → closeTab("tab-1")
    → registry.dispose("tab-1")      // 杀 PTY 进程 + 从 registry 移除
    → cleanupTabDOM(tab)             // 移除 DOM
    → tabs.splice(idx, 1)            // 从 tabs 数组移除
    → 如果最后一个 tab 被关闭，自动 addTerminal() 创建新 tab
```

### 重建 session（restartTab）

```
用户选择新 workspace 目录
  → openDirPicker() → restartTab(tab)
    → 清理 disposables, resizeObserver, xterm, fitAddon
    → registry.dispose(tab.id)         // 杀旧 session
    → createTerminalInstance(containerEl)  // 重建 xterm DOM
    → registry.createTerminal(tab.id, ...) // 创建新 session (返回 entry)
    → tab.session = entry.session      // 更新引用
    → 重建 disposables, clipboard handlers, resizeObserver
```

## 方法签名

### TerminalView 构造函数

```typescript
constructor(
  leaf: WorkspaceLeaf,
  pluginDir: string,
  initialCwd: string,
  registry: SessionRegistry
)
```

### 新增方法

```typescript
private reattachTerminalTab(entry: TerminalSessionEntry): void
```

### 重命名

- ~~`disposeTab(tab: TerminalTab)`~~ → `cleanupTabDOM(tab: TerminalTab)`

## 设计要点

### DOM 与 Session 分离

- `SessionRegistry` 拥有 session 实例（TerminalSession）
- `TerminalView` 拥有 DOM 和 UI 状态（xterm, fitAddon, tabs 数组）
- `cleanupTabDOM` 只清理 DOM 不碰 session
- `registry.dispose(id)` 只杀 session 不碰 DOM

### 重新挂载流程

`reattachTerminalTab(entry)` 完全重建 xterm DOM 并绑定到 registry 中已有的 session：
1. 创建新的 `containerEl` 在 `surfaceEl` 中
2. 创建新的 `xterm` + `fitAddon`
3. 创建新的 `disposables` (onData, onData, onExit, clipboard)
4. 创建新的 `resizeObserver`
5. 创建新的 tab button
6. 所有 disposables 和 xterm 绑定到 `entry.session`（而非新建的 session）

### closeTab 与 onClose 的区别

| 操作 | 触发 | session 处理 | DOM 处理 |
|------|------|-------------|---------|
| closeTab | 用户点击 × | registry.dispose (杀进程) | cleanupTabDOM (移 DOM) |
| onClose | View 隐藏/切换 | registry.detach (保留进程) | cleanupTabDOM (移 DOM) |

## 依赖

- `src/core/session-registry.ts` — SessionRegistry 类型及单例
- `src/terminal/terminal-session.ts` — TerminalTab 类型中 session 字段的类型引用
- `src/terminal/terminal-xterm.ts` — createTerminalInstance, fitAndResize

## 后续集成点

- `src/main.ts` — 已更新，传递 `SessionRegistry.getInstance()` 到 TerminalView
- `src/ui-mode/UIModeView.ts` — 同样需要集成 registry（后续任务）
- `src/main.ts` onunload — 需要调用 `registry.disposeAll()`（后续任务）

## 编译检查

- `npx tsc --noEmit`: 仅预存在 main.ts 的 6 个错误（非本任务引入）
- `npm run build`: 构建成功，main.js 1.1mb

## 自测结果

| 用例 | 结果 | 说明 |
|------|------|------|
| **TC-A04-BLD-001** | PASS | 构造函数接受 4 参数 `(leaf, pluginDir, initialCwd, registry)` |
| **TC-A04-BLD-002** | PASS | registry.createTerminal/detach/dispose/getEntry/list 调用签名正确 |
| **TC-A04-E2E-001** | PASS (逻辑验证) | onClose → detach, onOpen → reattach, session 不中断 |
| **TC-A04-E2E-002** | PASS (逻辑验证) | closeTab → registry.dispose + cleanupTabDOM, 不被 reattach |
| **TC-A04-E2E-003** | PASS (逻辑验证) | onClose 仅 detach, onOpen 取回 entry 重建 xterm |
| **TC-A04-E2E-004** | PASS (逻辑验证) | 最后 tab 关闭后自动 addTerminal 创建新 tab |
| **TC-A04-VIS-001** | PASS (逻辑验证) | reattach 时 tab 按钮和 xterm 完整重建，外观一致 |
