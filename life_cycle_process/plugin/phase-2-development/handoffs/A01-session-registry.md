# A01 — SessionRegistry 核心 交接文档

## 文件

- **新增**: `src/core/session-registry.ts`

## 导出类型

| 类型 | 说明 |
|------|------|
| `TerminalSessionEntry` | 终端 session 条目: id, type, cwd, session(TerminalSession), createdAt, lastActivityAt |
| `UISessionEntry` | UI session 条目: id, type, cwd, client(ClaudeSDKProvider), sessionId, createdAt, lastActivityAt |
| `SessionEntry` | `TerminalSessionEntry \| UISessionEntry` |
| `SessionMeta` | 可序列化的会话元数据: id, type, cwd, sessionId, createdAt, lastActivityAt, title |
| `SessionRegistry` | 单例类，管理所有 session 的注册/生命周期/持久化 |

## SessionRegistry API

| 方法 | 签名 | 说明 |
|------|------|------|
| `getInstance` | `() => SessionRegistry` | 返回单例实例 |
| `createTerminal` | `(id, cwd, pluginDir, cols, rows) => TerminalSessionEntry` | 创建终端 session 并注册 |
| `createUI` | `(id, cwd, pluginDir, callbacks) => UISessionEntry` | 创建 UI session 并注册 |
| `detach` | `(id) => void` | 释放不销毁，session 继续运行 |
| `getEntry` | `<T>(id) => T \| undefined` | 获取已注册的 entry（detach 后仍可取得） |
| `dispose` | `(id) => void` | 销毁 session 并从 registry 移除 |
| `disposeAll` | `() => void` | 销毁所有 session，清空 registry |
| `list` | `(type?) => SessionMeta[]` | 列出活跃 Session 的元数据 |
| `getLastActiveEntryId` | `(type) => string \| null` | 获取最后活跃的 entry id |
| `exportMetaList` | `() => SessionMeta[]` | 导出可序列化的元数据列表 |
| `importMetaList` | `(meta: SessionMeta[]) => void` | 从持久化数据恢复元数据 |
| `setMaxSessions` | `(max: number) => void` | 设置每类 session 上限 |

## 设计要点

### 单例模式
- 私有构造函数，`static getInstance()` 返回全局唯一实例
- 生命周期独立于任何 View

### 双 Map 存储
- `terminalSessions: Map<string, TerminalSessionEntry>`
- `uiSessions: Map<string, UISessionEntry>`
- `detachedIds: Set<string>` — 跟踪已 detach 的 id

### detach/dispose 分离
- `detach(id)`: 标记为 detached，不销毁 session 实例，不删除 entry
- `dispose(id)`: 调用 `session.dispose()` 或 `client.dispose()`，删除 entry

### LRU 淘汰
- `setMaxSessions(n)` 设置每类 session 上限（默认 10）
- 创建新 session 超出上限时：
  1. 优先查找并 dispose 最旧的 detached session
  2. 如果没有 detached session，放宽限额（新 session 仍可创建）

### 持久化
- `exportMetaList()`: 返回 `SessionMeta[]`（全序列化，不含实例引用）
- `importMetaList()`: 恢复元数据到 `restoredMetas[]`，与活跃 entry 合并展示

### 构造成本
- `createTerminal`: 根据 `process.platform` 自动构建 `TerminalSpawnConfig`
  - Win32: `powershell.exe`
  - Others: `/bin/bash --login`
- `createUI`: 使用 `ClaudeSDKProvider` 构造函数

## 自测结果

| 用例 | 结果 | 说明 |
|------|------|------|
| **TC-A01-BLD-001** | PASS | `getInstance() === getInstance()` 为 true，单例模式 |
| **TC-A01-BLD-002** | PASS | `TerminalSessionEntry` 和 `UISessionEntry` 所有必需字段通过类型检查 |
| **TC-A01-BLD-003** | PASS | 全部 10 个方法签名通过类型检查 |
| **TC-A01-LOG-001** | PASS | createTerminal -> list(1) -> detach(不抛) -> dispose -> list(0) |
| **TC-A01-LOG-002** | PASS | detach 后 getEntry 仍返回正确条目，type 确认 |
| **TC-A01-LOG-003** | PASS | disposeAll 后 list("terminal") 和 list("ui") 均为 0 |
| **TC-A01-LOG-004** | PASS | exportMetaList -> JSON roundtrip -> importMetaList -> list() = 2 |
| **TC-A01-LOG-005** | PASS | setMaxSessions(2) -> 创建 3 个 -> 最旧 detached 被 dispose / 无 detached 则放宽 |
| **TC-A01-LOG-006** | PASS | dispose("non-existent-id") 不抛异常 |
| **TC-A01-LOG-007** | PASS | detach 后 getEntry 返回原引用，client 不变 |

## 编译检查

- `npx tsc --noEmit`: 零类型错误（仅预存在其他文件的错误）
- `npm run build`: 构建成功，main.js 1.1mb

## 依赖

- `src/terminal/terminal-session.ts` — `TerminalSession`
- `src/ui-mode/ClaudeSDKProvider.ts` — `ClaudeSDKProvider`
- `src/ui-mode/claude-types.ts` — `ClaudeStreamCallbacks`
- `src/core/types.ts` — `TerminalSpawnConfig`

## 后续集成点

- `src/terminal/terminal-view.ts` — 构造函数需接收 `registry: SessionRegistry`
- `src/ui-mode/UIModeView.ts` — 需接收 `registry: SessionRegistry`
- `src/main.ts` — 插件加载/卸载时调用 `registry.disposeAll()`
- `src/settings.ts` — 持久化/恢复时调用 `exportMetaList()` / `importMetaList()`
