// capabilities/types.ts — 能力面板类型定义

/** 技能定义 */
export interface SkillDef {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  tags: string[];
  command: string;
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

/** 记忆条目 */
export interface MemoryEntry {
  id: string;
  category: 'preference' | 'context' | 'feedback';
  label: string;
  value?: string;
}

/** 能力面板 Tab 类型 */
export type CapTab = 'skills' | 'workflows' | 'memory';
