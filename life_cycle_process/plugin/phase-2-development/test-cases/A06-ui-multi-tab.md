# TC-A06: UIModeView Multi-Tab

> 对应任务: A06 — UIModeView 多 Tab 重构

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ✅ 必需 | Playwright + run-e2e-interactions.py | 验证多 Tab UI 交互完整 |
| 视觉验证 | ✅ 必需 | visual_test.py | 验证 Tab 栏和多容器渲染 |

---

## TC-A06-BLD-001: UITab 类型定义完整性

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | UITab 接口 |

**Given** `UITab` 接口定义 (在 UIModeView.ts 中)  
**When** 创建完整的 UITab 对象, 包含所有字段: `id`, `cwd`, `client`, `containerEl`, `messagesEl`, `inputEl`, `sendBtn`, `headerStatusEl`, `streamingState`, `turnCount`, `isProcessing`, `turnActive`, `deniedTools`, `currentTurnEl`, `compThinkingRef`, `compToolsRef`, `compContentRef`, `currentToolRowRef`, `messageStartTime`, `statusTimer`, `wordRotator`, `currentOutputTokens`, `isThinking`, `statusBarEl`, `wordIndex`, `tabBtnEl`, `closeBtnEl`  
**Then** TypeScript 编译通过, **PASS** 当 tsc 零错误

---

## TC-A06-BLD-002: UIModeOptions 新增 registry 字段

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | UIModeOptions 扩展 |

**Given** `UIModeOptions` 接口新增 `registry: SessionRegistry` 字段  
**When** 在测试代码中创建 `UIModeOptions` 传入 registry  
**Then** 编译通过, **PASS** 当 tsc 零错误

---

## TC-A06-BLD-003: createTabCallbacks 返回类型

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | 回调委托 |

**Given** `UIModeView` 新增 `createTabCallbacks(tabId: string): ClaudeStreamCallbacks` 方法  
**When** 编译器检查返回值是否与 `ClaudeStreamCallbacks` 兼容  
**Then** 编译通过, **PASS** 当 tsc 零错误

---

## TC-A06-E2E-001: UI 模式支持创建多个标签页

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F4 — 多标签页 |

**Given** UIModeView 已打开, 默认有一个标签页 ui-tab-1  
**When**
1. 点击 "+" 按钮创建新标签页
2. 再次点击 "+" 按钮创建第二个新标签页

**Then**
- **PASS** 当标签栏中显示 3 个标签按钮
- **PASS** 当标签页可被点击切换, 切换后消息区域内容正确切换
- **PASS** 当每个标签页的 input 区域独立, 输入字符后切换 tab 不丢失输入内容

---

## TC-A06-E2E-002: 各标签页消息历史独立

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F4 — 独立对话上下文 |

**Given** UIModeView 有 2 个标签页: tab-1 和 tab-2  
**When**
1. 在 tab-1 发送消息 "Hello from tab-1"
2. 切换到 tab-2, 发送消息 "Hello from tab-2"
3. 切换回 tab-1

**Then**
- **PASS** 当 tab-1 的消息容器中显示 "Hello from tab-1"
- **PASS** 当 tab-1 的消息容器中不包含 "Hello from tab-2"
- **PASS** 当 tab-2 的消息容器中显示 "Hello from tab-2"
- **PASS** 当 tab-2 的消息容器中不包含 "Hello from tab-1"

---

## TC-A06-E2E-003: Tab 关闭后自动切换到邻近 Tab

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | 关闭 Tab |

**Given** UIModeView 有 3 个标签页, 当前活跃的是 tab-2 (中间的标签页)  
**When** 点击 tab-2 的 "×" 关闭按钮  
**Then**
- **PASS** 当 tab-2 的标签按钮消失
- **PASS** 当自动切换到 tab-1 或 tab-3 (邻近标签页)
- **PASS** 当切换后消息区域正确显示目标 tab 的消息

---

## TC-A06-E2E-004: 关闭最后一个 Tab 时自动创建新 Tab

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | edge case — 空 Tab 保护 |

**Given** UIModeView 只有 1 个标签页  
**When** 点击该标签页的 "×" 关闭按钮  
**Then**
- **PASS** 当标签栏中依然有 1 个标签按钮 (自动创建新 tab)
- **PASS** 当新 tab 显示为初始状态 (无消息, "New Chat" 标题)
- **PASS** 当可以正常在新 tab 中输入和发送消息

---

## TC-A06-E2E-005: 在 AI 回复中切换到其他 Tab, 后台 Tab 继续接收

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | 并发处理 |

**Given** tab-1 正在接收 AI 回复 (流式输出进行中)  
**When**
1. 切换到 tab-2 (tab-1 变为后台)
2. 等待 5 秒
3. 切换回 tab-1

**Then**
- **PASS** 当 tab-1 的 AI 回复内容在后台期间已累积渲染 (不是从空白重新开始)
- **PASS** 当 tab-2 的交互不受影响

---

## TC-A06-E2E-006: 模式切换 (UI→CLI→UI) 后 Tab 保持

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F1 — 跨模式会话保持 |

**Given** UIModeView 有 2 个标签页 tab-1 和 tab-2, 各自有独立消息  
**When**
1. 点击 "CLI" 按钮切换到 TerminalView
2. 点击 "UI" 按钮切换回 UIModeView

**Then**
- **PASS** 当回到 UIModeView 后, 标签栏仍有 tab-1 和 tab-2 两个按钮
- **PASS** 当 tab-1 和 tab-2 的消息历史完整保留
- **PASS** 当每个 tab 的 SDK session 仍在运行 (可以继续输入消息)

---

## TC-A06-E2E-007: 修改 cwd 后 Tab 正常工作

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | cwd 修改 |

**Given** UIModeView 中 tab-1 的 cwd 是 /vault/project-a  
**When**
1. 点击 cwd 按钮, 修改 tab-1 的 cwd 为 /vault/project-b
2. tab-1 被重启 (SDK session 重建)

**Then**
- **PASS** 当 tab-1 重启后可以正常发送消息和接收回复
- **PASS** 当新的 SDK session 在工作目录 /vault/project-b 下运行

---

## TC-A06-VIS-001: 标签栏样式正确

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P1 |
| 关联功能 | visual — tab 渲染 |

**Given** UIModeView 中有 3 个标签页  
**When** 截取 UIModeView 完整界面的屏幕截图  
**Then** 与基线对比, **PASS** 当:
- 标签栏在界面顶部
- 每个标签按钮有正确的文本, active 标签有高亮样式
- "+" 按钮存在
- cwd 按钮存在
- CLI 切换按钮存在

---

## TC-A06-VIS-002: Tab 切换无内容闪烁

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P1 |
| 关联功能 | visual — 切换流畅 |

**Given** tab-1 有完整的对话历史 (用户消息 + AI 回复)  
**When** 切换到 tab-2 再切回 tab-1  
**Then** 截取 tab-1 的消息区域截图, **PASS** 当内容与切换前完全一致 (无渲染闪烁、文字丢失)
