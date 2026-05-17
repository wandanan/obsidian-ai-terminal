// SkillManager.ts — 扫描 ~/.claude/skills/<name>/SKILL.md，解析 YAML frontmatter
// 与 Claude Code 原生技能系统完全互操作

import * as fs from "fs";
import * as path from "path";

// ─── 技能条目类型 ───

export interface SkillEntry {
  id: string;            // 技能目录名
  name: string;          // SKILL.md frontmatter 中的 name
  description: string;   // 描述（可能多行）
  tools: string[];       // 允许的工具列表
  model: string;         // 模型覆盖，默认 'inherit'
  permissionMode: string; // 权限模式，默认 'acceptEdits'
  body: string;          // frontmatter 后的 Markdown 正文
  enabled: boolean;      // 当前启用状态
}

// ─── 轻量 YAML frontmatter 解析 ───

function parseFrontmatter(content: string): { data: Record<string, unknown>; body: string } | null {
  // 必须以 --- 开头
  if (!content.startsWith("---")) return null;

  const secondDelim = content.indexOf("\n---", 3);
  if (secondDelim === -1) return null;

  const fm = content.substring(4, secondDelim);
  const body = content.substring(secondDelim + 4).trim();

  const data: Record<string, unknown> = {};
  const lines = fm.split("\n");
  let currentKey = "";
  let currentValue = "";
  let inBlockScalar = false;
  let blockIndent = -1;

  for (const line of lines) {
    if (inBlockScalar) {
      // 块标量（|）— 累积缩进行
      const trimmed = line.trimEnd();
      if (trimmed === "") {
        currentValue += "\n";
        continue;
      }
      const indent = line.length - line.trimStart().length;
      if (blockIndent < 0) blockIndent = indent;
      if (indent >= blockIndent || trimmed === "") {
        currentValue += (currentValue ? "\n" : "") + trimmed;
        continue;
      }
      // 缩进结束 — 保存块值并回退
      data[currentKey] = currentValue.trim();
      inBlockScalar = false;
      blockIndent = -1;
      currentKey = "";
      currentValue = "";
      // 继续处理当前行
    }

    if (line.trim() === "" || line.startsWith("#")) continue;

    const keyMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.*)/);
    if (keyMatch) {
      // 先保存前一个 key
      if (currentKey && !inBlockScalar) {
        data[currentKey] = currentValue;
      }

      currentKey = keyMatch[1];
      const val = keyMatch[2].trim();

      if (val === "|") {
        // 块标量开始
        inBlockScalar = true;
        blockIndent = -1;
        currentValue = "";
      } else if (val === "~" || val === "null") {
        currentValue = "";
        data[currentKey] = null;
        currentKey = "";
      } else {
        currentValue = val;
      }
    } else if (currentKey && !inBlockScalar) {
      // 续行（值的一部分）
      currentValue += " " + line.trim();
    }
  }

  // 保存最后一个 key
  if (currentKey) {
    data[currentKey] = currentValue;
  }

  return { data, body };
}

function parseCommaList(val: unknown): string[] {
  if (typeof val !== "string" || !val) return [];
  return val.split(",").map(s => s.trim()).filter(Boolean);
}

// ─── SkillManager ───

export class SkillManager {
  private skillsDir: string;
  private enabledNames: Set<string>;

  constructor(homeDir: string, enabledSkills: string[] = []) {
    this.skillsDir = path.join(homeDir, ".claude", "skills");
    this.enabledNames = new Set(enabledSkills);
  }

  /** 扫描并返回所有技能条目 */
  listSkills(): SkillEntry[] {
    const result: SkillEntry[] = [];
    try {
      if (!fs.existsSync(this.skillsDir)) return result;

      const entries = fs.readdirSync(this.skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillMd = path.join(this.skillsDir, entry.name, "SKILL.md");
        if (!fs.existsSync(skillMd)) continue;

        try {
          const content = fs.readFileSync(skillMd, "utf-8");
          const parsed = parseFrontmatter(content);
          if (!parsed) continue;

          const { data, body } = parsed;
          const id = entry.name;
          result.push({
            id,
            name: String(data.name || id),
            description: String(data.description || ""),
            tools: parseCommaList(data.tools),
            model: String(data.model || "inherit"),
            permissionMode: String(data.permissionMode || "acceptEdits"),
            body,
            enabled: this.enabledNames.has(id),
          });
        } catch (err) {
          console.warn(`[SkillManager] Failed to parse ${skillMd}:`, err);
        }
      }
    } catch (err) {
      console.warn("[SkillManager] Failed to scan skills directory:", err);
    }
    return result;
  }

  /** 获取单个技能 */
  getSkill(id: string): SkillEntry | null {
    return this.listSkills().find(s => s.id === id) || null;
  }

  /** 设置启用的技能列表 */
  setEnabled(names: string[]): void {
    this.enabledNames = new Set(names);
  }

  /** 获取已启用技能名列表 */
  getEnabledNames(): string[] {
    return [...this.enabledNames];
  }

  /** 获取已启用技能的完整条目 */
  getEnabledSkills(): SkillEntry[] {
    return this.listSkills().filter(s => this.enabledNames.has(s.id));
  }

  /** 检查技能是否启用 */
  isEnabled(id: string): boolean {
    return this.enabledNames.has(id);
  }

  /** 安装/创建技能 — 写入 SKILL.md 文件 */
  installSkill(skill: { id: string; name: string; description: string; tools?: string[]; permissionMode?: string; body?: string }): boolean {
    try {
      const dir = path.join(this.skillsDir, skill.id);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const tools = (skill.tools && skill.tools.length > 0) ? skill.tools.join(", ") : "Read, Write, Edit, Glob, Grep, Bash";
      const perm = skill.permissionMode || "acceptEdits";
      const body = skill.body || "";

      const frontmatter = [
        "---",
        `name: ${skill.name}`,
        `description: |`,
        ...skill.description.split("\n").map(l => `  ${l}`),
        `tools: ${tools}`,
        "model: inherit",
        `permissionMode: ${perm}`,
        "---",
        "",
        body,
      ].join("\n");

      fs.writeFileSync(path.join(dir, "SKILL.md"), frontmatter, "utf-8");
      return true;
    } catch (err) {
      console.error("[SkillManager] installSkill failed:", err);
      return false;
    }
  }

  /** 删除技能 — 移除整个技能目录 */
  removeSkill(id: string): boolean {
    try {
      const dir = path.join(this.skillsDir, id);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      this.enabledNames.delete(id);
      return true;
    } catch (err) {
      console.error("[SkillManager] removeSkill failed:", err);
      return false;
    }
  }
}
