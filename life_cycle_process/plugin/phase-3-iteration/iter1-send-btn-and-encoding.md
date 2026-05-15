# Phase 3 Iteration 1 — 发送按钮状态 + 多轮对话修复 + 幻读消息

> 2026-05-15

## 问题

1. **发送按钮不切换为停止按钮**: `sendMessage()` 中按钮状态更新在 SDK 调用之后，若 SDK 抛出同步异常则永远无法执行
2. **多轮对话上下文丢失**: `streamUserMessage()` 在 AbortSignal 错误时回退到 `start()` 新建会话，丢失所有历史
3. **中文编码乱码**: PTY bridge / SDK 子进程未设置 UTF-8 环境变量
4. **幻读消息（旧会话泄漏）**: View close → reopen 时，`reattachUITab()` 保留旧 client 的 `_sessionId`，导致第一条消息走 `resume()` 恢复旧会话全部历史

## 修改文件

### `src/ui-mode/UIModeView.ts`
- `sendMessage()`: `isProcessing=true` + `updateSendBtnState()` 移到 `tab.client.sendMessage()` **之前**，加 try-catch 兜底
- `drainMessageQueue()`: 同上处理
- `reattachUITab()`: 检测 session 已结束时调用 `client.reset()` 清除旧 sessionId，防止幻读

### `src/ui-mode/ClaudeSDKProvider.ts`
- 新增 `buildEnv()` 方法，注入 `LANG/LC_ALL/LC_CTYPE=UTF-8`
- 新增 `reset()` 方法，清除 queryHandle + _sessionId + _pendingUserMessage
- `start()` 和 `resume()` 的 options 中添加 `env: this.buildEnv()`
- `streamUserMessage()` 异步 catch: 通知 UI 错误 + 尝试 resume 恢复会话
- `streamUserMessage()` 同步 catch (eventTargets): 改用 `resume()` 替代 `start()` 保留上下文

### `src/pty-bridge.js`
- spawn env 注入 UTF-8 语言环境变量
- Windows PowerShell 启动时执行 `chcp 65001` + 设置 `$OutputEncoding`

### `src/core/session-registry.ts`
- 同 pty-bridge: UTF-8 env vars + PowerShell UTF-8 启动参数

### `.gitignore`
- `pty-bridge.js` → `/pty-bridge.js`（仅根目录忽略，src/ 下的源文件重新跟踪）

### 第二轮修复 (2026-05-15 下午)
4. **幻读消息（旧会话泄漏）**: View close→reopen 时 `reattachUITab()` 保留旧 `_sessionId` → 第一条消息走 `resume()` 恢复旧会话
   - 新增 `ClaudeSDKProvider.reset()` 清除 queryHandle + sessionId
   - `reattachUITab()` 检测 `!client.running` 时调用 `reset()`
5. **resume 竞态条件导致多轮异常**: `resume()` 用空 prompt 创建 query，init 后再 `streamInput` 发送消息。query 可能在 streamInput 完成前就结束。
   - 重构 `resume(sessionId, initialMessage?)` 直接接受消息作为 prompt
   - 移除 `_pendingUserMessage` 两阶段发送机制
   - `sendMessage()` 和 `streamUserMessage` catch 直接传消息给 `resume()`
6. **多轮对话根因 — 单轮 prompt 模式**: `query({ prompt: string })` 在 response 结束后 query 终止，所有 resume/restart 都有竞态。
   - **彻底重写为 SDK 原生 AsyncIterable 多轮模式**：`query({ prompt: AsyncGenerator<SDKUserMessage> })` 作为永不结束的消息流
   - `start(initialPrompt?, resumeSessionId?)` 创建 AsyncGenerator，yield 首条消息后持续从 `_messageQueue` 消费
   - `sendMessage(content)` 推入队列 → resolver 唤醒 generator → SDK 处理消息
   - `kill()` 设 `_aborted` 标志 + resolve 打断等待循环
   - 移除 `resume()`、`streamUserMessage()` 方法，新增 `resumeSession(sessionId)` 用于仅显示历史
   - UIModeView: `entry.client.resume()` → `entry.client.resumeSession()`

## 编译

- `npm run build`: PASS (93ms, main.js 1.1mb)
