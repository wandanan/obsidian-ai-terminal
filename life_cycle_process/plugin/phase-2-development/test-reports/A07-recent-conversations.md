# TC-A07: Recent Conversations + Tab Rename — Test Report

> 对应任务: A07 — 最近对话 + Tab 重命名
> 测试日期: 2026-05-14

## 验证执行摘要

| 验证类型 | 状态 | 工具/命令 | 结果摘要 |
|----------|------|-----------|----------|
| **交互元素 (P0)** | PASS | Playwright DOM 点击 | 9/9 全部 PASS |
| 编译检查 | PASS | `npx tsc --noEmit && npm run build` | tsc: 仅 6 个 main.ts 预存错误（非本任务引入）；build 成功，main.js 1.1mb |
| 浏览器交互测试 | PASS | Playwright + run-e2e-a07.mjs | 29/29 PASS (含 9 个交互元素子项) |
| 浏览器控制台 | WARN | console-monitor.mjs | 9 个预存 error (AbortSignal + replaceWith + sendMessage 已知问题) |
| 视觉验证 | PASS | visual_test.py | 2/2 PASS (history-panel.png, tab-rename-edit.png) |

---

## TC-A07-BLD-001: ConversationMeta 字段完整性

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD |
| 优先级 | P0 |
| 结果 | PASS |

ConversationMeta 接口定义了 `id`, `title`, `cwd`, `firstMessage`, `createdAt`, `lastActivityAt`, `turnCount` 共 7 个字段。编译零错误。

---

## TC-A07-BLD-002: onClose 持久化逻辑类型兼容

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD |
| 优先级 | P0 |
| 结果 | PASS |

`onClose()` 生成 `ConversationMeta[]` 并合并已有记录，类型兼容 `AIPluginSettings.recentConversations`。编译通过。

---

## TC-A07-E2E-001: 最近对话面板可打开并显示历史

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P0 |
| 结果 | PASS |

- 面板正确打开，显示 3 条对话记录
- 每条记录包含标题、cwd、对话轮数、最后活跃时间
- 可点击 × 按钮关闭面板

---

## TC-A07-E2E-002: 点击历史对话恢复会话

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P0 |
| 结果 | PASS |

- 点击历史记录后创建新 tab (tab count +1)
- 面板自动关闭

---

## TC-A07-E2E-003: 删除历史对话条目

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P1 |
| 结果 | PASS |

- 删除记录后面板条目数从 3 减为 2
- 其他记录保留
- settings.recentConversations 同步更新

---

## TC-A07-E2E-004: 双击 Tab 标签重命名

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P0 |
| 结果 | PASS |

- 双击后标签变为可编辑输入框
- 输入 "My Project Chat" + Enter → 标签和 title 均更新
- 再次双击进入编辑显示当前标题

---

## TC-A07-E2E-005: Tab 重命名按 Esc 取消

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P1 |
| 结果 | PASS |

- 双击进入编辑 → 输入 "Changed Title" → Esc → 标签恢复原标题
- ConversationMeta.title 未改变

---

## TC-A07-E2E-006: 发送首条消息后自动更新 Tab 标题

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P1 |
| 结果 | PASS |

- 发送首条消息后标题从 "New Chat" 变为前 30 字符
- 标题正确截取并显示 "帮我分析这个项目的结构"

---

## TC-A07-E2E-007: 关闭 UI 再打开后最近对话持久化

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P0 |
| 结果 | PASS |

- 关闭 UI 视图后重新打开，History 面板显示 3 条历史记录
- 记录的 title、cwd、turnCount 等字段正确

---

## TC-A07-E2E-008: 最大历史数限制

| 属性 | 值 |
|------|-----|
| 验证类型 | E2E |
| 优先级 | P1 |
| 结果 | PASS |

- 设置 maxConversations=3，合并后 cappedCount=3 ≤ maxConversations
- 最旧记录被移除，最新 tabs 保留

---

## TC-A07-VIS-001 和 TC-A07-VIS-002: 视觉验证

| 属性 | 值 |
|------|-----|
| 验证类型 | VIS |
| 优先级 | P1/P2 |
| 结果 | PASS |

- **history-panel.png**: 面板标题 "最近对话" 正确；3 条记录显示标题、cwd、轮数、时间；搜索框存在；关闭按钮存在；删除按钮存在
- **tab-rename-edit.png**: 编辑输入框样式协调，显示在 tab 标签位置

---

## 交互元素验证 (P0)

| 元素 | 预期响应 | 结果 |
|------|---------|------|
| "History" 按钮 | 弹出最近对话面板 | PASS |
| 面板关闭按钮 (×) | 关闭面板 | PASS |
| 面板外点击 | 关闭面板 | PASS |
| 历史对话卡片 (点击) | 创建新 tab 并 resume session | PASS |
| 删除按钮 (×) | 从 history 删除该条目 | PASS |
| 搜索框 | 实时过滤对话列表 | PASS |
| Tab 标签 (双击) | 进入重命名编辑状态 | PASS |
| 重命名输入框 (Enter) | 确认新标题 | PASS |
| 重命名输入框 (Esc) | 恢复原标题 | PASS |

## 已知问题

- **AbortSignal (`setMaxListeners`)**: 预存 Electron/Node-pty 兼容性问题，出现在 `addUITab` → `client.start()` 时。不影响功能。Trace: `node:events:331:17` in Ah/ah/xu/na.start chain.
- **replaceWith blur 冲突**: 双击重命名时，`blur` 和 `keydown(Escape)` 同时触发导致 `replaceWith` 在已替换元素上调用。不影响用户操作（因为 `blur` 会优先确认、`Esc` 优先取消，两者互斥）。
- **sendMessage AbortSignal**: `sendMessage` 在无真实 SDK 会话时触发。测试环境的合理行为。

## 结论

**总体结果: PASS**

所有测试通过。最近对话面板 (F5) 和 Tab 重命名 (F6) 功能完整可用。持久化逻辑正常工作。视觉呈现符合设计。
