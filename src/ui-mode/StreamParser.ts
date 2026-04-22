// StreamParser.ts - 核心：将终端流转换为结构化 UI 事件
// 关键：不修改 AI 工具，纯启发式解析

export interface Message {
  id: string;
  role: 'user' | 'ai';
  content: string;
  blocks: ContentBlock[];
  timestamp: number;
}

export type ContentBlock =
  | { type: 'text'; content: string }
  | { type: 'code'; language: string; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool-intent'; tool: string; params: string };

export type UIEvent =
  | { type: 'message-start'; role: 'user' | 'ai' }
  | { type: 'message-chunk'; content: string }
  | { type: 'message-end' }
  | { type: 'detected-block'; block: ContentBlock };

interface ParserConfig {
  // 提示符模式：检测到表示用户输入开始
  promptPattern: RegExp;

  // AI 回复开始的启发式信号
  aiStartSignals: RegExp[];

  // 思考过程标记
  thinkingPattern: RegExp;

  // 代码块标记
  codeFence: string;
}

const PARSER_PRESETS: Record<string, ParserConfig> = {
  claude: {
    promptPattern: /^[│>]\s/,
    aiStartSignals: [
      /^I'll\s/i,
      /^Let\sme\s/i,
      /^Looking\s/i,
      /^I\scan\shelp/i,
      /^Here's/i,
      /^The\s/i,
      /^Based\s/i,
    ],
    thinkingPattern: /^(Thinking|Analyzing|Let me think)/i,
    codeFence: '```',
  },
  codex: {
    promptPattern: /^(>|\[\d+\])\s/,
    aiStartSignals: [
      /^I'll\s/i,
      /^Here's/i,
      /^The\s/i,
    ],
    thinkingPattern: /^(Analyzing|Processing)/i,
    codeFence: '```',
  },
  generic: {
    promptPattern: /^(>|>>>|\$|#)\s/,
    aiStartSignals: [],
    thinkingPattern: /^(Thinking)/i,
    codeFence: '```',
  },
};

export class StreamParser {
  private state: 'idle' | 'user-input' | 'ai-response' = 'idle';
  private buffer = '';
  private currentMessage = '';
  private lastActivity = Date.now();
  private codeBlockBuffer = '';
  private inCodeBlock = false;

  constructor(private config: ParserConfig = PARSER_PRESETS.generic) {}

  // 主入口：消费原始终端输出，产生 UI 事件
  feed(chunk: string): UIEvent[] {
    const events: UIEvent[] = [];
    this.buffer += chunk;
    this.lastActivity = Date.now();

    // 按行处理
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || ''; // 保留未完成的最后一行

    for (const line of lines) {
      const lineEvents = this.processLine(line + '\n');
      events.push(...lineEvents);
    }

    return events;
  }

  private processLine(line: string): UIEvent[] {
    const events: UIEvent[] = [];

    // 状态机转换
    switch (this.state) {
      case 'idle':
        if (this.isPrompt(line)) {
          this.state = 'user-input';
          events.push({ type: 'message-start', role: 'user' });
          this.currentMessage = line.replace(this.config.promptPattern, '');
        } else if (this.isAIStart(line)) {
          this.state = 'ai-response';
          events.push({ type: 'message-start', role: 'ai' });
          this.currentMessage = line;

          // 检查是否是思考块
          if (this.isThinking(line)) {
            events.push({
              type: 'detected-block',
              block: { type: 'thinking', content: line },
            });
          }
        }
        break;

      case 'user-input':
        if (this.isPrompt(line) || this.isAIStart(line)) {
          // 用户输入结束（新提示符或 AI 开始回复）
          events.push({ type: 'message-chunk', content: this.currentMessage });
          events.push({ type: 'message-end' });

          // 开始新消息
          if (this.isPrompt(line)) {
            this.currentMessage = line.replace(this.config.promptPattern, '');
            events.push({ type: 'message-start', role: 'user' });
          } else {
            this.state = 'ai-response';
            this.currentMessage = line;
            events.push({ type: 'message-start', role: 'ai' });
          }
        } else {
          this.currentMessage += line;
        }
        break;

      case 'ai-response':
        if (this.isPrompt(line)) {
          // AI 回复结束，用户输入开始
          this.flushCurrentContent(events);
          events.push({ type: 'message-end' });

          this.state = 'user-input';
          this.currentMessage = line.replace(this.config.promptPattern, '');
          events.push({ type: 'message-start', role: 'user' });
        } else {
          // 检查代码块
          const codeBlockEvents = this.handleCodeBlock(line);
          events.push(...codeBlockEvents);

          // 检查工具意图（启发式）
          const toolIntent = this.detectToolIntent(line);
          if (toolIntent) {
            events.push({ type: 'detected-block', block: toolIntent });
          }

          this.currentMessage += line;
        }
        break;
    }

    return events;
  }

  private isPrompt(line: string): boolean {
    return this.config.promptPattern.test(line);
  }

  private isAIStart(line: string): boolean {
    if (this.config.aiStartSignals.length === 0) {
      // 通用启发式：如果行以大写字母开头且长度合理
      return /^[A-Z][a-z]{1,20}/.test(line) && line.length > 10;
    }
    return this.config.aiStartSignals.some(pattern => pattern.test(line));
  }

  private isThinking(line: string): boolean {
    return this.config.thinkingPattern.test(line);
  }

  private handleCodeBlock(line: string): UIEvent[] {
    const events: UIEvent[] = [];

    if (line.trim().startsWith(this.config.codeFence)) {
      if (!this.inCodeBlock) {
        this.inCodeBlock = true;
        this.codeBlockBuffer = '';

        // 提取语言标识
        const lang = line.trim().replace(this.config.codeFence, '').trim();
        this.codeBlockBuffer += `lang:${lang}\n`;
      } else {
        // 代码块结束
        this.inCodeBlock = false;
        const match = this.codeBlockBuffer.match(/^lang:(\w+)\n([\s\S]+)$/);
        if (match) {
          events.push({
            type: 'detected-block',
            block: {
              type: 'code',
              language: match[1] || 'text',
              content: match[2].trim(),
            },
          });
        }
        this.codeBlockBuffer = '';
      }
    } else if (this.inCodeBlock) {
      this.codeBlockBuffer += line;
    }

    return events;
  }

  private detectToolIntent(line: string): ContentBlock | null {
    // 启发式：检测 AI 表达的操作意图
    const patterns = [
      { tool: 'edit', pattern: /(?:I'll|I will|Let me)\s+(?:edit|modify|update|change)\s+[`']?(?:the\s+)?(?:file\s+)?[`']?([^`\s]+)/i },
      { tool: 'create', pattern: /(?:I'll|I will|Let me)\s+(?:create|add|write)\s+(?:a\s+)?(?:new\s+)?(?:file\s+)?[`']?([^`\s]+)/i },
      { tool: 'read', pattern: /(?:I'll|Let me)\s+(?:read|check|look at)\s+[`']?([^`\s]+)/i },
      { tool: 'search', pattern: /(?:I'll|Let me)\s+(?:search|find|grep)/i },
    ];

    for (const { tool, pattern } of patterns) {
      const match = line.match(pattern);
      if (match) {
        return {
          type: 'tool-intent',
          tool,
          params: match[1] || '',
        };
      }
    }

    return null;
  }

  private flushCurrentContent(events: UIEvent[]) {
    if (this.currentMessage.trim()) {
      events.push({ type: 'message-chunk', content: this.currentMessage });
    }
  }

  // 强制刷新缓冲区（用于会话结束或模式切换）
  flush(): UIEvent[] {
    const events: UIEvent[] = [];

    if (this.buffer) {
      const lineEvents = this.processLine(this.buffer);
      events.push(...lineEvents);
      this.buffer = '';
    }

    if (this.state !== 'idle') {
      this.flushCurrentContent(events);
      events.push({ type: 'message-end' });
      this.state = 'idle';
    }

    return events;
  }

  // 重置状态
  reset() {
    this.state = 'idle';
    this.buffer = '';
    this.currentMessage = '';
    this.codeBlockBuffer = '';
    this.inCodeBlock = false;
  }
}

// 使用示例
export function createParser(toolName: string): StreamParser {
  const config = PARSER_PRESETS[toolName] || PARSER_PRESETS.generic;
  return new StreamParser(config);
}

/*
使用示例：

const parser = createParser('claude');

session.onData((chunk) => {
  const events = parser.feed(chunk);

  for (const event of events) {
    switch (event.type) {
      case 'message-start':
        ui.startMessageBubble(event.role);
        break;
      case 'message-chunk':
        ui.appendText(event.content);
        break;
      case 'detected-block':
        if (event.block.type === 'code') {
          ui.renderCodeBlock(event.block.language, event.block.content);
        } else if (event.block.type === 'thinking') {
          ui.showThinkingIndicator(event.block.content);
        } else if (event.block.type === 'tool-intent') {
          ui.showActionButton(event.block.tool, event.block.params);
        }
        break;
      case 'message-end':
        ui.finalizeMessage();
        break;
    }
  }
});
*/
