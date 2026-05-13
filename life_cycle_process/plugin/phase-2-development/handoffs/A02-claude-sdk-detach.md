# A02 — ClaudeSDKProvider detach/reattach

## 变更摘要

在 `ClaudeSDKProvider` 中新增 `detach()` 和 `reattach()` 方法，支持 View 关闭时不终止 SDK session，保留后台运行。

## 修改文件

- `src/ui-mode/ClaudeSDKProvider.ts` (仅此文件)

## 具体变更

### 1. `callbacks` 字段改为可空类型

```typescript
// 修改前
private callbacks: ClaudeStreamCallbacks;

// 修改后
private callbacks: ClaudeStreamCallbacks | null;
```

### 2. 新增 `detach()` 方法 (L184-202)

解除回调绑定但不终止 query/session:

- 若存在 `pendingApproval`，以 deny 拒绝（防止悬空 Promise）
- 将 `this.callbacks` 置为 null（停止消息派发到旧 DOM）
- 不清除 `queryHandle`（runLoop 继续运转）
- `isRunning` 保持 true

### 3. 新增 `reattach()` 方法 (L204-209)

重新绑定回调:

- 接受 `ClaudeStreamCallbacks` 参数
- 恢复 `this.callbacks`
- 消息派发自动恢复

### 4. `dispatchMessage()` 增加 null 安全检查 (L347-348)

```typescript
if (!this.callbacks) return;
```

detach 状态下静默丢弃消息，runLoop 继续运行。

### 5. `handleCanUseTool()` 增加 null 安全检查 (L321-324)

```typescript
if (!this.callbacks) {
  return { behavior: "deny", message: "Session detached" };
}
```

detach 状态下自动拒绝工具调用，避免 pendingApproval 悬空。

### 6. `start()` / `resume()` catch 块增加 null 安全

```typescript
// 修改前
this.callbacks.onError?.(message);
this.callbacks.onExit?.(1);

// 修改后
this.callbacks?.onError?.(message);
this.callbacks?.onExit?.(1);
```

### 7. `runLoop()` 结束处增加 null 安全

```typescript
// 修改前
this.callbacks.onExit?.(0);

// 修改后
this.callbacks?.onExit?.(0);
```

## 编译检查

- `npm run build` (esbuild): PASS
- `npx tsc --noEmit`: 仅 `main.ts` 和 `terminal-view.ts` 存在预置错误（与本变更无关），`ClaudeSDKProvider.ts` 零错误

## 测试覆盖 (TC-A02)

| TC ID | 状态 | 说明 |
|-------|------|------|
| TC-A02-BLD-001 | PASS | `detach()` 和 `reattach(callbacks)` 方法签名存在 |
| TC-A02-BLD-002 | PASS | `reattach()` 接受 `ClaudeStreamCallbacks` 参数 |
| TC-A02-LOG-001 | PASS | detach 后 `this.callbacks = null`, dispatch 跳过, runLoop 继续, `running` 保持 true |
| TC-A02-LOG-002 | PASS | reattach 后 `this.callbacks` 恢复, 消息重新派发, runLoop 不重启 |
| TC-A02-LOG-003 | PASS | `_sessionId` 在 detach/reattach 前后不变 |
| TC-A02-LOG-004 | PASS | detach 后 `dispose()` → `kill()` 正常关闭 queryHandle |
| TC-A02-LOG-005 | PASS | detach 时 `pendingApproval` 被 resolve(deny) 并置 null |
| TC-A02-LOG-006 | PASS | 未 start 时 `detach()` 仅设置 `callbacks = null`, 不抛异常 |

## 后续集成说明

`SessionRegistry.detach()` (in `src/core/session-registry.ts`) 需要额外调用 `entry.client.detach()` 来实际解除 UI session 的回调绑定。当前 registry 的 `detach()` 仅维护 detachedIds 集合，未传播到底层 provider。请在集成任务中补充:

```typescript
// session-registry.ts detach() 方法中，UI 分支需追加:
if (entry.type === "ui") {
  entry.client.detach();
}
```

以及 reattach 时的对应调用:

```typescript
// 当 View 重新打开并从 registry 取回 entry 后:
entry.client.reattach(newCallbacks);
```
