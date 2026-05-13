# TC-A04: TerminalView Registry Integration

> 对应任务: A04 — TerminalView Registry 集成

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ✅ 必需 | Playwright + run-e2e-interactions.py | 验证终端 UI 操作不丢 session |
| 视觉验证 | ✅ 必需 | visual_test.py | 验证终端 UI 渲染正常 |

---

## TC-A04-BLD-001: TerminalView constructor 新增 registry 参数

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | TerminalView 接收 SessionRegistry |

**Given** `TerminalView` 的 constructor 签名  
**When** 在测试代码中构造: `new TerminalView(leaf, pluginDir, initialCwd, registry)`  
**Then** TypeScript 编译器接受 4 参数调用, **PASS** 当 tsc 零错误

---

## TC-A04-BLD-002: TerminalView 方法类型兼容

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | onOpen / onClose / addTerminal / closeTab 修改 |

**Given** TerminalView 使用 SessionRegistry 的 `createTerminal()`, `detach()`, `dispose()`, `getEntry()` 方法  
**When** 编译包含完整 TerminalView 的文件  
**Then** 所有 Registry 方法调用签名正确, **PASS** 当 tsc 零错误且 `npm run build` 成功

---

## TC-A04-E2E-001: 终端 Tab 切换 → UI → 回到终端, 终端 Tab 仍然存在

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F1 — 切换保留会话 |

**Given**
- Obsidian 已打开, AI Terminal 插件已激活
- TerminalView 中有 2 个终端标签页 tab-1 (cwd=/project-a), tab-2 (cwd=/project-b)
- tab-1 正在运行一个长时间命令 (如 `ping localhost`)

**When**
1. 用户点击 "UI" 按钮切换到 UIModeView
2. 在 UI 模式中执行一次对话
3. 用户点击 "CLI" 按钮切换回 TerminalView

**Then**
- **PASS** 当回到 TerminalView 后 tab-1 和 tab-2 的标签按钮都存在
- **PASS** 当切换到 tab-1 时, 之前运行的命令输出可继续看到 (PTY 未中断)
- **PASS** 当切换到 tab-2 时, 其 cwd 仍是 /project-b

---

## TC-A04-E2E-002: 关闭标签页后 Session 被真正销毁

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | closeTab → registry.dispose |

**Given** TerminalView 中有一个标签页 tab-1  
**When**
1. 点击 tab-1 的 "×" 关闭按钮
2. 切换到 UIModeView 再切回 TerminalView

**Then**
- **PASS** 当 tab-1 的标签按钮不存在
- **PASS** 当 registry.list("terminal") 不包含 tab-1 (已被 dispose)

---

## TC-A04-E2E-003: 直接关闭 Obsidian leaf, 再重新打开, 终端 session 存活

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | onClose 解绑 → onOpen 取回 |

**Given** TerminalView 中有一个标签页 tab-1, 正在运行命令  
**When**
1. 关闭右侧面板 leaf (触发 TerminalView.onClose)
2. 再次打开 AI Terminal (触发 TerminalView.onOpen)

**Then**
- **PASS** 当 TerminalView 恢复后, tab-1 的标签按钮存在
- **PASS** 当 tab-1 的命令仍在运行 (输出可继续看到)

---

## TC-A04-E2E-004: 标签页关闭后自动创建新标签页

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | edge case — 最后一个 Tab 关闭 |

**Given** TerminalView 中只有 1 个标签页 tab-1  
**When** 点击 tab-1 的 "×" 关闭按钮  
**Then**
- **PASS** 当 tab-1 标签消失
- **PASS** 且自动创建一个新标签页 tab-2 (至少有一个标签页可见)
- **PASS** 且 tab-2 的终端可正常输入输出

---

## TC-A04-VIS-001: 恢复后标签栏渲染无异常

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P1 |
| 关联功能 | 视觉完整性 |

**Given** TerminalView 中打开 3 个标签页, 标签文字分别为 "project-a", "project-b", "project-c"  
**When** 切换到 UI 模式再切回终端模式  
**Then** 截取终端标签栏的屏幕截图并与基线对比, **PASS** 当 3 个标签按钮的文本、顺序、样式与切换前一致
