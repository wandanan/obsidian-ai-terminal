# UI Mode 架构设计：零封装的通用 AI 界面

> 基于实际代码的实现文档（已完工）

## 核心原则

1. **不绑定 SDK** - 任何 CLI 工具都是一等公民
2. **终端即真理** - UI 只是终端流的"视图层"
3. **渐进增强** - 纯文本 fallback 始终可用
4. **无缝切换** - 同一窗口位置，一键切换 UI/终端模式

## 架构概览

```
┌─────────────────────────────────────────────────────────────┐
│  Terminal Mode (终端视图)                                     │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ [Tab1] [Tab2] [+] workspace                   [UI]   │  │  ← 点击 [UI] 切换
│  ├──────────────────────────────────────────────────────┤  │
│  │                                                      │  │
│  │  > claude                                            │  │
│  │  │ Looking at your project...                       │  │
│  │  > _                                                 │  │
│  │                                                      │  │
│  └──────────────────────────────────────────────────────┘  │
│                     │                                        │
│                     │ leaf.setViewState({type: UI_MODE_VIEW_TYPE})
│                     ▼                                        │
│  UI Mode (聊天视图)                                           │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ 🤖 claude                                    [CLI]   │  │  ← 点击 [CLI] 切换
│  ├──────────────────────────────────────────────────────┤  │
│  │                                                      │  │
│  │  ┌────────────────────────────────────────────┐     │  │
│  │  │ 你                                          │     │  │
│  │  │ 分析这个函数                                 │     │  │
│  │  └────────────────────────────────────────────┘     │  │
│  │                                                      │  │
│  │  ┌────────────────────────────────────────────┐     │  │
│  │  │ claude                                      │     │  │
│  │  │ 我来帮你分析...                              │     │  │
│  │  │ ```typescript                               │     │  │
│  │  │ function fib(n) { ... }                     │     │  │
│  │  │ ```                                         │     │  │
│  │  └────────────────────────────────────────────┘     │  │
│  │                                                      │  │
│  ├──────────────────────────────────────────────────────┤  │
│  │ > 输入消息...  [/compact] [/clear]            [发送]  │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                              │
│  两者共享：同一个 WorkspaceLeaf 位置，独立 TerminalSession   │
└─────────────────────────────────────────────────────────────┘
```

## 关键创新：启发式终端流解析

不改造 AI 工具，通过**模式识别**将终端流转换为结构化 UI。

### StreamParser 实现

```typescript
// src/ui-mode/StreamParser.ts
class StreamParser {
  private state: 'idle' | 'user-input' | 'ai-response' = 'idle';
  
  // 通过提示符模式识别对话轮次
  private config = {
    // Claude Code: "> " 或 "│ " 作为用户输入提示符
    claude: { prompt: /^[│>]\s/, ... },
    // 通用：常见的 shell 提示符
    generic: { prompt: /^(>|>>>|\$|#)\s/, ... }
  };
  
  feed(chunk: string): UIEvent[] {
    // 状态机驱动解析
    // 1. 检测 prompt 模式 → 用户消息开始
    // 2. 检测 AI 回复信号（如 "I'll"）→ AI 消息开始
    // 3. 提取代码块、思考过程、工具意图
  }
}
```

### 消息边界检测

| 信号 | 检测规则 | 状态转换 |
|:---|:---|:---|
| 用户输入开始 | `/^[│>]\s/` (Claude) | idle → user-input |
| AI 回复开始 | `/^I'll\s\|Let me\s\|Looking/i` | idle/user-input → ai-response |
| 代码块 | `/^```(\w+)?$/` | 提取 code block |
| 思考过程 | `/^(Thinking\|Analyzing)/i` | 标记为 thinking block |

### 结构化内容提取

```typescript
// 从纯文本提取可渲染组件
interface ContentBlock {
  type: 'text' | 'code' | 'thinking' | 'tool-intent';
  content: string;
  language?: string;  // for code
  tool?: string;      // for tool-intent
}

// 工具意图启发式示例：
// "I'll edit src/main.ts" → {type: 'tool-intent', tool: 'edit', content: 'src/main.ts'}
```

## 双模式无缝切换

### 切换机制

```typescript
// 核心：在同一个 WorkspaceLeaf 上切换视图类型

// TerminalView → UIModeView
await leaf.setViewState({ 
  type: UI_MODE_VIEW_TYPE, 
  active: true 
});

// UIModeView → TerminalView  
await leaf.setViewState({ 
  type: TERMINAL_VIEW_TYPE, 
  active: true 
});
```

### 切换按钮设计

```typescript
// 终端模式: 简洁 [UI] 按钮
const modeSwitchBtn = this.tabBarEl.createEl("button", {
  text: "UI",  // 单标签，不占用空间
});
modeSwitchBtn.style.cssText = `
  margin-left: auto;  // 靠右对齐
  background: var(--interactive-accent);
  color: var(--text-on-accent);
  font-weight: 600;
  min-width: 40px;
`;

// UI 模式: 对称的 [CLI] 按钮
const toggleBtn = header.createEl('button', {
  text: 'CLI',  // 呼应 UI 标签
});
// 相同样式，视觉一致
```

### 为什么不用共享 Session

最初设计考虑共享 PTY 进程，实际实现采用**独立 Session**：

| 方案 | 优点 | 缺点 |
|:---|:---|:---|
| 共享 Session | 状态完全一致 | 实现复杂，生命周期难管理 |
| **独立 Session** (选用) | 简单可靠，各自管理 | 切换后需要重新启动 AI 工具 |

**实际影响**：用户需要在 UI 模式下重新输入 `claude` 命令，但这符合"从零封装"原则。

## 具体实现

### 1. StreamParser 状态机

```typescript
// src/ui-mode/StreamParser.ts
export class StreamParser {
  private state: 'idle' | 'user-input' | 'ai-response' = 'idle';
  private buffer = '';
  private currentMessage = '';
  
  feed(chunk: string): UIEvent[] {
    const events: UIEvent[] = [];
    this.buffer += chunk;
    
    // 按行处理
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';
    
    for (const line of lines) {
      events.push(...this.processLine(line + '\n'));
    }
    return events;
  }
  
  private processLine(line: string): UIEvent[] {
    // 状态机转换
    switch (this.state) {
      case 'idle':
        if (this.isPrompt(line)) {
          this.state = 'user-input';
          return [{ type: 'message-start', role: 'user' }];
        }
        if (this.isAIStart(line)) {
          this.state = 'ai-response';
          return [{ type: 'message-start', role: 'ai' }];
        }
        break;
        
      case 'user-input':
        if (this.isPrompt(line) || this.isAIStart(line)) {
          // 用户输入结束
          return [
            { type: 'message-chunk', content: this.currentMessage },
            { type: 'message-end' },
            // 开始新消息...
          ];
        }
        this.currentMessage += line;
        break;
        
      case 'ai-response':
        // 处理代码块、思考过程等
        const codeEvents = this.handleCodeBlock(line);
        const toolIntent = this.detectToolIntent(line);
        // ...
        break;
    }
  }
}
```

### 2. UIModeView 组件

```typescript
// src/ui-mode/UIModeView.ts
export class UIModeView extends ItemView {
  private session: TerminalSession;
  private parser: StreamParser;
  private messages: UIMessage[] = [];
  
  async onOpen(): Promise<void> {
    // 1. 创建独立 Session
    this.session = new TerminalSession(pluginDir, spawnConfig, cols, rows);
    
    // 2. 连接解析器
    this.session.onData((data) => {
      const events = this.parser.feed(data);
      this.handleUIEvents(events);
    });
    
    // 3. 渲染 UI 结构
    this.renderHeader();      // 标题 + [CLI] 切换按钮
    this.renderMessages();    // 消息气泡区域
    this.renderInputBox();    // 输入框 + 快捷命令
    this.loadStyles();        // 动态加载内联样式
  }
  
  private handleUIEvents(events: UIEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'message-start':
          this.startMessageBubble(event.role);
          break;
        case 'message-chunk':
          this.appendText(event.content);
          break;
        case 'detected-block':
          if (event.block.type === 'code') {
            this.renderCodeBlock(event.block);
          }
          break;
        case 'message-end':
          this.finalizeMessage();
          break;
      }
    }
  }
  
  // 关键：UI 输入也发送到 PTY
  private sendMessage(): void {
    const text = this.inputEl.value;
    this.session.write(text + '\r');  // 直接发送到终端
    
    // 本地显示用户消息
    this.addUserMessage(text);
  }
}
```

### 3. 样式系统

采用**动态内联样式**，无需外部 CSS 文件：

```typescript
private loadStyles(): void {
  const styleId = 'ai-terminal-ui-styles';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      .ai-terminal-ui-mode {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--background-primary);
      }
      .ui-mode-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 16px;
        border-bottom: 1px solid var(--background-modifier-border);
        background: var(--background-secondary);
      }
      .ui-mode-toggle {
        padding: 4px 12px;
        font-size: 12px;
        font-weight: 600;
        border-radius: 4px;
        background: var(--interactive-accent);
        color: var(--text-on-accent);
        border: none;
        cursor: pointer;
        min-width: 40px;
      }
      // ... 更多样式
    `;
    document.head.appendChild(style);
  }
}
```

## 代码结构（实际）

```
src/
├── ui-mode/
│   ├── UIModeView.ts          # 主视图组件（聊天界面）
│   ├── StreamParser.ts        # 终端流解析器（核心）
│   └── styles.css             # 备用样式文件（可选）
├── terminal-view.ts           # 终端视图（添加 [UI] 切换按钮）
├── terminal-session.ts        # PTY 会话管理（完全复用）
└── main.ts                    # 插件入口（注册双视图、模式切换逻辑）
```

## 关键设计决策

### 1. 不拦截命令

❌ **不做**: 解析 `/model sonnet` 后调用 SDK `setModel()`  
✅ **要做**: 直接发送文本 `/model sonnet\n` 给 PTY

```typescript
// 快捷命令按钮只是方便输入，实际就是普通文本
'/compact'.addEventListener('click', () => {
  this.inputEl.value = '/compact ';
});
// 用户按回车后，和普通消息一样发送到 PTY
```

### 2. 输入统一走 PTY

```typescript
// UI 模式的输入
this.session.write(text + '\r');

// 终端模式的输入  
tab.session.write(data);

// 两者完全一致，UI 只是多了个"漂亮的输出渲染"
```

### 3. 模式切换即视图切换

```typescript
// 不是隐藏/显示两个面板，而是替换整个视图
// 但保持同一个 WorkspaceLeaf（窗口位置不变）

// 效果：就像从预览模式切换到编辑模式
```

### 4. 样式自适应 Obsidian 主题

所有颜色使用 CSS 变量：
- `var(--background-primary)` - 主背景
- `var(--interactive-accent)` - 强调色（按钮）
- `var(--text-normal)` - 正文
- `var(--text-muted)` - 次要文字

自动适应 light/dark 主题。

## 界面效果

### 终端模式
```
┌────────────────────────────────────────┐
│ [Tab1] [+] workspace            [UI]   │  ← 高亮蓝色按钮
├────────────────────────────────────────┤
│                                        │
│ > claude                               │
│ │ Looking at your project...           │
│ │ I'll help you analyze this.          │
│ > _                                    │
│                                        │
└────────────────────────────────────────┘
```

### UI 模式
```
┌────────────────────────────────────────┐
│ 🤖 claude                      [CLI]   │  ← 对称高亮按钮
├────────────────────────────────────────┤
│                                        │
│ ┌──────────────────────────────────┐  │
│ │ 你                                │  │
│ │ 分析这个函数                      │  │
│ └──────────────────────────────────┘  │
│                                        │
│ ┌──────────────────────────────────┐  │
│ │ claude                           │  │
│ │ 我来帮你分析...                   │  │
│ │ ```typescript                    │  │
│ │ function fib(n: number) { ... }  │  │
│ │ ```                              │  │
│ └──────────────────────────────────┘  │
│                                        │
├────────────────────────────────────────┤
│ > 输入消息...  [/compact] [/clear] [发送]│
└────────────────────────────────────────┘
```

## 优势对比

| 维度 | Claudian | obsidian-ai-terminal UI Mode |
|:---|:---|:---|
| **引擎** | SDK 封装 | 原生 CLI |
| **实现复杂度** | 复杂（多层抽象）| 简单（PTY + 解析器）|
| **新工具支持** | 需开发 Provider | 配置解析规则即可 |
| **功能完整性** | 受限于 SDK 暴露 | 100% CLI 能力 |
| **升级延迟** | 需等插件更新 | 工具升级立即可用 |
| **管道/脚本** | ❌ | ✅ 原生支持 |
| **调试能力** | 黑盒 | 白盒（可切终端看原始输出）|
| **模式切换** | 无 | ✅ 一键 UI/终端切换 |

## 总结

> **终端是真相，UI 是解释器。**

不试图控制 AI 工具，而是为它们的自然输出提供一个更漂亮的阅读器。保持 CLI 的灵活性，增加 GUI 的便利性，通过无缝切换让用户随时选择最适合的交互方式。

### 已实现功能

- [x] UI 消息气泡界面
- [x] 启发式流解析器（Claude/Codex/通用）
- [x] Markdown 渲染（代码高亮、粗体、斜体）
- [x] 代码块检测与复制按钮
- [x] 快捷命令按钮（/compact, /clear）
- [x] 双模式一键切换（[UI] / [CLI]）
- [x] 动态样式自适应主题
- [x] 打字指示器动画

### 未来可扩展

- [ ] 文件拖拽上传
- [ ] 可折叠思考块
- [ ] 用户自定义解析规则
- [ ] 消息历史持久化
- [ ] 多会话管理
