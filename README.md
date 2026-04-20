# Obsidian AI Terminal

> **中文** | [English](./README.en.md)

在 Obsidian 中无缝嵌入终端，让你在熟悉的笔记环境中直接使用 **Claude Code、Codex、OpenCode、Kimi Code、Qoder** 等主流 AI CLI 编程工具，实现 AI 编程与知识管理的完美融合。

![Demo](resources/demo_video.gif)

## 核心特性

### 🖥️ 嵌入式终端 - 零迁移成本
- **完全兼容**：终端支持任意命令行工具，无需特别配置
- **即开即用**：直接运行你熟悉的 AI CLI 应用（Claude Code / Codex / OpenCode / Kimi Code / Qoder 等）
- **原汁原味**：100% 还原终端体验，快捷键、交互习惯完全不变
- **多标签页 & 多窗口**：无限制开启多个终端标签和窗口，在同一仓库中同时运行多个 AI 会话。配合 [cc_start](https://github.com/wandanan/cc_start.git) 使用更舒适（支持在不同终端中同时使用不同模型）

### ✨ AI 流式文字渐显动效
当 AI 生成或修改笔记内容时，插件自动播放优雅的渐显动画，让你实时感知内容变更：

| 动效 | 场景 | 描述 |
|------|------|------|
| **Sweep** | 新建文件 | 柔滑渐显，营造续写感 |
| **Ink** | 小改动 (<100字符) | 墨水浸润，润色感 |
| **Trace** | 中改动 (100-800字符) | 引导追踪，修改感 |
| **Flip** | 大改动 (>800字符) | 优雅翻转，替换感 |

### 📝 AI + 笔记的无缝创作体验
- **边聊边记**：AI 对话与笔记编辑在同一窗口，上下文不丢失
- **实时感知**：文件被 AI 修改时，变更内容以动画高亮呈现
- **内容沉淀**：AI 生成的内容直接落入 Obsidian 知识库，自动形成结构化文档
- **双向联动**：终端中操作文件 ↔ 笔记中查看编辑，丝滑切换

## 支持的 AI CLI 工具

本插件的终端完全兼容以下 AI 编程助手（及任何命令行工具）：

| 工具 | 官网 | 说明 |
|------|------|------|
| **Claude Code** | https://claude.ai/code | Anthropic 官方 CLI |
| **Codex** | https://github.com/openai/codex | OpenAI 官方编码工具 |
| **OpenCode** | https://github.com/opencode-ai/opencode | 开源 AI 编程助手 |
| **Kimi Code** | https://www.moonshot.cn/ | 月之暗面 Kimi CLI |
| **Qoder** | https://github.com/invoker/qoder | 轻量级 AI 代码助手 |
| **Aider** | https://aider.chat/ | 多模型支持的结对编程工具 |
| **Continue** | https://continue.dev/ | 开源 AI 代码助手 |

**无需配置**：直接在终端输入 `claude`、`codex`、`kimi` 等命令即可使用，与你平时的终端操作完全一致。

## 安装方法

### 方式一：手动安装

1. 下载本插件的 release 包并解压
2. 将解压后的文件夹复制到 Obsidian 插件目录：
   ```
   <你的Vault>/.obsidian/plugins/obsidian-ai-terminal/
   ```
3. 在 Obsidian 设置 → 社区插件中启用 **AI Terminal**

### 方式二：开发构建

```powershell
git clone <仓库地址>
cd obsidian-ai-terminal
npm install
npm run build
npm run stage
```

将 `stage/obsidian-ai-terminal` 目录复制到 Obsidian 插件目录。

## 使用指南

### 打开终端
- 点击左侧边栏的 **终端图标** (terminal-square)
- 或使用命令面板：`Open AI Terminal`

### 启动 AI 助手
在终端中直接输入你已安装的 AI CLI 命令：
```bash
# Claude Code
claude

# OpenAI Codex
codex

# Kimi Code
kimi

# 或其他任意命令...
```

### 终端操作
- **新建标签**：点击 `+` 按钮，可同时运行多个 AI 会话
- **切换标签**：点击标签名称在不同会话间切换
- **切换目录**：点击 `workspace` 按钮选择项目目录
- **拖拽文件**：将文件拖入终端自动粘贴路径

### 快捷键
| 快捷键 | 功能 |
|--------|------|
| `Ctrl+C`（选中时） | 复制选中内容 |
| `Ctrl+V` | 粘贴剪贴板内容 |
| `右键` | 粘贴 |
| `Ctrl+Shift+C` | 在终端中打开新标签（取决于 Shell 配置）|

### 最佳实践：AI 辅助笔记创作

1. **文档生成**：在终端用 AI 助手生成内容，直接输出到 Obsidian 笔记目录
2. **实时编辑**：让 AI 修改当前笔记，通过 Trace/Flip 动效实时查看变更
3. **知识整理**：用 AI 分析 Vault 中的笔记，提取关键词、生成摘要
4. **代码+文档**：边写代码边维护文档，AI 辅助双向同步

## 示例工作流

```bash
# 1. 启动 Claude Code
claude

# 2. 让 AI 读取当前项目笔记并生成周报
> 请读取 notes/projects/ 下的文件，生成一份本周工作周报

# 3. 将生成的周报保存到 Obsidian
> 将周报保存到 notes/reports/weekly-2024-01.md

# 4. 在 Obsidian 中查看，Ink/Sweep 动效优雅呈现新内容
```

## 技术实现

- **@xterm/xterm**: 专业级终端渲染引擎，确保终端兼容性
- **node-pty**: 真实 Shell 进程，支持所有 TUI 应用
- **CodeMirror 6 扩展**: 流式文字动画集成于编辑器核心
- **Obsidian API**: 深度集成工作区与文件系统

## 限制说明

- **桌面端 only**：依赖 node-pty 原生模块，暂不支持移动端
- **Shell 支持**：Windows 默认 PowerShell，macOS/Linux 默认 bash/zsh

## 项目结构

```
src/
├── main.ts              # 插件入口
├── terminal-view.ts     # 多标签终端视图
├── terminal-session.ts  # node-pty 会话管理
├── streaming-extension.ts  # 四种渐显动效实现
├── platform.ts          # 跨平台 Shell 适配
└── dir-suggest-modal.ts # 工作目录选择器
```

## 开发

```powershell
npm install    # 安装依赖
npm run check  # 类型检查
npm run dev    # 开发构建（监听）
npm run build  # 生产构建
npm run stage  # 生成可测试插件
```

## 作者

**wandaan** - [qiianxuan@gmail.com](mailto:qiianxuan@gmail.com)

---

*让 AI 编程助手与 Obsidian 知识库无缝协作，重塑你的创作工作流。*
