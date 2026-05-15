# UI Mode Refactor — 开发计划

> 基于 PRD (phase-0-prd/ui-mode-refactor-spec.md) + 设计文档 (phase-1-design/docs/)
> 版本: 1.0 | 日期: 2026-05-15

## 1. 任务总览

| ID | 名称 | 类型 | 预计行数 | 依赖 | 涉及文件 |
|----|------|------|---------|------|---------|
| C01 | 类型定义 + 设计令牌 | C | ~180 | — | `claude-types.ts`(扩展), `theme/tokens.ts`(新建), `capabilities/types.ts`(新建) |
| C02 | Eastern Minimal 主题系统 | C | ~250 | C01 | `ui-styles.ts`(重写), `ui-icons.ts`(扩展) |
| C03 | UI Shell — TopBar + ModeSwitcher | C | ~220 | C01, C02 | `UIModeView.ts`(重构布局) |
| C04 | 输入系统 — SlashCommandMenu | C | ~200 | C01 | `input/SlashCommandMenu.ts`(新建) |
| C05 | 输入系统 — AtFileMenu | C | ~200 | C01 | `input/AtFileMenu.ts`(新建) |
| C06 | 输入系统 — InputManager | C | ~250 | C04, C05 | `input/InputManager.ts`(新建) |
| C07 | 能力面板 — SkillsPanel | C | ~200 | C01 | `capabilities/SkillsPanel.ts`(新建) |
| C08 | 能力面板 — WorkflowsPanel | C | ~180 | C01 | `capabilities/WorkflowsPanel.ts`(新建) |
| C09 | 能力面板 — MemoryPanel | C | ~220 | C01 | `capabilities/MemoryPanel.ts`(新建) |
| C10 | 上下文感知 — NoteTypeDetector + QuickActions | C | ~220 | C01 | `context/NoteTypeDetector.ts`(新建), `context/QuickActions.ts`(新建) |
| C11 | UIModeView 主集成 | C | ~280 | C02–C10 | `UIModeView.ts`(集成), `ui-components.ts`(扩展) |

## 2. 依赖图

```
C01 (类型+令牌)
 ├── C02 (主题) ──────────┐
 │   ├── C03 (TopBar) ────┤
 │   └────────────────────┤
 ├── C04 (SlashMenu) ──┐  │
 ├── C05 (AtMenu) ────┤  │
 │   └── C06 (InputManager) ┤
 ├── C07 (SkillsPanel) ────┤
 ├── C08 (WorkflowsPanel) ─┤
 ├── C09 (MemoryPanel) ────┤
 ├── C10 (ContextAware) ───┤
 └─────────────────────────┘
                           ↓
                     C11 (UIModeView 主集成)
```

## 3. 执行顺序

**批次 1（基础设施）**: C01
**批次 2（独立模块，可并行）**: C02, C04, C05, C07, C08, C09, C10
**批次 3（组合模块）**: C03, C06
**批次 4（主集成）**: C11

## 4. 各任务详细说明

---

### C01: 类型定义 + 设计令牌

**目标**: 建立所有新模块共享的类型系统和 Eastern Minimal 设计令牌。

**新建文件**:
- `src/ui-mode/theme/tokens.ts` — Eastern Minimal 设计令牌，导出 CSS 变量字符串
- `src/ui-mode/capabilities/types.ts` — 能力面板专用类型

**修改文件**:
- `src/ui-mode/claude-types.ts` — 扩展新增上下文/输入系统类型

**具体内容**:

1. **theme/tokens.ts** (~80 行):
   - 导出 `EASTERN_MINIMAL_TOKENS` 常量（CSS 变量字符串）
   - Layer 0 primitives: `--space-*`, `--text-*`, `--weight-*`, `--radius-*`
   - Layer 1 semantic (dark): `--color-bg`, `--color-surface`, `--color-text`, `--color-accent` 等
   - Layer 1b semantic (light override): `.light` 类覆盖
   - Layer 2 project: `--sidebar-width`, `--top-bar-height` 等
   - Layer 3 components: `--cap-popup-width`, `--menu-max-height` 等
   - 导出 `loadThemeTokens(doc: Document)` 函数

2. **扩展 claude-types.ts** (~50 行):
   - `NoteType = 'draft' | 'code' | 'graph' | 'empty'`
   - `NoteContext { type, filePath, fileName, lineCount, language?, tags? }`
   - `QuickActionDef { id, label, prompt, noteTypes }`
   - `SlashCommandDef { id, label, description, category }`
   - `FileMention { path, name }`
   - `OutgoingMessage { text, mentions }`
   - `MenuItem { id, label, description?, icon? }`
   - `MenuState = 'closed' | 'open'`
   - `InputState { text, mentions, activeMenu, highlightedIndex, isSending }`
   - `CapTab = 'skills' | 'workflows' | 'memory'`

3. **capabilities/types.ts** (~50 行):
   - `SkillDef { id, name, description, enabled, tags, command }`
   - `WorkflowDef { id, name, description, steps, tags, commands }`
   - `MemoryEntry { id, category, label, value? }`

---

### C02: Eastern Minimal 主题系统

**目标**: 将现有 Obsidian 默认样式重写为 Eastern Minimal 风格，注入完整 CSS。

**修改文件**:
- `src/ui-mode/ui-styles.ts` — 完全重写 CSS_CONTENT
- `src/ui-mode/ui-icons.ts` — 新增能力面板相关图标

**具体内容**:

1. **ui-styles.ts 重写** (~200 行 CSS):
   - 调用 `loadThemeTokens()` 注入 Layer 0-3 CSS 变量
   - 组件样式采用新令牌：
     - `.ai-terminal-ui-mode` 容器：使用 `var(--color-bg)`
     - `.ui-mode-header` → `.top-bar` 重命名或适配
     - 消息气泡：温暖色调，赤陶色强调
     - 输入区：`var(--color-surface)` 底色，focus 发光
     - 工具调用卡片：`.tool-card` 内联样式
     - 审批卡片：保持现有结构，换用新令牌
   - 新增组件样式：
     - `.top-bar`, `.agent-badge`, `.mode-switcher`, `.mode-btn`
     - `.context-section`, `.note-type-badge`, `.action-row`, `.action-btn`
     - `.input-zone`, `.input-toolbar`, `.tool-btn`
     - `.cap-popup`, `.input-menu`, `.menu-item`
     - `.mention-chip`, `.input-mentions`
   - 动画：`slide-up 0.2s ease`, `expand-in 0.3s ease`
   - 双主题支持：`:root` 深色 + `:root.light` 浅色

2. **ui-icons.ts 扩展** (~50 行):
   - 新增 `svgSkills()` — 技能图标
   - 新增 `svgWorkflow()` — 工作流图标
   - 新增 `svgMemory()` — 记忆图标
   - 新增 `svgChevronDown()` — 展开箭头
   - 新增 `svgClose()` — 关闭按钮
   - 新增 `svgSettings()` — 设置图标
   - 新增 `svgTerminal()` — 终端图标

---

### C03: UI Shell — TopBar + ModeSwitcher

**目标**: 重构 UIModeView 顶部为 TopBar 布局，包含 AgentBadge、模式切换器。

**修改文件**:
- `src/ui-mode/UIModeView.ts` — 重构 `renderTabBar()` + 新增 TopBar 渲染

**具体内容** (~220 行):

1. **TopBar 渲染**:
   - AgentBadge：信号点 + "Claude" 文字（赤陶色 monospace）
   - ModeSwitcher：两档切换（对话/终端）
     - 「对话」active 时高亮
     - 「终端」点击触发 `switchToTerminal()`
   - SettingsButton：齿轮图标，打开插件设置

2. **模式切换逻辑**:
   - `switchToTerminal()`: 调用 `leaf.setViewState({ type: TERMINAL_VIEW_TYPE, state: { sessionId } })`
   - `switchToChat()`: 从 TerminalView 回调
   - 切换时保持 session 上下文

3. **TabBar 重构**:
   - 将现有 TabBar 从顶部独立行合并到 TopBar 之下
   - Tab 按钮样式适配 Eastern Minimal 风格

---

### C04: 输入系统 — SlashCommandMenu

**目标**: 实现 `/` 斜杠命令弹出菜单，支持键盘导航和过滤。

**新建文件**:
- `src/ui-mode/input/SlashCommandMenu.ts`

**具体内容** (~200 行):

1. **类结构**:
   ```
   class SlashCommandMenu {
     private containerEl: HTMLDivElement
     private menuEl: HTMLDivElement
     private items: SlashCommandDef[]
     private filteredItems: SlashCommandDef[]
     private highlightedIndex: number
     private isOpen: boolean

     constructor(parentEl: HTMLElement)
     open(query: string): void
     close(): void
     filter(query: string): void
     moveUp(): void
     moveDown(): void
     selectCurrent(): SlashCommandDef | null
     onItemSelected(callback: (cmd: SlashCommandDef) => void): void
   }
   ```

2. **预设命令列表**:
   - `/help`, `/skill`, `/memory`, `/clear`, `/compact`, `/cost`, `/model`, `/doctor`

3. **交互逻辑**:
   - 输入 `/` 时打开，显示所有命令
   - 继续输入过滤：`/sk` → 过滤出 `/skill`
   - `↑/↓` 导航，`Tab/Enter` 选中
   - `Escape` 关闭
   - 选中后替换输入框内容为命令文本，光标移到末尾

4. **样式**:
   - 菜单宽度 280px，max-height 240px
   - 定位：`position: absolute; bottom: 100%; left: var(--space-md)`
   - 命令名赤陶色 monospace，描述灰色

---

### C05: 输入系统 — AtFileMenu

**目标**: 实现 `@` 文件引用弹出菜单，选中后生成 MentionChip。

**新建文件**:
- `src/ui-mode/input/AtFileMenu.ts`

**具体内容** (~200 行):

1. **类结构**:
   ```
   class AtFileMenu {
     private containerEl: HTMLDivElement
     private menuEl: HTMLDivElement
     private allFiles: FileItem[]
     private filteredFiles: FileItem[]
     private highlightedIndex: number
     private isOpen: boolean

     constructor(parentEl: HTMLElement, app: App)
     open(query: string): void
     close(): void
     filter(query: string): void
     moveUp(): void
     moveDown(): void
     selectCurrent(): FileItem | null
     onItemSelected(callback: (file: FileItem) => void): void
   }
   ```

2. **文件列表来源**:
   - 使用 `app.vault.getFiles()` 获取项目文件
   - 过滤掉 `.obsidian` 目录
   - 显示文件名 + 路径 + 类型提示

3. **交互逻辑**:
   - 输入 `@` 时打开，显示最近文件
   - 继续输入过滤：`@mai` → 匹配文件名和路径
   - `↑/↓` 导航，`Tab/Enter` 选中
   - 选中后：移除 `@query` 文本，在 MentionChips 区添加 chip

4. **MentionChip 管理**:
   - `renderChip(file: FileItem): HTMLSpanElement`
   - chip 格式：`[文件名 ×]`
   - 点击 × 移除 chip

---

### C06: 输入系统 — InputManager

**目标**: 协调器，整合 SlashCommandMenu、AtFileMenu、InputBar 和 MentionChips。

**新建文件**:
- `src/ui-mode/input/InputManager.ts`

**具体内容** (~250 行):

1. **类结构**:
   ```
   class InputManager {
     private inputEl: HTMLTextAreaElement
     private sendBtn: HTMLButtonElement
     private slashMenu: SlashCommandMenu
     private atMenu: AtFileMenu
     private mentionChipsEl: HTMLDivElement
     private mentions: FileMention[]
     private activeMenu: 'slash' | 'at' | null
     private callbacks: InputCallbacks

     constructor(container: HTMLDivElement, callbacks: InputCallbacks)
     handleInput(): void
     handleKeydown(e: KeyboardEvent): void
     send(): void
     closeAllMenus(): void
     getMentions(): FileMention[]
     clearMentions(): void
   }

   interface InputCallbacks {
     onSend: (text: string, mentions: FileMention[]) => void
     onSlashCommand: (cmd: SlashCommandDef) => void
   }
   ```

2. **InputZone DOM 结构**:
   ```
   .input-zone (position: relative)
   ├── .input-toolbar (技能/工作流/记忆小按钮 — C11 集成)
   ├── .cap-popup × 3 (C11 集成)
   ├── SlashMenu (absolute, above input)
   ├── AtMenu (absolute, above input)
   ├── InputBar
   │   ├── .input-mentions (MentionChips 区)
   │   ├── textarea.input-field
   │   └── button.send-btn
   ```

3. **触发逻辑**:
   - `handleInput()`: 检测 `/` 和 `@` 触发
     - 以 `/` 开头且无空格 → 打开 SlashMenu
     - `@` 在当前单词开头 → 打开 AtMenu
     - 其他情况 → 关闭所有菜单
   - `handleKeydown()`:
     - 菜单打开时：`↑/↓` 导航，`Tab/Enter` 选中，`Escape` 关闭
     - 菜单关闭时：`Enter` 发送，`Shift+Enter` 换行

4. **TextArea 行为**:
   - 自动高度（max 120px）
   - `focus` 时边框发光
   - placeholder: "输入 '/' 唤出快捷指令，'@' 引用文件..."

5. **SendButton 状态**:
   - disabled（灰色）：输入框为空且无 mentions
   - active（赤陶色）：有内容
   - sending（spinner）：消息发送中

---

### C07: 能力面板 — SkillsPanel

**目标**: 实现技能库面板，支持 toggle 开关和弹窗模式。

**新建文件**:
- `src/ui-mode/capabilities/SkillsPanel.ts`

**具体内容** (~200 行):

1. **类结构**:
   ```
   class SkillsPanel {
     private containerEl: HTMLDivElement
     private skills: SkillDef[]
     private expandedId: string | null

     constructor(containerEl: HTMLDivElement)
     render(skills: SkillDef[]): void
     renderPopup(popupEl: HTMLDivElement, skills: SkillDef[]): void
     onToggle(callback: (id: string, enabled: boolean) => void): void
   }
   ```

2. **弹窗模式渲染**:
   - 宽度 260px，max-height 280px
   - 每个 SkillItem：toggle + 名称 + 描述
   - toggle 切换动画 200ms 缓动，激活时赤陶色高亮

3. **独立模式渲染**（为未来扩展预留）:
   - SkillItem 展开显示详细说明 + 命令语法
   - `.cmd-syntax` 样式：monospace, accent 色

4. **数据**:
   - 默认预设：深度小说创作、知识库交叉检索、代码审查
   - 后续从 SDK `skills` 字段动态加载

---

### C08: 能力面板 — WorkflowsPanel

**目标**: 实现工作流面板，卡片网格布局，一键触发。

**新建文件**:
- `src/ui-mode/capabilities/WorkflowsPanel.ts`

**具体内容** (~180 行):

1. **类结构**:
   ```
   class WorkflowsPanel {
     private containerEl: HTMLDivElement
     private workflows: WorkflowDef[]

     constructor(containerEl: HTMLDivElement)
     render(workflows: WorkflowDef[]): void
     renderPopup(popupEl: HTMLDivElement, workflows: WorkflowDef[]): void
     onTrigger(callback: (id: string) => void): void
   }
   ```

2. **弹窗模式渲染**:
   - 每个 WorkflowItem：标题 + 描述 + 步骤数
   - 点击触发工作流

3. **卡片详情**（展开模式）:
   - 步骤序列 + 命令映射
   - hover 微浮起 + 发光边框（赤陶色）

4. **触发流**:
   - 点击「触发」→ 构造复合 prompt → 通过 callback 发送

---

### C09: 能力面板 — MemoryPanel

**目标**: 实现记忆管理面板，标签云 + 搜索 + 添加/删除。

**新建文件**:
- `src/ui-mode/capabilities/MemoryPanel.ts`

**具体内容** (~220 行):

1. **类结构**:
   ```
   class MemoryPanel {
     private containerEl: HTMLDivElement
     private entries: MemoryEntry[]
     private searchQuery: string

     constructor(containerEl: HTMLDivElement)
     render(entries: MemoryEntry[]): void
     renderPopup(popupEl: HTMLDivElement, entries: MemoryEntry[]): void
     onAdd(callback: (label: string) => void): void
     onRemove(callback: (id: string) => void): void
   }
   ```

2. **弹窗模式渲染**:
   - 标签分类：用户偏好、项目上下文、反馈记录
   - 每个标签可删除（×）
   - 底部添加行：输入框 + 添加按钮

3. **搜索过滤**:
   - 顶部搜索框
   - 前端过滤标签列表

4. **交互流**:
   - 添加：调用 `/memory add "{label}"`
   - 删除：调用 `/memory remove "{label}"`

---

### C10: 上下文感知 — NoteTypeDetector + QuickActions

**目标**: 检测当前笔记类型，动态生成快捷操作按钮。

**新建文件**:
- `src/ui-mode/context/NoteTypeDetector.ts`
- `src/ui-mode/context/QuickActions.ts`

**具体内容** (~220 行):

1. **NoteTypeDetector.ts** (~100 行):
   ```
   class NoteTypeDetector {
     private app: App
     private currentContext: NoteContext | null

     constructor(app: App)
     detect(view: View): NoteContext | null
     onContextChange(callback: (ctx: NoteContext | null) => void): void
   }
   ```

   - 检测规则：
     - `empty`: 文件内容 < 10 字符
     - `code`: 扩展名为 .ts/.js/.py/.rs 等
     - `graph`: Obsidian 视图为 graph view
     - `draft`: 默认（有内容的 Markdown）
   - 触发时机：`workspace.on('active-leaf-change')`

2. **QuickActions.ts** (~120 行):
   ```
   class QuickActions {
     private containerEl: HTMLDivElement
     private badgeEl: HTMLDivElement
     private actionRowEl: HTMLDivElement

     constructor(containerEl: HTMLDivElement)
     update(noteContext: NoteContext | null): void
     onAction(callback: (action: QuickActionDef) => void): void
   }
   ```

   - 预设操作映射（draft/code/graph/empty）
   - 渲染 NoteTypeBadge + ActionRow
   - 点击按钮 → loading 状态 → 构造 prompt → callback 发送
   - 笔记类型不变时不更新（避免闪烁）

---

### C11: UIModeView 主集成

**目标**: 将所有模块集成到 UIModeView，完成整体布局。

**修改文件**:
- `src/ui-mode/UIModeView.ts` — 集成新模块
- `src/ui-mode/ui-components.ts` — 新增 ToolCard、ContextSection 渲染

**具体内容** (~280 行):

1. **布局重构**:
   ```
   UIModeView
   ├── TopBar (C03)
   │   ├── AgentBadge
   │   ├── ModeSwitcher (对话/终端)
   │   └── Actions (能力面板按钮 + 设置)
   ├── TabBar (现有，适配新样式)
   ├── ContextSection (C10)
   │   ├── NoteTypeBadge
   │   └── ActionRow
   ├── ChatArea (现有消息区)
   └── InputZone (C06)
       ├── InputToolbar (技能/工作流/记忆按钮)
       │   └── CapPopup × 3 (C07/C08/C09)
       ├── SlashMenu (C04)
       ├── AtMenu (C05)
       ├── MentionChips
       └── InputBar
   ```

2. **集成点**:
   - `onOpen()` 中初始化所有模块
   - 注册 `workspace.on('active-leaf-change')` 事件
   - InputManager.onSend → ClaudeSDKProvider.sendMessage
   - InputManager.onSlashCommand → ClaudeSDKProvider.executeCommand
   - SkillsPanel.onToggle → 执行 `/skill activate/deactivate`
   - WorkflowsPanel.onTrigger → 构造 prompt 发送
   - MemoryPanel.onAdd/onRemove → 执行 `/memory add/remove`
   - QuickActions.onAction → InputManager.sendContextAction
   - ContextSection 更新

3. **onClose() 清理**:
   - 注销 workspace 事件
   - 销毁所有模块实例
   - 保存状态

4. **向后兼容**:
   - 保留现有 Tab 管理逻辑
   - 保留现有 SDK 回调处理
   - 保留 History/Commands 面板功能

## 5. 风险与注意事项

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| ui-styles.ts 重写影响现有样式 | 高 | 保持 CSS class 名称兼容，渐进迁移 |
| Obsidian API 限制 | 中 | 使用 createEl/createDiv，不用 innerHTML 构建主要结构 |
| 性能：菜单频繁过滤 | 低 | 使用 requestAnimationFrame 节流 |
| 双主题一致性 | 中 | CSS 变量覆盖机制，不写硬编码颜色 |
| 向后兼容 TerminalView | 高 | ModeSwitcher 使用 leaf.setViewState，不改变 TerminalView 代码 |

## 6. 验收标准

- [ ] `npm run check` 零类型错误
- [ ] `npm run build` 构建成功
- [ ] TopBar 显示 AgentBadge + ModeSwitcher
- [ ] 对话/终端模式切换正常
- [ ] `/` 斜杠命令菜单可弹出、过滤、选择
- [ ] `@` 文件引用菜单可弹出、过滤、选择、生成 chip
- [ ] 能力面板三个弹窗可独立打开/关闭
- [ ] 上下文感知按钮根据笔记类型动态生成
- [ ] 深色/浅色主题正确切换
- [ ] 现有 TerminalView 功能不受影响
