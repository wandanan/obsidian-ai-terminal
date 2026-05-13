# TC-A07: Recent Conversations + Tab Rename

> 对应任务: A07 — 最近对话 + Tab 重命名

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ✅ 必需 | Playwright + run-e2e-interactions.py | 验证历史面板和重命名交互 |
| 视觉验证 | ✅ 必需 | visual_test.py | 验证历史面板 UI 渲染 |

---

## TC-A07-BLD-001: ConversationMeta 字段完整性

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | ConversationMeta 类型 |

**Given** `ConversationMeta` 接口 (定义在 settings.ts 或 types 中)  
**When** 创建包含 `id`, `title`, `cwd`, `firstMessage`, `createdAt`, `lastActivityAt`, `turnCount` 的对象并赋值  
**Then** TypeScript 编译通过, **PASS** 当 tsc 零错误

---

## TC-A07-BLD-002: onClose 持久化逻辑类型兼容

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | 持久化写入 |

**Given** UIModeView 的 `onClose()` 方法中, 遍历 tabs 生成 `ConversationMeta[]` 并写入 `settings.recentConversations`  
**When** 编译 UIModeView 的 onClose 实现  
**Then** **PASS** 当类型兼容 (ConversationMeta[] 赋值给 AIPluginSettings.recentConversations)

---

## TC-A07-E2E-001: 最近对话面板可打开并显示历史

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F5 — 最近对话列表 |

**Given** 用户已完成 3 次独立对话 (分别在不同时间、不同 cwd)  
**When** 点击 UIModeView 标签栏的 "History" 按钮  
**Then**
- **PASS** 当最近对话面板打开
- **PASS** 当面板中显示 3 条对话记录
- **PASS** 当每条记录显示: 标题、cwd、对话轮数、最后活跃时间
- **PASS** 当面板可关闭 (点击 × 或点击外部)

---

## TC-A07-E2E-002: 点击历史对话恢复会话

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F5 — 恢复对话 |

**Given** 最近对话面板中有一条历史对话记录 "project-analysis" (sessionId = "sess-xyz")  
**When** 点击该条记录  
**Then**
- **PASS** 当创建一个新的 UI 标签页
- **PASS** 当新标签页调用 `client.resume("sess-xyz")`
- **PASS** 当消息容器中逐步渲染历史消息 (通过 includePartialMessages)
- **PASS** 当可以在恢复的对话中继续输入新消息

---

## TC-A07-E2E-003: 删除历史对话条目

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | F5 — 删除历史 |

**Given** 最近对话面板中有 2 条历史记录  
**When** 点击第 1 条记录的删除按钮  
**Then**
- **PASS** 当第 1 条记录从面板中消失
- **PASS** 当第 2 条记录仍然存在
- **PASS** 当 `settings.recentConversations` 长度从 2 变为 1

---

## TC-A07-E2E-004: 双击 Tab 标签重命名

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F6 — Tab 重命名 |

**Given** UIModeView 中有一个标签页, 默认标题为 "New Chat"  
**When**
1. 双击标签页的标签文本
2. 标签变为可编辑输入框
3. 输入 "My Project Chat"
4. 按 Enter 键

**Then**
- **PASS** 当标签文本变为 "My Project Chat"
- **PASS** 当 `ConversationMeta.title` 更新为 "My Project Chat"
- **PASS** 当再次双击时打开编辑状态, 显示当前标题

---

## TC-A07-E2E-005: Tab 重命名按 Esc 取消

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | F6 — 取消重命名 |

**Given** Tab 标签标题为 "Original Title"  
**When**
1. 双击进入编辑状态
2. 输入框内容改为 "Changed Title"
3. 按 Esc 键

**Then**
- **PASS** 当标签文本恢复为 "Original Title"
- **PASS** 当 `ConversationMeta.title` 未改变

---

## TC-A07-E2E-006: 发送首条消息后自动更新 Tab 标题

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | F6 — 自动标题 |

**Given** 新建的 UI 标签页, 标题为 "New Chat"  
**When** 用户发送首条消息 "帮我分析这个项目的结构"  
**Then**
- **PASS** 当发送消息后, Tab 标题从 "New Chat" 变为消息的前 30 个字符 ("帮我分析这个项目的结构")
- **PASS** 当标题截取不超过 30 个字符

---

## TC-A07-E2E-007: 关闭 UI 再打开后最近对话持久化

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P0 |
| 关联功能 | F5 — 持久化恢复 |

**Given**
- UIModeView 中有 2 个标签页, 各完成至少 1 轮对话
- settings.recentConversations 保存了 2 条记录

**When**
1. 关闭 UI 视图 (leaf 关闭)
2. 重新打开 UI 视图

**Then**
- **PASS** 当 "History" 面板中依然显示 2 条历史记录
- **PASS** 当记录的 title、cwd、turnCount 等字段与关闭前一致

---

## TC-A07-E2E-008: 最大历史数限制

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E — 浏览器交互测试 |
| 优先级 | P1 |
| 关联功能 | edge case — 数量限制 |

**Given** `settings.maxConversations = 3`, `recentConversations` 已有 3 条记录  
**When** 完成第 4 个独立对话 (触发 onClose 写入)  
**Then**
- **PASS** 当 `recentConversations.length <= 3`
- **PASS** 当最旧 (lastActivityAt 最小) 的记录被移除

---

## TC-A07-VIS-001: 最近对话面板渲染

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P1 |
| 关联功能 | visual — 面板外观 |

**Given** 最近对话面板已打开, 包含 3 条对话记录  
**When** 截取最近对话面板的屏幕截图  
**Then** 与基线对比, **PASS** 当:
- 面板标题 "最近对话" 正确显示
- 每条记录正确显示: 标题、cwd、轮数、时间
- 搜索框存在
- 关闭按钮存在
- 删除按钮在每个条目右侧

---

## TC-A07-VIS-002: Tab 编辑状态视觉样式

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS — 视觉验证 |
| 优先级 | P2 |
| 关联功能 | visual — 编辑输入框 |

**Given** 双击 Tab 标签进入重命名编辑状态  
**When** 截取编辑状态的屏幕截图  
**Then** **PASS** 当编辑输入框样式 (边框、背景、字体) 与其他 UI 风格协调, 无错位
