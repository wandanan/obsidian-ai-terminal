# Lessons Learned — plugin 域

> 从 Phase 2 开发和 Phase 3 迭代中积累的经验。

## Phase 3 Iteration 1 (2026-05-15)

### 1. 按钮状态更新必须在 SDK 调用之前

`sendMessage()` 中将 `isProcessing = true` 和 `updateSendBtnState()` 放在 `tab.client.sendMessage()` 之后是危险的。SDK 的 `query()` / `streamInput()` 可能因 AbortSignal 兼容问题同步抛出异常，导致按钮状态更新永远无法执行。

**规则**: 状态更新在副作用（SDK 调用）之前执行，副作用失败时回滚状态。

### 2. streamInput 失败不应回退到 start()

`streamUserMessage()` 在遇到 "eventTargets" 错误时回退到 `start(content)` 会调 `kill()` 销毁现有会话，丢失全部上下文。应改用 `resume()` 保持会话连续性。

**规则**: 多轮对话的错误恢复路径必须保留 session context，只在无 session_id 的情况下才可以 fallback 到 `start()`。

### 3. UTF-8 编码不能依赖默认行为

Windows 上 PowerShell 默认输出编码为 OEM 代码页（非 UTF-8），中文字符在 PTY 管道中会被损坏。SDK 子进程也依赖环境变量。

**规则**: 所有子进程 spawn（SDK、PTY bridge）必须显式注入 `LANG/LC_ALL/LC_CTYPE=UTF-8`，Windows PowerShell 额外执行 `chcp 65001` + `$OutputEncoding` 设置。

### 4. detach/reattach 不能保留已结束 session 的 queryHandle

SessionRegistry 是单例，View 关闭时 `detach()` 保留 queryHandle 和 _sessionId。View 重新打开时 `reattachUITab()` 未经检查直接重用旧 client，导致第一条消息走 `resume(oldSessionId)` 恢复全部旧历史，用户看到从未发过的"幻读消息"。

**规则**: reattach 时检查 `client.running`，已结束的 session 必须 `reset()`（清除 queryHandle + _sessionId），让下一条消息走 `start()` 创建全新会话。仅活跃 session（CLI↔UI 切换场景）保留上下文。
