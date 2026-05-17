// MemoryManager.ts — 扫描 ~/.claude/memory/*.md，解析 YAML frontmatter
// 与 Claude Code 原生记忆系统互操作

import * as fs from "fs";
import * as path from "path";

// ─── 记忆条目类型 ───

export type MemoryType = "user" | "feedback" | "project" | "reference";

export interface MemoryEntry {
  id: string;
  name: string;
  description: string;
  type: MemoryType;
  body: string;
}

// ─── 轻量 YAML frontmatter 解析（复用 SkillManager 中的逻辑） ───

function parseFrontmatter(content: string): { data: Record<string, unknown>; body: string } | null {
  if (!content.startsWith("---")) return null;
  const secondDelim = content.indexOf("\n---", 3);
  if (secondDelim === -1) return null;
  const fm = content.substring(4, secondDelim);
  const body = content.substring(secondDelim + 4).trim();
  const data: Record<string, unknown> = {};

  let currentKey = "";
  let currentValue = "";
  let inBlockScalar = false;
  let blockIndent = -1;

  for (const line of fm.split("\n")) {
    if (inBlockScalar) {
      const trimmed = line.trimEnd();
      if (trimmed === "") { currentValue += "\n"; continue; }
      const indent = line.length - line.trimStart().length;
      if (blockIndent < 0) blockIndent = indent;
      if (indent >= blockIndent) { currentValue += (currentValue ? "\n" : "") + trimmed; continue; }
      data[currentKey] = currentValue.trim();
      inBlockScalar = false; blockIndent = -1; currentKey = ""; currentValue = "";
    }
    if (line.trim() === "" || line.startsWith("#")) continue;
    const keyMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.*)/);
    if (keyMatch) {
      if (currentKey && !inBlockScalar) data[currentKey] = currentValue;
      currentKey = keyMatch[1]; const val = keyMatch[2].trim();
      if (val === "|") { inBlockScalar = true; blockIndent = -1; currentValue = ""; }
      else if (val === "~" || val === "null") { currentValue = ""; data[currentKey] = null; currentKey = ""; }
      else { currentValue = val; }
    } else if (currentKey && !inBlockScalar) {
      currentValue += " " + line.trim();
    }
  }
  if (currentKey) data[currentKey] = currentValue;
  return { data, body };
}

function parseNestedType(data: Record<string, unknown>): MemoryType {
  // metadata.type: user | feedback | project | reference
  const metadata = data.metadata;
  if (metadata && typeof metadata === "object") {
    const t = (metadata as Record<string, unknown>).type;
    if (typeof t === "string") {
      const valid = ["user", "feedback", "project", "reference"];
      if (valid.includes(t)) return t as MemoryType;
    }
  }
  // Fallback: try top-level type
  if (typeof data.type === "string") {
    const valid = ["user", "feedback", "project", "reference"];
    if (valid.includes(data.type)) return data.type as MemoryType;
  }
  return "reference";
}

// ─── MemoryManager ───

export class MemoryManager {
  private memoryDir: string;

  constructor(homeDir: string) {
    this.memoryDir = path.join(homeDir, ".claude", "memory");
  }

  /** 扫描并返回所有记忆条目 */
  listMemory(): MemoryEntry[] {
    const result: MemoryEntry[] = [];
    try {
      if (!fs.existsSync(this.memoryDir)) return result;

      const files = fs.readdirSync(this.memoryDir);
      const mdFiles = files.filter(f => f.endsWith(".md") && f !== "MEMORY.md");

      for (const file of mdFiles) {
        try {
          const filePath = path.join(this.memoryDir, file);
          const content = fs.readFileSync(filePath, "utf-8");
          const parsed = parseFrontmatter(content);
          if (!parsed) continue;

          const { data, body } = parsed;
          result.push({
            id: file.replace(/\.md$/, ""),
            name: String(data.name || file.replace(/\.md$/, "")),
            description: String(data.description || ""),
            type: parseNestedType(data),
            body,
          });
        } catch (err) {
          console.warn(`[MemoryManager] Failed to parse ${file}:`, err);
        }
      }

      // 如果有 MEMORY.md 索引，按索引排序
      const indexFile = path.join(this.memoryDir, "MEMORY.md");
      if (fs.existsSync(indexFile)) {
        try {
          const indexContent = fs.readFileSync(indexFile, "utf-8");
          const idOrder: string[] = [];
          for (const line of indexContent.split("\n")) {
            const m = line.match(/\[([^\]]+)\]\(([^)]+\.md)\)/);
            if (m) {
              const linkedId = m[2].replace(/\.md$/, "");
              idOrder.push(linkedId);
            }
          }
          if (idOrder.length > 0) {
            const orderMap = new Map(idOrder.map((id, i) => [id, i]));
            result.sort((a, b) => (orderMap.get(a.id) ?? Infinity) - (orderMap.get(b.id) ?? Infinity));
          }
        } catch { /* 索引解析失败时保持原序 */ }
      }
    } catch (err) {
      console.warn("[MemoryManager] Failed to scan memory directory:", err);
    }
    return result;
  }
}
