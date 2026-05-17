// ModelManager.ts — 读写 ~/.claude/models/*.json 模型配置
// 与 cc_start 共享同一目录，互操作无冲突。
// 核心机制：env 注入 + settings 合并（cc_start 的 create_merged_settings 策略）

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// ─── 模型配置类型 ───

export interface ModelConfig {
  name: string;  // 文件名去掉 .json，即别名
  ANTHROPIC_AUTH_TOKEN: string;
  ANTHROPIC_BASE_URL: string;
  ANTHROPIC_MODEL: string;
  ANTHROPIC_DEFAULT_OPUS_MODEL?: string;
  ANTHROPIC_DEFAULT_SONNET_MODEL?: string;
  ANTHROPIC_DEFAULT_HAIKU_MODEL?: string;
  CLAUDE_CODE_SUBAGENT_MODEL?: string;
  CLAUDE_CODE_EFFORT_LEVEL?: string;
  CLAUDE_CODE_AUTO_COMPACT_WINDOW?: string;
  SUBAGENT_AUTH_TOKEN?: string;
  SUBAGENT_BASE_URL?: string;
  skipWebFetchPreflight?: boolean;
}

// cc_start 使用的完整环境变量列表
export const MODEL_ENV_VAR_NAMES = [
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "CLAUDE_CODE_SUBAGENT_MODEL",
  "CLAUDE_CODE_EFFORT_LEVEL",
  "CLAUDE_CODE_AUTO_COMPACT_WINDOW",
] as const;

// ─── DeepSeek helpers ───

export function isDeepSeekApi(url: string): boolean {
  return url.toLowerCase().includes("deepseek");
}

export function ensure1MSuffix(model: string): string {
  if (/\[1[mM]\]/.test(model) || /\[\d+[kKmM]\]/.test(model)) {
    return model;
  }
  return `${model}[1m]`;
}

// ─── Settings 合并（cc_start create_merged_settings 的 TS 实现）───

export interface MergedSettingsResult {
  /** 合并后临时文件的路径 */
  mergedSettingsPath: string;
  /** 注入到 shell 的环境变量 */
  envVars: Record<string, string>;
  /** PowerShell 函数定义，包装 claude 命令 */
  psClaudeWrapper: string;
  /** Bash alias，包装 claude 命令 */
  bashClaudeWrapper: string;
}

/**
 * 合并全局 settings.json（去掉 env 块）+ 模型凭证 → 临时文件。
 * 同时返回 env vars 和 shell wrapper，确保 claude 命令使用正确模型。
 */
export function mergeSettings(
  globalSettingsPath: string,
  modelConfig: ModelConfig
): MergedSettingsResult | null {
  try {
    // 读取全局 settings.json
    let globalSettings: Record<string, unknown> = {};
    if (fs.existsSync(globalSettingsPath)) {
      const content = fs.readFileSync(globalSettingsPath, 'utf-8');
      globalSettings = JSON.parse(content);
    }

    // 提取模型的 env vars
    const envVars: Record<string, string> = {};
    const setIf = (key: string, val: string | undefined) => {
      if (val) envVars[key] = val;
    };
    setIf("ANTHROPIC_AUTH_TOKEN", modelConfig.ANTHROPIC_AUTH_TOKEN);
    setIf("ANTHROPIC_BASE_URL", modelConfig.ANTHROPIC_BASE_URL);
    setIf("ANTHROPIC_MODEL", modelConfig.ANTHROPIC_MODEL);
    setIf("ANTHROPIC_DEFAULT_OPUS_MODEL", modelConfig.ANTHROPIC_DEFAULT_OPUS_MODEL || modelConfig.ANTHROPIC_MODEL);
    setIf("ANTHROPIC_DEFAULT_SONNET_MODEL", modelConfig.ANTHROPIC_DEFAULT_SONNET_MODEL || modelConfig.ANTHROPIC_MODEL);
    setIf("ANTHROPIC_DEFAULT_HAIKU_MODEL", modelConfig.ANTHROPIC_DEFAULT_HAIKU_MODEL || modelConfig.CLAUDE_CODE_SUBAGENT_MODEL || modelConfig.ANTHROPIC_MODEL);
    setIf("CLAUDE_CODE_SUBAGENT_MODEL", modelConfig.CLAUDE_CODE_SUBAGENT_MODEL || modelConfig.ANTHROPIC_DEFAULT_HAIKU_MODEL || modelConfig.ANTHROPIC_MODEL);
    setIf("CLAUDE_CODE_EFFORT_LEVEL", modelConfig.CLAUDE_CODE_EFFORT_LEVEL);
    setIf("CLAUDE_CODE_AUTO_COMPACT_WINDOW", modelConfig.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
    setIf("SUBAGENT_AUTH_TOKEN", modelConfig.SUBAGENT_AUTH_TOKEN);
    setIf("SUBAGENT_BASE_URL", modelConfig.SUBAGENT_BASE_URL);

    // 用模型 env 替换全局 settings 的 env 块
    const merged = { ...globalSettings };
    merged.env = envVars;

    // 写入临时文件
    const tmpDir = os.tmpdir();
    const mergedPath = path.join(tmpDir, `cc-plugin-settings-${modelConfig.name}.json`);
    fs.writeFileSync(mergedPath, JSON.stringify(merged, null, 2), 'utf-8');

    // PowerShell wrapper：定义 claude 函数，自动附加 --settings
    // 函数体内动态查找二进制路径（每次调用时解析），避免：
    // 1. 函数名递归（-CommandType Application 排除函数自身）
    // 2. 多 tab 闭包变量冲突（不在外层作用域定义变量）
    const psEscapedPath = mergedPath.replace(/'/g, "''");
    const psClaudeWrapper = [
      `Remove-Item -ErrorAction SilentlyContinue Alias:claude`,
      `function global:claude {`,
      `  $__bin = (Get-Command -CommandType Application claude.exe -ErrorAction SilentlyContinue).Source`,
      `  if (-not $__bin) { $__bin = (Get-Command -CommandType Application claude -ErrorAction SilentlyContinue).Source }`,
      `  if (-not $__bin) { $__bin = (Get-Command -CommandType Application claude.cmd -ErrorAction SilentlyContinue).Source }`,
      `  if (-not $__bin) { Write-Error "[AI Terminal] claude 命令未找到"; return }`,
      `  & $__bin --settings '${psEscapedPath}' @args`,
      `}`,
      `function global:cc { claude @args }`,
      `Write-Host "[AI Terminal] 已激活模型: ${modelConfig.name} (${modelConfig.ANTHROPIC_MODEL})"`,
    ].join("; ");

    // Bash wrapper：写入 wrapper 脚本到临时目录并加入 PATH
    const escapedForBash = mergedPath.replace(/"/g, '\\"');
    const bashClaudeWrapper = [
      `export CC_MERGED_SETTINGS="${escapedForBash}"`,
      `claude() { command claude --settings "${escapedForBash}" "$@"; }`,
      `cc() { claude "$@"; }`,
    ].join("\n");

    return { mergedSettingsPath: mergedPath, envVars, psClaudeWrapper, bashClaudeWrapper };
  } catch (err) {
    console.error("[ModelManager] mergeSettings failed:", err);
    return null;
  }
}

// ─── ModelManager ───

export class ModelManager {
  private modelsDir: string;
  private globalSettingsPath: string;

  constructor(homeDir: string) {
    this.modelsDir = path.join(homeDir, '.claude', 'models');
    this.globalSettingsPath = path.join(homeDir, '.claude', 'settings.json');
    this.ensureDir();
  }

  /** 确保 models 目录存在 */
  private ensureDir(): void {
    if (!fs.existsSync(this.modelsDir)) {
      fs.mkdirSync(this.modelsDir, { recursive: true });
    }
  }

  /** 返回 models 目录路径 */
  getModelsDir(): string {
    return this.modelsDir;
  }

  /** 返回全局 settings.json 路径 */
  getGlobalSettingsPath(): string {
    return this.globalSettingsPath;
  }

  /** 扫描所有模型配置文件 */
  listModels(): ModelConfig[] {
    try {
      const files = fs.readdirSync(this.modelsDir);
      const models: ModelConfig[] = [];
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const config = this.readModelFile(file);
        if (config) models.push(config);
      }
      return models;
    } catch {
      return [];
    }
  }

  /** 获取单个模型配置 */
  getModel(name: string): ModelConfig | null {
    return this.readModelFile(`${name}.json`);
  }

  /** 保存模型配置（创建或更新），自动处理 DeepSeek 特殊配置 */
  saveModel(config: ModelConfig): void {
    const filePath = path.join(this.modelsDir, `${config.name}.json`);
    const data: Record<string, unknown> = {};

    // 必填字段
    data.ANTHROPIC_AUTH_TOKEN = config.ANTHROPIC_AUTH_TOKEN;
    data.ANTHROPIC_BASE_URL = config.ANTHROPIC_BASE_URL;

    // DeepSeek 自动检测：补 [1m] 后缀
    let modelId = config.ANTHROPIC_MODEL;
    const isDS = isDeepSeekApi(config.ANTHROPIC_BASE_URL);
    if (isDS) {
      modelId = ensure1MSuffix(modelId);
      const subagent = config.CLAUDE_CODE_SUBAGENT_MODEL
        ? ensure1MSuffix(config.CLAUDE_CODE_SUBAGENT_MODEL)
        : undefined;
      const haiku = config.ANTHROPIC_DEFAULT_HAIKU_MODEL
        ? ensure1MSuffix(config.ANTHROPIC_DEFAULT_HAIKU_MODEL)
        : undefined;

      data.ANTHROPIC_DEFAULT_OPUS_MODEL = modelId;
      data.ANTHROPIC_DEFAULT_SONNET_MODEL = modelId;
      data.ANTHROPIC_DEFAULT_HAIKU_MODEL = haiku || subagent || modelId;
      data.CLAUDE_CODE_SUBAGENT_MODEL = subagent || data.ANTHROPIC_DEFAULT_HAIKU_MODEL;

      data.CLAUDE_CODE_EFFORT_LEVEL = config.CLAUDE_CODE_EFFORT_LEVEL || "max";
      data.CLAUDE_CODE_AUTO_COMPACT_WINDOW = config.CLAUDE_CODE_AUTO_COMPACT_WINDOW || "400000";
    } else {
      if (config.ANTHROPIC_DEFAULT_OPUS_MODEL) data.ANTHROPIC_DEFAULT_OPUS_MODEL = config.ANTHROPIC_DEFAULT_OPUS_MODEL;
      if (config.ANTHROPIC_DEFAULT_SONNET_MODEL) data.ANTHROPIC_DEFAULT_SONNET_MODEL = config.ANTHROPIC_DEFAULT_SONNET_MODEL;
      if (config.ANTHROPIC_DEFAULT_HAIKU_MODEL) data.ANTHROPIC_DEFAULT_HAIKU_MODEL = config.ANTHROPIC_DEFAULT_HAIKU_MODEL;
      if (config.CLAUDE_CODE_SUBAGENT_MODEL) data.CLAUDE_CODE_SUBAGENT_MODEL = config.CLAUDE_CODE_SUBAGENT_MODEL;
      if (config.CLAUDE_CODE_EFFORT_LEVEL) data.CLAUDE_CODE_EFFORT_LEVEL = config.CLAUDE_CODE_EFFORT_LEVEL;
      if (config.CLAUDE_CODE_AUTO_COMPACT_WINDOW) data.CLAUDE_CODE_AUTO_COMPACT_WINDOW = config.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
    }

    data.ANTHROPIC_MODEL = modelId;
    if (config.SUBAGENT_AUTH_TOKEN) data.SUBAGENT_AUTH_TOKEN = config.SUBAGENT_AUTH_TOKEN;
    if (config.SUBAGENT_BASE_URL) data.SUBAGENT_BASE_URL = config.SUBAGENT_BASE_URL;
    data.skipWebFetchPreflight = config.skipWebFetchPreflight ?? true;

    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  /** 删除模型配置 */
  deleteModel(name: string): void {
    const filePath = path.join(this.modelsDir, `${name}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }

  /** 从模型配置提取环境变量（用于注入到 shell / SDK 进程） */
  getModelEnvVars(config: ModelConfig): Record<string, string> {
    const env: Record<string, string> = {};
    if (config.ANTHROPIC_AUTH_TOKEN) env.ANTHROPIC_AUTH_TOKEN = config.ANTHROPIC_AUTH_TOKEN;
    if (config.ANTHROPIC_BASE_URL) env.ANTHROPIC_BASE_URL = config.ANTHROPIC_BASE_URL;
    if (config.ANTHROPIC_MODEL) env.ANTHROPIC_MODEL = config.ANTHROPIC_MODEL;
    if (config.ANTHROPIC_DEFAULT_OPUS_MODEL) env.ANTHROPIC_DEFAULT_OPUS_MODEL = config.ANTHROPIC_DEFAULT_OPUS_MODEL;
    if (config.ANTHROPIC_DEFAULT_SONNET_MODEL) env.ANTHROPIC_DEFAULT_SONNET_MODEL = config.ANTHROPIC_DEFAULT_SONNET_MODEL;
    if (config.ANTHROPIC_DEFAULT_HAIKU_MODEL) env.ANTHROPIC_DEFAULT_HAIKU_MODEL = config.ANTHROPIC_DEFAULT_HAIKU_MODEL;
    if (config.CLAUDE_CODE_SUBAGENT_MODEL) env.CLAUDE_CODE_SUBAGENT_MODEL = config.CLAUDE_CODE_SUBAGENT_MODEL;
    if (config.CLAUDE_CODE_EFFORT_LEVEL) env.CLAUDE_CODE_EFFORT_LEVEL = config.CLAUDE_CODE_EFFORT_LEVEL;
    if (config.CLAUDE_CODE_AUTO_COMPACT_WINDOW) env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = config.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
    if (config.SUBAGENT_AUTH_TOKEN) env.SUBAGENT_AUTH_TOKEN = config.SUBAGENT_AUTH_TOKEN;
    if (config.SUBAGENT_BASE_URL) env.SUBAGENT_BASE_URL = config.SUBAGENT_BASE_URL;
    return env;
  }

  /** 创建合并后的 settings（cc_start 的 create_merged_settings） */
  createMergedSettings(config: ModelConfig): MergedSettingsResult | null {
    return mergeSettings(this.globalSettingsPath, config);
  }

  /** 读取单个模型文件，兼容 env 嵌套和顶层两种格式 */
  private readModelFile(filename: string): ModelConfig | null {
    try {
      const filePath = path.join(this.modelsDir, filename);
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(content);

      // 兼容 env 嵌套格式：如果顶层没有 ANTHROPIC_MODEL 但 data.env 有，则从 env 读取
      const source = data.ANTHROPIC_MODEL ? data : (data.env || data);
      const name = filename.replace(/\.json$/, '');

      // 顶层字段也可能存在（如 skipWebFetchPreflight, SUBAGENT_*)
      const topLevel = data;

      return {
        name,
        ANTHROPIC_AUTH_TOKEN: source.ANTHROPIC_AUTH_TOKEN || '',
        ANTHROPIC_BASE_URL: source.ANTHROPIC_BASE_URL || '',
        ANTHROPIC_MODEL: source.ANTHROPIC_MODEL || '',
        ANTHROPIC_DEFAULT_OPUS_MODEL: source.ANTHROPIC_DEFAULT_OPUS_MODEL,
        ANTHROPIC_DEFAULT_SONNET_MODEL: source.ANTHROPIC_DEFAULT_SONNET_MODEL,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: source.ANTHROPIC_DEFAULT_HAIKU_MODEL,
        CLAUDE_CODE_SUBAGENT_MODEL: source.CLAUDE_CODE_SUBAGENT_MODEL || topLevel.CLAUDE_CODE_SUBAGENT_MODEL,
        CLAUDE_CODE_EFFORT_LEVEL: source.CLAUDE_CODE_EFFORT_LEVEL || topLevel.CLAUDE_CODE_EFFORT_LEVEL,
        CLAUDE_CODE_AUTO_COMPACT_WINDOW: source.CLAUDE_CODE_AUTO_COMPACT_WINDOW || topLevel.CLAUDE_CODE_AUTO_COMPACT_WINDOW,
        SUBAGENT_AUTH_TOKEN: source.SUBAGENT_AUTH_TOKEN || topLevel.SUBAGENT_AUTH_TOKEN,
        SUBAGENT_BASE_URL: source.SUBAGENT_BASE_URL || topLevel.SUBAGENT_BASE_URL,
        skipWebFetchPreflight: topLevel.skipWebFetchPreflight ?? source.skipWebFetchPreflight,
      };
    } catch {
      return null;
    }
  }
}
