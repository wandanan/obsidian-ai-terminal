# TC-A02: ClaudeSDKProvider detach/reattach

> 对应任务: A02 — ClaudeSDKProvider detach/reattach

## 验证方式要求

| 验证方式 | 要求等级 | 工具/命令 | 说明 |
|----------|---------|-----------|------|
| 编译检查 | ✅ 必需 | `npx tsc --noEmit && npm run build` | 零类型错误 + 构建成功 |
| 浏览器交互测试 | ⚠️ 推荐 | — | 建议用 Playwright 验证 detach 后 SDK 不退出 |
| 视觉验证 | ⬜ 不需要 | — | 纯逻辑/类型变更，无 UI 变更 |

---

## TC-A02-BLD-001: detach() 和 reattach() 方法签名

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | detach/reattach 新增方法 |

**Given** `ClaudeSDKProvider` class 定义  
**When** 在测试代码中声明变量 `provider: ClaudeSDKProvider` 并依次调用 `provider.detach()` 和 `provider.reattach(callbacks)`  
**Then** TypeScript 编译器接受两个方法的调用签名, **PASS** 当且仅当 tsc 零错误

---

## TC-A02-BLD-002: reattach 参数类型兼容

| 属性 | 值 |
|------|-----|
| 验证类型 | BLD — 编译检查 |
| 优先级 | P0 |
| 关联功能 | ClaudeStreamCallbacks 类型 |

**Given** `ClaudeSDKProvider` 的 `reattach()` 方法接受 `ClaudeStreamCallbacks` 参数  
**When** 传入任意合法的 `ClaudeStreamCallbacks` 对象 (包含 `onInit`, `onStreamEvent`, `onAssistant`, `onToolResult`, `onPermissionDenied`, `onResult`, `onError`, `onExit`)  
**Then** 编译通过, **PASS** 当零类型错误

---

## TC-A02-LOG-001: detach 后 runLoop 继续运行, 消息不派发

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | detach 不销毁 session |

**Given**
- ClaudeSDKProvider 实例, 已 start(), runLoop 正在运行
- callbacks.onStreamEvent 是一个 spy/mock
- 有消息正在产生

**When**
1. `provider.detach()` — 解除回调绑定
2. SDK 产生一条 stream_event 消息 (通过 mock 注入)
3. runLoop dispatchMessage 被执行

**Then**
- **PASS** 当 spy.onStreamEvent 没有被调用 (detach 后不再派发)
- **PASS** 当 runLoop 没有抛出异常 (循环继续运行)
- **PASS** 当 `provider.running` 仍然为 true

---

## TC-A02-LOG-002: reattach 后消息派发恢复

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | reattach 重新绑定 |

**Given**
- 接上 TC-A02-LOG-001, provider 处于 detach 状态
- 新的 callbacks mock 准备就绪

**When**
1. `provider.reattach(newCallbacks)`
2. SDK 产生一条 stream_event 消息 (mock)

**Then**
- **PASS** 当 newCallbacks.onStreamEvent 被调用
- **PASS** 当 runLoop 保持运行, 未重启

---

## TC-A02-LOG-003: detach/reattach 后 sessionId 保持

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | session 状态保持 |

**Given** provider 已初始化并获得 session_id = "sess-abc-123"  
**When**
1. `provider.detach()`
2. `const sid1 = provider.activeSessionId`
3. `provider.reattach(callbacks)`
4. `const sid2 = provider.activeSessionId`

**Then** `sid1 === "sess-abc-123"` 且 `sid2 === "sess-abc-123"`, **PASS** 当 sessionId 在 detach/reattach 前后保持不变

---

## TC-A02-LOG-004: detach 后 dispose 仍能正常销毁

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | dispose 在 detach 后工作 |

**Given** provider 已 detach, queryHandle 仍在运行  
**When** `provider.dispose()` (或 `provider.kill()`) 被调用  
**Then**
- queryHandle.close() 被调用, `this.queryHandle === null`
- `provider.running === false`
- **PASS** 当 dispose 正常执行, 无异常

---

## TC-A02-LOG-005: detach 后 pendingApproval 状态处理

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P1 |
| 关联功能 | 权限审批悬空处理 |

**Given** provider 正在等待用户权限审批 (pendingApproval 不为 null)  
**When** `provider.detach()` 被调用  
**Then**
- **PASS** pendingApproval 被清空 (防止悬空 Promise)
- **PASS** 不会造成未捕获的异常或内存泄漏

---

## TC-A02-LOG-006: 未 start 时调用 detach 不抛异常

| 属性 | 值 |
|------|-----|
| 验证类型 | LOG — 逻辑/单元测试 |
| 优先级 | P0 |
| 关联功能 | error state — 空状态安全 |

**Given** 新建的 ClaudeSDKProvider 实例, 未调用 `start()` 或 `resume()`  
**When** `provider.detach()` 被调用  
**Then** 不抛异常, **PASS** 当代码正常执行
