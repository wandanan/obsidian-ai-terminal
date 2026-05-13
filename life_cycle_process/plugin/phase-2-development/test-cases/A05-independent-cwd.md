# TC-A05: Independent CWD Wiring

> 对应任务: A05 — 独立 cwd 连线

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ✅ 必需 | Playwright + run-e2e-interactions.py | 验证 cwd 独立切换 |
| 视觉验证 | ✅ 必需 | visual_test.py | 验证 cwd 按钮显示正确 |

---

## TC-A05-BLD-001: main.ts createUIModeView 使用 settings.uiCwd

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | UI 模式独立 cwd |

**Given** `main.ts` 中 `createUIModeView()` 方法的实现  
**When** 编译包含 `settings.uiCwd || this.getVaultPath()` 作为 cwd 参数的代码  
**Then** TypeScript 编译通过, **PASS** 当 tsc 零错误

---

## TC-A05-BLD-002: main.ts 中 SessionRegistry 初始化

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | Registry 单例注入 |

**Given** `main.ts` 在 `onload()` 中初始化 `SessionRegistry.getInstance()`  
**When** 将 registry 实例传给 `TerminalView` 和 `UIModeView`  
**Then** 编译通过, **PASS** 当 tsc 零错误且 `npm run build` 成功

---

## TC-A05-E2E-001: 终端和 UI 各自独立 cwd

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F2 — 独立工作路径 |

**Given**
- TerminalView 有一个标签页 tab-1, cwd 是 /vault/project-a
- UIModeView 有一个标签页 ui-tab-1, cwd 是 /vault/project-b
- 两者 cwd 分别被 settings.terminalCwd 和 settings.uiCwd 记录

**When**
1. 从终端切换到 UI 模式
2. 在 UI 中执行 `pwd` 命令 (通过 Claude Code)

**Then**
- **PASS** 当 UI 模式的 cwd 是 /vault/project-b (不是 /vault/project-a)
- **PASS** 当 UI 模式下修改 cwd 后, 终端模式的 cwd 不受影响

---

## TC-A05-E2E-002: 切换视图不传递 cwd

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F2 — 移除 cwd 传递 |

**Given** terminal-view.ts 中 `switchToUIMode()` 方法  
**When** 检查方法实现  
**Then**
- **PASS** 当 `leaf.setViewState()` 调用中不再包含 `state.initialCwd`
- **PASS** 当代码中不再从终端获取 cwd 传递给 UI (移除相关代码)

---

## TC-A05-E2E-003: 首次打开时 cwd 初始化为 vault 根

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | edge case — 首次启动 |

**Given** 用户首次安装插件, settings.terminalCwd 为空字符串, settings.uiCwd 为空字符串  
**When** 用户第一次打开 AI Terminal  
**Then**
- **PASS** 当 terminalCwd 被设置为 vault 根目录 (或 `captureInitialCwd()` 结果)
- **PASS** 当 settings 被保存 (data.json 中包含 terminalCwd 非空值)

---

## TC-A05-E2E-004: 终端重启后 cwd 保持

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | error state — settings 持久化 |

**Given** settings 已设置 terminalCwd = "/vault/my-project", uiCwd = "/vault/ai-tasks"  
**When** 关闭并重新打开 Obsidian (或卸载/重装插件)  
**Then**
- **PASS** 当终端模式新建 tab 的默认 cwd 是 /vault/my-project
- **PASS** 当 UI 模式新建 tab 的默认 cwd 是 /vault/ai-tasks

---

## TC-A05-VIS-001: 终端 cwd 按钮显示正确路径

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P1 |
| 关联功能 | cwd 按钮 tooltip |

**Given** TerminalView 中当前 tab 的 cwd 是 /vault/project-alpha  
**When** 将鼠标悬停在 cwd 按钮 ("workspace" 按钮) 上  
**Then** 截取 tooltip 截图, **PASS** 当 tooltip 文字包含 "/vault/project-alpha"
