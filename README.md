# Obsidian AI Terminal

一款为 Obsidian 打造的嵌入式终端插件，集成 AI 流式文字渐显动效，让你在编辑笔记时实时掌握文件变更。

## 功能特性

### 1. 嵌入式终端
- **多标签页**：支持同时打开多个终端会话，轻松切换不同工作目录
- **自动识别目录**：根据当前活跃文件自动定位到项目目录（Vault 第一层子目录）
- **工作区选择器**：点击 workspace 按钮快速切换终端工作目录
- **拖拽支持**：将文件拖入终端可自动粘贴文件路径
- **复制粘贴**：支持 `Ctrl+C` 复制选中内容，`Ctrl+V` 或右键粘贴

### 2. AI 流式文字渐显动效
插件内置四种精心设计的文字渐显动画，根据内容变更程度自动匹配：

| 动效 | 场景 | 描述 |
|------|------|------|
| **Sweep** | 新建文件 | 柔滑渐显，营造续写感 |
| **Ink** | 小改动 (<100字符) | 墨水浸润，润色感 |
| **Trace** | 中改动 (100-800字符) | 引导追踪，修改感 |
| **Flip** | 大改动 (>800字符) | 优雅翻转，替换感 |

### 3. 实时掌握修改内容
- 当 AI 或外部程序修改笔记内容时，变更部分会自动高亮显示
- 通过动画效果直观感知文件的改动范围和程度
- 无需对比视图即可快速定位变更内容

## 安装方法

### 方式一：手动安装

1. 下载本插件的 release 包并解压
2. 将解压后的文件夹复制到 Obsidian 插件目录：
   ```
   <你的Vault>/.obsidian/plugins/obsidian-ai-terminal/
   ```
3. 在 Obsidian 设置中启用插件

### 方式二：开发构建

```powershell
npm install
npm run build
npm run stage
```

构建完成后，将 `stage/obsidian-ai-terminal` 目录复制到 Obsidian 插件目录。

## 使用方法

### 打开终端
- 点击左侧边栏的 **终端图标**
- 或使用命令面板：`Open AI Terminal`

### 终端操作
- **新建标签**：点击标签栏的 `+` 按钮
- **切换标签**：点击标签名称
- **关闭标签**：点击标签上的 `×` 按钮
- **切换工作目录**：点击右上角的 `workspace` 按钮选择新目录

### 快捷键
| 快捷键 | 功能 |
|--------|------|
| `Ctrl+C`（选中时） | 复制选中内容到剪贴板 |
| `Ctrl+V` | 粘贴剪贴板内容 |
| `右键` | 粘贴剪贴板内容 |

## 技术栈

- **Obsidian API**: 插件框架与视图管理
- **@xterm/xterm**: 终端渲染引擎
- **node-pty**: 真实 shell 会话管理
- **CodeMirror 6**: 编辑器扩展与动画效果

## 项目结构

```
src/
├── main.ts              # 插件入口与命令注册
├── terminal-view.ts     # 终端视图实现
├── terminal-session.ts  # node-pty 会话封装
├── streaming-extension.ts  # AI 流式动效扩展
├── platform.ts          # 平台与 Shell 适配
├── runtime.ts           # 运行时加载
├── dir-suggest-modal.ts # 目录选择弹窗
└── types.ts             # 类型定义
```

## 限制说明

- **仅支持桌面端**：由于依赖 node-pty 原生模块，此插件仅适用于 Obsidian 桌面版
- **Windows 优先**：默认使用 PowerShell，其他平台会自动适配系统默认 Shell
- **单 Vault 实例**：每个 Vault 独立维护终端会话

## 开发

```powershell
# 安装依赖
npm install

# 类型检查
npm run check

# 开发构建
npm run dev

# 生产构建
npm run build

# 生成可测试插件
npm run stage
```

## 作者

**wandaan** - [qiianxuan@gmail.com](mailto:qiianxuan@gmail.com)

---


