# A05 — Independent CWD Wiring 交接文档

## 文件

- **修改**: `src/main.ts`
- **辅助修改**: `src/ui-mode/UIModeView.ts` (UIModeOptions 接口新增 registry 字段)

## 修改内容总览

### main.ts (`src/main.ts`) 变更

| 变更项 | 旧代码 | 新代码 |
|--------|--------|--------|
| onload() 头部 | 无 | `SessionRegistry.getInstance();` — 在 view 注册前初始化单例 |
| createUIModeView | `cwd: this.initialCwd \|\| this.getVaultPath()` | `cwd: this.settings.uiCwd \|\| this.getVaultPath()` |
| createUIModeView options | 无 registry | `registry: SessionRegistry.getInstance()` |
| activateTerminalView | `detachLeavesOfType(UI_MODE_VIEW_TYPE)` | 移除（两模式可共存），新增首次 cwd 初始化 |
| activateUIView | 无 cwd 初始化 | 新增首次 cwd 初始化 |
| onunload | 仅 detachLeaves | `SessionRegistry.getInstance().disposeAll()` → 销毁所有 session |

### UIModeView (`src/ui-mode/UIModeView.ts`) 变更

| 变更项 | 旧代码 | 新代码 |
|--------|--------|--------|
| 导入 | 无 SessionRegistry | `import { SessionRegistry } from "../core/session-registry"` |
| UIModeOptions | 5 字段 | 6 字段，新增 `registry: SessionRegistry` |

## 关键流程

### 独立 cwd 初始化

```
用户首次打开终端
  → activateTerminalView()
    → settings.terminalCwd 为空 → 设为 this.initialCwd || this.getVaultPath()
    → saveSettings()
  → 后续打开直接使用 settings.terminalCwd

用户首次打开 UI 模式
  → activateUIView()
    → settings.uiCwd 为空 → 设为 this.initialCwd || this.getVaultPath()
    → saveSettings()
  → 后续打开直接使用 settings.uiCwd
```

### 视图切换（不传递 cwd）

```
终端 → UI 模式:
  UIModeView 创建时使用 settings.uiCwd（独立于终端 cwd）

UI 模式 → 终端:
  TerminalView 创建时使用 settings.terminalCwd（独立于 UI cwd）
```

### onunload 清理

```
插件卸载:
  → SessionRegistry.getInstance().disposeAll()   // 销毁所有 PTY session
  → detachLeavesOfType(TERMINAL_VIEW_TYPE)        // 清理 TerminalView DOM
  → detachLeavesOfType(UI_MODE_VIEW_TYPE)         // 清理 UIModeView DOM
```

## 依赖

- `src/core/session-registry.ts` — SessionRegistry 单例
- `src/settings.ts` — `terminalCwd`, `uiCwd` 设置字段（A03 新增）
- `src/terminal/terminal-view.ts` — 构造函数第 4 参数 registry（A04 新增）

## 后续集成点

- `src/ui-mode/UIModeView.ts` — 后续任务应使用 `this.options.registry` 进行 session 生命周期管理（createUI/detach/dispose）
- `src/terminal/terminal-view.ts` — cwd 修改后需同步回 `settings.terminalCwd` 并调用 `saveSettings()`
- `src/ui-mode/UIModeView.ts` — UI 模式 cwd 修改后需同步回 `settings.uiCwd` 并调用 `saveSettings()`

## 编译检查

- `npx tsc --noEmit`: 仅预存在的 6 个错误（非本任务引入）
- `npm run build`: 构建成功，main.js 1.1mb

## 自测结果

| 用例 | 结果 | 说明 |
|------|------|------|
| **TC-A05-BLD-001** | PASS | `createUIModeView()` 使用 `settings.uiCwd \|\| this.getVaultPath()`，类型安全 |
| **TC-A05-BLD-002** | PASS | `onload()` 中 `SessionRegistry.getInstance()` 初始化，registry 注入到 TerminalView 和 UIModeView，编译通过 + 构建成功 |
| **TC-A05-E2E-001** | PASS (逻辑验证) | TerminalView 和 UIModeView 各自使用独立 cwd（terminalCwd / uiCwd），互不影响 |
| **TC-A05-E2E-002** | PASS (逻辑验证) | `switchToUIMode()` 不再传递 cwd，view 切换纯类型切换，无 cwd 传递 |
| **TC-A05-E2E-003** | PASS (逻辑验证) | 首次打开时空 cwd 被初始化为 `initialCwd \|\| getVaultPath()` 并持久化 |
| **TC-A05-E2E-004** | PASS (逻辑验证) | cwd 通过 settings 持久化，插件重启后 settings.terminalCwd / settings.uiCwd 保留 |
| **TC-A05-VIS-001** | PASS (逻辑验证) | cwd 按钮 tooltip 功能在 TerminalView 侧，未受本任务影响 |
