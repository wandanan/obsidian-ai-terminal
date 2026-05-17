// capabilities/types.ts — 能力面板类型定义
// 对接 Claude Code 原生技能/记忆系统

/** 技能定义 — 对应 ~/.claude/skills/<name>/SKILL.md frontmatter */
export interface SkillDef {
  id: string;              // 技能目录名
  name: string;            // frontmatter name
  description: string;     // frontmatter description（可能多行）
  enabled: boolean;        // 插件管理的启用状态
  tools?: string[];        // frontmatter tools（逗号分隔解析后）
  model?: string;          // frontmatter model，默认 'inherit'
  permissionMode?: string; // frontmatter permissionMode，默认 'acceptEdits'
  body?: string;           // frontmatter 后的 Markdown 指令正文
  tags?: string[];         // 兼容旧格式（可选）
  command?: string;        // 兼容旧格式（可选）
}

/** 工作流定义 */
export interface WorkflowDef {
  id: string;
  name: string;
  description: string;
  steps: number;
  tags: string[];
  commands: string[];
}

/** 记忆条目 — 对应 ~/.claude/memory/<name>.md */
export type MemoryType = 'user' | 'feedback' | 'project' | 'reference';

export interface MemoryEntry {
  id: string;
  name: string;            // frontmatter name
  description: string;     // frontmatter description
  type: MemoryType;        // frontmatter metadata.type
  body?: string;           // frontmatter 后的正文
  category?: string;       // 兼容旧格式
  label?: string;          // 兼容旧格式
}

/** 能力面板 Tab 类型 */
export type CapTab = 'skills' | 'workflows' | 'memory';
