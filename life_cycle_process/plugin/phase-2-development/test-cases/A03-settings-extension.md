# TC-A03: Settings Extension

> 对应任务: A03 — Settings 扩展

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ⬜ 不需要 | — | 纯配置/类型变更 |
| 视觉验证 | ⬜ 不需要 | — | 纯配置/类型变更 |

---

## TC-A03-BLD-001: AIPluginSettings 新增字段类型检查

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | terminalCwd, uiCwd, recentConversations, maxConversations |

**Given** `AIPluginSettings` 接口定义  
**When** 创建包含所有新增字段的 settings 对象: `{ terminalCwd: "/path", uiCwd: "/path", recentConversations: [...], maxConversations: 50 }`  
**Then** TypeScript 编译器接受这些字段, **PASS** 当且仅当 tsc 零错误

---

## TC-A03-BLD-002: ConversationMeta 类型定义

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | ConversationMeta 接口 |

**Given** `ConversationMeta` 接口定义  
**When** 创建完整类型对象: `{ id, title, cwd, firstMessage, createdAt, lastActivityAt, turnCount }`  
**Then** 编译通过, **PASS** 当零类型错误

---

## TC-A03-BLD-003: DEFAULT_SETTINGS 包含默认值

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | 默认配置 |

**Given** `DEFAULT_SETTINGS` 导出常量  
**When** 类型检查并读取 `DEFAULT_SETTINGS.terminalCwd`, `.uiCwd`, `.recentConversations`, `.maxConversations`  
**Then**
- **PASS** 当 terminalCwd 类型为 string
- **PASS** 当 uiCwd 类型为 string
- **PASS** 当 recentConversations 类型为数组
- **PASS** 当 maxConversations 类型为 number 且默认值 === 50

---

## TC-A03-LOG-001: saveData/loadData 序列化扩展字段

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | 持久化 (data.json) |

**Given** `DEFAULT_SETTINGS` 包含 `recentConversations: []` 和 `terminalCwd: ""`, `uiCwd: ""`  
**When** 构造完整的 settings 对象, 通过 `JSON.stringify/parse` 模拟 data.json 的序列化/反序列化  
**Then**
- **PASS** 当 roundtrip 后 `terminalCwd` 值不变
- **PASS** 当 roundtrip 后 `uiCwd` 值不变
- **PASS** 当 roundtrip 后 `recentConversations` 数组完整, 每个 ConversationMeta 字段不丢失

---

## TC-A03-LOG-002: 空字符串 cwd 被正确处理

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P1 |
| 关联功能 | edge case — 空路径 |

**Given** `settings.terminalCwd = ""` (默认值)  
**When** 主逻辑读取并使用 terminalCwd  
**Then** 空字符串应被解释为 "使用 vault 根目录", **PASS** 当调用方正确处理空字符串 (例如 `cwd || getVaultPath()`)

---

## TC-A03-LOG-003: recentConversations 数量上限截断

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P1 |
| 关联功能 | maxConversations 上限控制 |

**Given** `settings.maxConversations = 3`, `recentConversations` 已有 3 条记录  
**When** 尝试新增第 4 条记录  
**Then** 最旧 (lastActivityAt 最小) 的 1 条被移除, 数组保持 3 条, **PASS** 当数组长度 === 3

---

## TC-A03-LOG-004: 保存 settings 后 reload 数据一致

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | error state — 数据一致 |

**Given** 插件实例加载 settings: `{ defaultMode: "terminal", preferredTool: "claude", terminalCwd: "", uiCwd: "", recentConversations: [], maxConversations: 50 }`  
**When** 用户通过 setting tab 修改 uiCwd 为 "/vault/projects/ai", 然后保存, 再重新加载插件  
**Then** `settings.uiCwd === "/vault/projects/ai"`, **PASS** 当 reload 后值不丢失
