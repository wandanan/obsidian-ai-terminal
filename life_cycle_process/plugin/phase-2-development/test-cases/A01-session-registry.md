# TC-A01: SessionRegistry Core

> 对应任务: A01 — SessionRegistry 核心

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ⬜ 不需要 | — | 纯逻辑/类型, 无 UI |
| 视觉验证 | ⬜ 不需要 | — | 纯逻辑/类型, 无 UI |

---

## TC-A01-BLD-001: SessionRegistry 单例模式

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | createTerminal / createUI / getInstance |

**Given** 空的项目中没有 SessionRegistry 实例  
**When** 多次调用 `SessionRegistry.getInstance()`  
**Then** 返回同一个引用 (单例), **PASS** 当且仅当 `getInstance() === getInstance()` 为 true 且 `tsc --noEmit` 无类型错误

---

## TC-A01-BLD-002: SessionEntry 类型定义完整性

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | TerminalSessionEntry / UISessionEntry 类型 |

**Given** SessionRegistry 类型定义文件  
**When** 在测试代码中创建 `TerminalSessionEntry` 和 `UISessionEntry` 对象  
**Then** TypeScript 编译器接受所有必需字段 (**id**, **type**, **cwd**, **session/client**, **createdAt**, **lastActivityAt**), **PASS** 当且仅当 tsc 零错误

---

## TC-A01-BLD-003: API 签名完整性

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | SessionRegistry 全部 API 方法 |

**Given** `SessionRegistry` class 定义  
**When** 编译包含以下所有方法调用的测试代码: `createTerminal()`, `createUI()`, `detach()`, `getEntry()`, `dispose()`, `disposeAll()`, `list()`, `getLastActiveEntryId()`, `exportMetaList()`, `importMetaList()`  
**Then** 所有方法的签名 (参数类型、返回类型) 通过类型检查, **PASS** 当且仅当 tsc 零错误

---

## TC-A01-LOG-001: createTerminal → list → detach → dispose 完整生命周期

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | Session 生命周期管理 |

**Given** 一个空的 SessionRegistry 实例  
**When**
1. `registry.createTerminal("tab-1", "/vault/project", "/plugin", 80, 24)` — 创建终端 session
2. `registry.list("terminal")` 返回 1 条记录
3. `registry.detach("tab-1")` — 解除绑定
4. `registry.dispose("tab-1")` — 销毁
5. `registry.list("terminal")` 返回 0 条记录

**Then** 
- 步骤 2: **PASS** 当 list 返回长度 === 1
- 步骤 3: **PASS** 当 detach 不抛异常 (session 未被销毁)
- 步骤 4: **PASS** 当 dispose 后 session 实例被销毁
- 步骤 5: **PASS** 当 list 返回长度 === 0

---

## TC-A01-LOG-002: getEntry 返回正确的 Session 引用

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | getEntry, detach/attach 模式 |

**Given** registry 中已有一个 UI session "ui-1" 和一个终端 session "tab-1"  
**When**
1. `const entry = registry.getEntry("ui-1")`
2. `entry.type` 确认
3. `registry.detach("ui-1")`
4. `const detached = registry.getEntry("ui-1")`

**Then**
- 步骤 1-2: **PASS** 当 entry 不为 undefined 且 entry.type === "ui"
- 步骤 4: **PASS** 当 detached 不为 undefined (detach 后仍可通过 getEntry 获取)

---

## TC-A01-LOG-003: disposeAll 清除所有 Session

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | disposeAll, 插件卸载清理 |

**Given** registry 中有 3 个终端 session 和 2 个 UI session  
**When** `registry.disposeAll()` 被调用  
**Then** `registry.list("terminal").length === 0` 且 `registry.list("ui").length === 0`, **PASS** 当且仅当全部清除 (Map 清空)

---

## TC-A01-LOG-004: exportMetaList / importMetaList 可序列化

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | 持久化元数据 |

**Given** registry 中有 1 个 terminal session 和 1 个 UI session  
**When**
1. `const meta = registry.exportMetaList()` — 导出
2. `JSON.parse(JSON.stringify(meta))` — 模拟序列化/反序列化
3. 清空 registry 后调用 `registry.importMetaList(meta)`

**Then**
- 步骤 1: **PASS** 当 meta 包含 2 条 SessionMeta 记录, 每条包含 id/type/cwd/sessionId/createdAt/lastActivityAt/title
- 步骤 2: **PASS** 当 JSON roundtrip 不丢字段
- 步骤 3: **PASS** 当 `registry.list().length === 2` (元数据恢复, session 实例为 null)

---

## TC-A01-LOG-005: 超出 Session 上限时 LRU 淘汰

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P1 |
| 关联功能 | 资源保护, 最大 Session 数 |

**Given** `registry.setMaxSessions(2)` (终端最多 2 个)  
**When**
1. `registry.createTerminal("tab-1", ...)` — session A
2. `registry.createTerminal("tab-2", ...)` — session B (仍在限额内)
3. `registry.createTerminal("tab-3", ...)` — session C (超出限额)

**Then**
- **PASS** 当 tab-3 创建成功, 但最旧的已 detach session 被自动 dispose (如果 detach 过)
- 如果所有 session 都 alive, **PASS** 当 tab-3 创建成功且限额暂时放宽 (或根据策略处理)

---

## TC-A01-LOG-006: dispose 不存在的 id 不抛异常

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | error state |

**Given** 空 registry  
**When** `registry.dispose("non-existent-id")`  
**Then** 不抛任何异常, **PASS** 当代码正常执行无 throw

---

## TC-A01-LOG-007: detach 后再 getEntry 确认 session 仍在

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | detach 不销毁 |

**Given** registry 中有一个 UI session "ui-1", `client` 为 mock  
**When**
1. `registry.detach("ui-1")`
2. `const entry = registry.getEntry("ui-1")`

**Then** entry 不为 undefined, 且 entry 的 `client` 引用与创建时的 client 是同一个对象, **PASS** 当引用不变 (证明 session 未被销毁)
