# Phase 3 Iteration 1 — 发送按钮状态 + 多轮对话修复

> 2026-05-15

## 问题

1. **发送按钮不切换为停止按钮**: `sendMessage()` 中按钮状态更新在 SDK 调用之后，若 SDK 抛出同步异常则永远无法执行
2. **多轮对话上下文丢失**: `streamUserMessage()` 在 AbortSignal 错误时回退到 `start()` 新建会话，丢失所有历史
3. **中文编码乱码**: PTY bridge / SDK 子进程未设置 UTF-8 环境变量

## 修改文件

### `src/ui-mode/UIModeView.ts`
- `sendMessage()`: `isProcessing=true` + `updateSendBtnState()` 移到 `tab.client.sendMessage()` **之前**，加 try-catch 兜底
- `drainMessageQueue()`: 同上处理

### `src/ui-mode/ClaudeSDKProvider.ts`
- 新增 `buildEnv()` 方法，注入 `LANG/LC_ALL/LC_CTYPE=UTF-8`
- `start()` 和 `resume()` 的 options 中添加 `env: this.buildEnv()`
- `streamUserMessage()` 异步 catch: 通知 UI 错误 + 尝试 resume 恢复会话
- `streamUserMessage()` 同步 catch (eventTargets): 改用 `resume()` 替代 `start()` 保留上下文

### `src/pty-bridge.js`
- spawn env 注入 UTF-8 语言环境变量
- Windows PowerShell 启动时执行 `chcp 65001` + 设置 `$OutputEncoding`

### `src/core/session-registry.ts`
- 同 pty-bridge: UTF-8 env vars + PowerShell UTF-8 启动参数

## 编译

- `npm run build`: PASS (86ms, main.js 1.1mb)
