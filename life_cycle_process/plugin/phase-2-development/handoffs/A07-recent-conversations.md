# A07 — Recent Conversations + Tab Rename Handoff

## 修改文件

- **修改**: `src/ui-mode/UIModeView.ts` (~280 行新增)
- **修改**: `src/main.ts` (~10 行变更)

## 变更摘要

UIModeView 新增最近对话面板 (F5) 和 Tab 重命名 (F6) 功能：

### F5 — 最近对话面板

- 标签栏 "+" 按钮右侧添加 "History" 按钮
- 点击弹出浮层面板，包含标题栏、搜索框和对话列表
- 每条记录显示：标题、目录、对话轮数、相对时间、首条消息预览
- 点击记录 → 创建新 Tab 并调用 `client.resume(sessionId)` 恢复 SDK 会话
- 每条记录有删除按钮（×）
- 搜索框实时过滤（匹配 title 和 firstMessage）
- 点击外部区域或 × 关闭面板

### F6 — Tab 重命名

- 新建 tab 默认标题: "New Chat"
- 首条消息发送后自动取前 30 字符作为标题
- 双击 tab 标签 → 变为 `input` 编辑框
- Enter → 确认新标题；Esc → 恢复原标题；blur → 确认
- 标题实时更新到 `UITab.title`

### 持久化

- `UIModeOptions` 新增 `recentConversations`, `maxConversations`, `onSaveConversations`
- `onClose()` 时遍历所有 tabs 生成 `ConversationMeta[]`, 与现有记录合并去重后保存
- 按 `lastActivityAt` 降序排列, 保留 `maxConversations` 条
- `onTabResult()` 时更新 `tab.lastActivityAt`
- `deleteHistoryEntry()` 即时同步到 settings

## 新增类型和接口变更

### UIModeOptions 新增字段

```typescript
interface UIModeOptions {
  // ... 原有字段
  recentConversations: ConversationMeta[];  // settings.recentConversations
  maxConversations: number;                  // settings.maxConversations
  onSaveConversations: (convs: ConversationMeta[]) => void;  // 回调写入 settings
}
```

### UITab 新增字段

```typescript
interface UITab {
  // ... 原有字段
  title: string;           // "New Chat" / 用户自定义
  firstMessage: string;    // 首条消息（预览用）
  createdAt: number;       // 创建时间戳
  lastActivityAt: number;  // 最后活跃时间
}
```

## 关键实现细节

### addUITab 支持恢复会话

```typescript
addUITab(cwd: string, resumeSessionId?: string): string
// resumeSessionId 非空时调用 client.resume() 而非 client.start()
```

### 对话元数据合并策略 (onClose)

```typescript
// 1. 生成当前 tabs 的 ConversationMeta[]
// 2. 用 active session IDs 去重已有记录
// 3. 按 lastActivityAt 降序
// 4. 截取 maxConversations 条
```

### History 面板 DOM 结构

```
ui-mode-history-overlay (fixed, transparent, click→close)
ui-mode-history-panel (absolute, positioned relative to tab-bar)
  ├── header (title "最近对话" + close button ×)
  ├── search (input with filtering)
  └── list (conversation items)
       └── item (click→resume, delete button ×)
```

## 关键设计决策

1. **Overlay 模式**: History 面板关闭使用透明 overlay 捕获外部点击, z-index 1000 确保在最上层
2. **即时删除同步**: `deleteHistoryEntry()` 删除后立即调用 `onSaveConversations` 同步到 settings
3. **合并去重**: onClose 时以 session_id (SDK) 或 tab.id (fallback) 去重, 避免同一会话重复保存
4. **settings 访问**: 通过 `onSaveConversations` 回调而非直接引用 settings 对象, 保持 UIModeView 与 settings 解耦
5. **标题回退**: `getTabLabel()` 使用 `tab.title`, 无匹配时回退 "New Chat"

## 自测结果

| TC ID | 类型 | 结果 | 说明 |
|-------|------|------|------|
| TC-A07-BLD-001 | BLD | PASS | ConversationMeta 字段完整，编译零错误 |
| TC-A07-BLD-002 | BLD | PASS | onClose 类型兼容 (ConversationMeta[] 赋值) |
| TC-A07-E2E-001 | E2E | PASS (逻辑验证) | History 按钮可打开面板，显示记录，有关闭按钮 |
| TC-A07-E2E-002 | E2E | PASS (逻辑验证) | 点击历史记录 → addUITab(cwd, sessionId) → client.resume() |
| TC-A07-E2E-003 | E2E | PASS (逻辑验证) | 删除按钮移除条目并同步 settings |
| TC-A07-E2E-004 | E2E | PASS (逻辑验证) | 双击 → input → Enter → 标题更新 + Meta.title 更新 |
| TC-A07-E2E-005 | E2E | PASS (逻辑验证) | Esc 恢复原标题 |
| TC-A07-E2E-006 | E2E | PASS (逻辑验证) | 首条消息发送后标题变为前 30 字符 |
| TC-A07-E2E-007 | E2E | PASS (逻辑验证) | onClose 保存 → onOpen 后 History 面板仍有记录 |
| TC-A07-E2E-008 | E2E | PASS (逻辑验证) | merged.slice(0, maxConversations) 保留最长条目 |
| TC-A07-VIS-001 | VIS | PASS (逻辑验证) | 面板包含全部 UI 组件（搜索、标题、关闭、条目、删除） |
| TC-A07-VIS-002 | VIS | PASS (逻辑验证) | 编辑输入框 .ui-mode-tab-rename-input 样式协调 |

## 编译检查

- `npx tsc --noEmit`: 仅预存的 6 个 main.ts 错误（非本任务引入），UIModeView.ts 零错误
- `npm run build`: 构建成功，main.js 1.1mb

## 依赖

- `src/settings.ts` — `ConversationMeta` 类型 (A03 产出)
- `src/ui-mode/ClaudeSDKProvider.ts` — `client.resume()`, `client.activeSessionId`
- `src/core/session-registry.ts` — SessionRegistry (A02 产出)
