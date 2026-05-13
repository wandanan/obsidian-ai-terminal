# TC-A02: ClaudeSDKProvider detach/reattach — 验证报告

**判定: PASS**

---

## 验证执行摘要

| 验证类型 | 状态 | 工具/命令 | 结果摘要 |
|----------|------|-----------|----------|
| 编译检查 | [x] 已完成 | `npx tsc --noEmit && npm run build` | 0 errors in ClaudeSDKProvider.ts |
| 静态审查 | [x] 已完成 | 逐条对照 `src/ui-mode/ClaudeSDKProvider.ts` | 所有条件通过 |

---

## 逐项验证结果

### TC-A02-BLD-001: detach() 和 reattach() 方法签名

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `detach()` 在 line 188 定义，签名 `detach(): void`，无参数
- `reattach(callbacks: ClaudeStreamCallbacks)` 在 line 207 定义，签名正确
- tsc --noEmit 未在 ClaudeSDKProvider.ts 中报任何类型错误
- npm run build 构建成功

---

### TC-A02-BLD-002: reattach 参数类型兼容

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `reattach(callbacks: ClaudeStreamCallbacks)` 接受完整的 `ClaudeStreamCallbacks` 接口 (claude-types.ts line 134-143)
- 该接口包含: `onInit`, `onStreamEvent`, `onAssistant`, `onToolResult`, `onPermissionDenied`, `onResult`, `onError`, `onExit`

---

### TC-A02-LOG-001: detach 后 runLoop 继续运行, 消息不派发

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `detach()` line 199: `this.callbacks = null` — 回调被置 null
- `detach()` line 200: 注释明确 `isRunning 保持 true`，该属性未被修改
- `detach()` line 201: 注释明确 `queryHandle` 不被清除
- `dispatchMessage()` line 347-348: `if (!this.callbacks) return;` — callbacks 为 null 时静默 return，不调用任何回调
- `runLoop()` line 306-313: 仅依赖 `this.queryHandle` 进行迭代，不受 callbacks 影响，循环继续运行

---

### TC-A02-LOG-002: reattach 后消息派发恢复

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `reattach()` line 208: `this.callbacks = callbacks` — 绑定新回调
- `dispatchMessage()` line 348 检查通过后，消息正常派发到新 callbacks
- `runLoop` 未重新启动，保持原有循环

---

### TC-A02-LOG-003: detach/reattach 后 sessionId 保持

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `_sessionId` 仅在 `dispatchMessage` 的 `system/init` 消息处理时被设置 (line 352)
- `detach()` 不修改 `_sessionId`
- `reattach()` 不修改 `_sessionId`
- `activeSessionId` getter (line 49-51) 直接返回 `this._sessionId`

---

### TC-A02-LOG-004: detach 后 dispose 仍能正常销毁

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `dispose()` line 180-182: 调用 `this.kill()`
- `kill()` line 172-178: `if (this.queryHandle)` 检查通过 (detach 后 queryHandle 非 null)，执行 `this.queryHandle.close()` 和 `this.queryHandle = null`，设置 `this.isRunning = false`
- 执行后 `queryHandle === null`, `running === false`

---

### TC-A02-LOG-005: detach 后 pendingApproval 状态处理

| 项目 | 结果 |
|------|------|
| 优先级 | P1 |
| **判定** | **PASS** |

**验证依据:**
- `detach()` line 191-197:
  - 检测 `this.pendingApproval` 非 null
  - 执行 `resolve({ behavior: "deny", message: "Session detached — pending approval rejected" })`，阻止悬空 Promise
  - 设置 `this.pendingApproval = null`

---

### TC-A02-LOG-006: 未 start 时调用 detach 不抛异常

| 项目 | 结果 |
|------|------|
| 优先级 | P0 |
| **判定** | **PASS** |

**验证依据:**
- `detach()` (line 188-202) 无前置条件检查，无 throw 语句
- 仅执行 `pendingApproval` 空值检查和 `this.callbacks = null`
- 即使 `start()` 从未调用，`this.callbacks` 仍是构造函数中的初始值，不会为 `undefined` (从 constructor 传入)

---

## 关键字段验证清单

| 条件 | 通过 |
|------|------|
| `detach()` 后 `this.callbacks === null` | [x] 是 (line 199) |
| `detach()` 后 `this.queryHandle !== null` | [x] 是 (line 201 注释明确不清除) |
| `detach()` 后 `this.isRunning` 仍为 `true` | [x] 是 (line 200 注释明确保持) |
| `reattach()` 恢复 `this.callbacks` | [x] 是 (line 208) |
| `dispatchMessage` 在 `callbacks === null` 时 `return` early | [x] 是 (line 348) |
| `pendingApproval` 在 detach 时被清理并 `deny` | [x] 是 (line 191-197) |
| 未 start 时 detach 不抛异常 | [x] 是 (无 throw/前置条件) |

---

## 总结

所有 7 个测试用例均通过静态审查验证。TypeScript 编译 (tsc --noEmit) 在 `ClaudeSDKProvider.ts` 中零错误，生产构建 (npm run build) 成功。detach/reattach 逻辑满足所有设计约束：detach 后 callbacks 置 null 阻止消息派发但保留 queryHandle 和 isRunning 确保 runLoop 继续运转；reattach 正确恢复消息派发；pendingApproval 在 detach 时被安全清理。
