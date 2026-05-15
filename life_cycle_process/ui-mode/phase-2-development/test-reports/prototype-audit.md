# UI Mode 重构 — 原型审计报告

> 日期: 2026-05-15
> 范围: 01-chat-mode.html 原型 vs 当前实现
> 参考: prototype-spec.md v1.1

---

## A. DOM 结构差异

### 原型 DOM 树 (01-chat-mode.html)

```
.prototype-wrapper
  ├── .top-bar
  │   ├── .agent-badge (信号点 + "Claude")
  │   ├── .mode-switcher (对话/终端)
  │   └── .top-bar-actions (设置 ⚙)
  ├── .context-section
  │   ├── .note-type-badge
  │   └── .action-row (续写/提炼大纲/润色/关联前文卡片)
  ├── .chat-area (消息流)
  │   ├── .message.ai → .message-bubble (含 .tool-card)
  │   └── .message.user → .message-bubble
  └── .input-zone (position: relative)
      ├── .input-toolbar (技能/工作流/记忆 按钮)
      ├── .cap-popup#pnl-skills (技能弹窗)
      │   └── .skill-item → .toggle.on + .skill-name + .skill-desc
      ├── .cap-popup#pnl-workflows (工作流弹窗)
      │   └── .wf-item → .wf-title + .wf-meta
      ├── .cap-popup#pnl-memory (记忆弹窗)
      │   ├── .tag-category-label (用户偏好/项目上下文)
      │   ├── .tag-cloud → .tag + .tag-remove
      │   └── .add-row → .input-field + .add-btn
      ├── .input-menu#slashMenu (快捷指令)
      │   ├── .input-menu-header
      │   └── .menu-item (7 项: /skill, /memory, /compact, ...)
      ├── .input-menu#atMenu (引用文件)
      │   ├── .input-menu-header
      │   └── .menu-item (7 个文件)
      └── .input-bar
          ├── .input-mentions (chip 容器)
          ├── .input-field (placeholder)
          └── .send-btn .disabled
```

### 实际 DOM 树 (UIModeView.ts + InputManager + panels)

```
.ai-terminal-ui-mode
  ├── .top-bar
  │   ├── .agent-badge (信号点 + "Claude")
  │   ├── .mode-switcher (对话/终端)
  │   └── .top-bar-actions
  │       ├── [新增] skills icon-btn (占位, 无功能)
  │       └── settings icon-btn
  ├── .ui-mode-tab-bar [原型无此元素]
  │   ├── .ui-mode-tab-buttons (.ui-mode-tab-btn * N)
  │   └── .ui-mode-tab-actions (.ui-mode-tab-add + 工作目录按钮)
  ├── .context-section (初始化时 display:none)
  │   ├── .note-type-badge
  │   └── .action-row
  ├── .ui-mode-surface
  │   └── .ui-mode-tab-container * N
  │       └── .ui-mode-messages (聊天消息)
  └── .input-zone
      ├── .cap-popup-container [新增层级, 原型无此容器]
      │   ├── .cap-popup (技能)
      │   ├── .cap-popup (工作流)
      │   └── .cap-popup (记忆)
      ├── .input-toolbar (技能/工作流/记忆)
      │   └── .input-extra-btns [新增, 原型无]
      │       ├── History 按钮 [新增]
      │       ├── Commands 按钮 [新增]
      │       └── Auto/Manual 按钮 [新增]
      ├── .input-mentions
      ├── .input-bar
      │   ├── .input-field (textarea)
      │   └── .send-btn
      └── .input-menu (slash / @ 菜单) [通过 SlashCommandMenu/AtFileMenu 生成]
```

### 关键差异点

| 项目 | 原型 | 实现 | 说明 |
|------|------|------|------|
| Tab 栏 | 无（单对话） | 有多 Tab 系统 | 原型未设计多 Tab，实现的 Tab 栏是扩展功能 |
| Chat area 层级 | 直接 .chat-area | .ui-mode-surface > .ui-mode-tab-container > .ui-mode-messages | 多 Tab 需要额外容器层 |
| Cap popups 位置 | 在 .input-zone 内直排 | 在 .cap-popup-container 内 | 实现多套了一层容器 |
| Input extra btns | 无 | History / Commands / Permission | 实现新增的控制按钮 |
| Skill 弹出内容 | .skill-item + .toggle (div) | .cap-skill-item + .cap-toggle-switch (checkbox) | 实现使用 checkbox 而非 div |
| 消息容器类名 | .message + .message-bubble | .ui-user-msg + .ui-user-bubble / .ui-ai-turn | 完全不同的 CSS 命名体系 |

---

## B. 功能差异

### B1. 原型有但实现缺失的功能

| 功能 | 原型位置 | 缺失影响 | 优先级 |
|------|---------|---------|--------|
| 工具调用可展开卡片 (.tool-card) | AI 气泡内可点击展开 | AI 回复中的工具调用以纯行内形式渲染，无展开/折叠功能 | 中 — 影响用户体验 |
| 工具卡片审批按钮 | .tool-card-body 中有 approve/reject 按钮 | 实现使用独立的 .ui-approval-card，功能已覆盖但样式不同 | 低 — 风格差异 |
| 信号点脉冲呼吸动画 | .signal-dot 有 pulse-breathe animation | 实现仅用颜色变化，无呼吸动画 | 低 |
| 消息 enter 动画 | msg-enter 0.5s 缓出 | 实现用 slide-up 0.2s ease-spring | 低 — 风格差异 |
| 消息气泡 hover 高亮 | .message.ai .message-bubble:hover 有 border-color 变化 | 实现中 .ui-ai-turn 无 hover 效果 | 低 |
| 输入框 focus 发光 | .input-field:focus 仅 border-color 变化 | 实现有 box-shadow 0 0 0 2px accent-soft | 实现更强，无问题 |
| 发送按钮状态 (disabled styling) | .send-btn.disabled 不同样式 | 实现类似，但样式细节不同 | 低 |
| 发送按钮点击 scale(0.95) | 有 :active transform | 实现有相同效果 | OK |
| Action btn loading 旋转 | ::after 伪元素 spinner | 实现有相同 | OK |

### B2. 实现有但原型不存在的功能

| 功能 | 实现位置 | 评估 |
|------|---------|------|
| 多 Tab 系统 | UIModeView.ts (ui-mode-tab-bar) | **保留** — 实用功能，需与原型风格统一 |
| Tab 重命名 (双击) | startTabRename() | **保留** — 实用 |
| History 面板 (F5) | toggleHistoryPanel() | **保留** — 实用，但快捷键需重新设计(代替 F5) |
| Commands 面板 | toggleCommandsPanel() | **保留** — 与斜杠菜单互补 |
| Permission mode 切换 | renderInputZone() 中的 Auto/Manual 按钮 | **保留** — 配置功能 |
| 流式状态栏 (token/耗时) | startStatusTracking() | **保留** — 提供反馈 |
| 审批卡 (DeniedToolCall) | renderApprovalCard() | **保留** — 核心功能 |
| 补充指令 (Supplement) | handleTabSupplement() | **保留** — 高级审批功能 |
| Markdown 渲染 | ui-markdown.ts | **保留** — 核心功能 |
| 思考过程折叠块 | ui-comp-thinking | **保留** — 核心功能 |
| Top bar skills 按钮(占位) | renderTopBar() 中 skills icon-btn | **去除** 或 **实现** — 占位按钮属于未完成功能 |
| 代码块复制按钮 | bindCodeCopyButtons() | **保留** |

### B3. 行为不一致

| 行为 | 原型 | 实现 | 建议 |
|------|------|------|------|
| Escape 关闭菜单 | 只关闭菜单 | 关闭菜单 + **清空输入框** (InputManager.ts:304) | **Bug** — 用户只想关闭菜单不应丢失输入 |
| Enter 发送 | 直接发送 | 无内容 + 无 mentions 时不发送 | 一致 |
| 发送后行为 | 清空输入, 清空 mentions | 清空输入, 清空 mentions | 一致 |
| 主题切换 | ☀/☾ 按钮, 切换 .light class | 无实现, 依赖 Obsidian 原生主题 | 实现缺少主题切换 UI |

---

## C. 旧功能残留

| 位置 | 代码 | 说明 | 建议 |
|------|------|------|------|
| UIModeView.ts:139-521 | `TAB_BAR_CSS` 常量 | 使用 Obsidian 变量 (--background-secondary 等) 而非 Eastern Minimal 令牌 | **需重构** — 改用 --color-* 变量体系 |
| UIModeView.ts:684-710 | `renderTabBar()` | 完整的 Tab Bar 渲染，原型无此设计 | **评估** — 如有必要保留，需重新设计位置 |
| UIModeView.ts:731-736 | Top bar skills icon-btn placeholder | 注释写 "Placeholder for future capabilities panel" | **删除或实现** |
| UIModeView.ts:1036-1082 | `buildTab()` 中的遗留字段 | headerStatusEl, headerCwdEl, slashCommands(数组已不在 tab 中更新), isComposing, deniedTools(重复) | **清理** — 未使用的字段应移除 |
| UIModeView.ts:1040-1043 | Tab button + close button 的构建 | 与 `renderTabButton()` 重复逻辑 | **优化** — 多余调用 |
| UIModeView.ts:1800-1811 | `autoTitleFromFirstMessage` | 依赖 Tab 系统，原型无此概念 | **评估** — 如保留 Tab 则保留 |
| UIModeView.ts:1815-1850 | `startTabRename` | 依赖 Tab 系统 | **评估** |
| UIModeView.ts:1852-1979 | History Panel | 原型未设计 | **评估** |
| UIModeView.ts:1981-2068 | Commands Panel | 原型未设计 | **评估** |

---

## D. CSS 样式对照

### D1. 设计令牌差异

| CSS 变量 | 原型 (shared.css) | 实现 (tokens.ts) | 影响 |
|----------|-------------------|------------------|------|
| --space-md | 16px | 12px | 布局间距差异 |
| --space-lg | 24px | 16px | 布局间距差异 |
| --space-xl | 32px | 24px | 布局间距差异 |
| --text-base | 0.875rem | 0.8125rem | 正文字号差异(13px vs 14px) |
| --text-lg | 1rem | 0.9375rem | 标题字号差异 |
| --text-xl | 1.25rem | 1.125rem | 标题字号差异 |
| --text-xs | 0.6875rem | 0.625rem | 小字号差异(11px vs 10px) |
| --radius-md | 6px | 8px | 圆角差异 |
| --radius-lg | 8px | 12px | 大圆角差异 |
| --color-accent-hover | #d9845f | 无 | 原型有 hover 变体 |
| --color-accent-glow | rgba(201,100,66,0.18) | 无 | 原型有发光效果 |
| --color-accent-secondary | #a67c52 | 无 | 原型有次强调色 |
| --color-border-accent | rgba(201,100,66,0.25) | 无 | 原型有强调边框色 |
| --color-border-focus | var(--color-accent) | 无 | 原型有 focus 边框色 |
| --ease-out | cubic-bezier(0,0,0.2,1) | 无 | 原型有缓动函数 |
| --transition-* | fast/normal/slow | 无 | 原型有过渡时间体系 |
| --font-heading | Georgia, 'Noto Serif SC' | Georgia, serif | 原型有中文衬线字体 |
| --font-mono | 'JetBrains Mono', 'SF Mono' | 'JetBrains Mono', monospace | 实现缺少 SF Mono |

**结论**: tokens.ts 比 shared.css 精简了许多变量，但缺失了约 15 个重要令牌。需补充。

### D2. 组件样式差异

| 组件 | 原型类名 | 实现类名 | 匹配度 |
|------|---------|---------|--------|
| Agent badge | .agent-badge + .signal-dot(有动画) | .agent-badge + .signal-dot(无动画) | 80% |
| Mode switcher | .mode-switcher + .mode-btn | .mode-switcher + .mode-btn | 95% |
| 消息容器 | -.message / .message.ai / .message.user | .ui-ai-turn / .ui-user-msg | 命名完全不同 |
| 用户气泡 | .message-bubble (通用) | .ui-user-bubble | 命名不同 |
| AI 消息 | .message.ai .message-bubble | .msg-ai / .ui-ai-turn | 命名不同 |
| 输入框 | .input-field | .input-field | 100% 相同类名 |
| 发送按钮 | .send-btn .disabled | .send-btn .disabled | 100% 相同类名 |
| 工具按钮 | .tool-btn .active | .tool-btn .active | 100% 相同类名 |
| 能力弹窗 | .cap-popup .open | .cap-popup .show | 不同: open vs show |
| 上下文区 | .context-section | .context-section | 100% 相同类名 |
| 笔记类型徽章 | .note-type-badge | .note-type-badge | 100% 相同类名 |
| 操作按钮 | .action-btn .loading | .action-btn .loading | 100% 相同类名 |
| 提及 chip | .mention-chip .chip-x | .mention-chip .mention-chip-remove | chip-remove 命名不同 |
| Slash/At 菜单 | .input-menu .open | .input-menu .show | 不同: open vs show |
| 菜单项 | .menu-item .menu-item-cmd / .menu-item-label | .menu-item .menu-item-label / .menu-item-desc | 结构不同 |
| 技能弹窗内容 | .skill-item .toggle + .skill-name + .skill-desc | .cap-skill-item .cap-toggle-switch + .cap-skill-name + .cap-skill-desc | 命名不同 |
| 工作流弹窗 | .wf-item .wf-title + .wf-meta | .ui-workflow-item .ui-workflow-name + .ui-workflow-meta | 命名不同 |
| 记忆弹窗 | .tag-category-label + .tag-cloud + .add-row | .memory-category + .category-label + .tag-cloud + .add-row | 部分相同 |
| 标签 | .tag + .tag-remove | .tag + .tag-remove | 100% 相同 |
| 工具卡片 | .tool-card .tool-card-header/body | .tool-card .tool-card-header/body | 100% 相同 |

---

## E. 交互逻辑对照

### E1. 斜杠菜单触发/导航/关闭

| 方面 | 原型 | 实现 | 评价 |
|------|------|------|------|
| 触发 | '/' 开头且长度<15 无空格 | 仅 text.startsWith('/') | 原型更严谨 |
| 过滤 | 实时过滤: 匹配 cmd.dataset.cmd | 实时过滤: 匹配 label + description | 实现更好 |
| 键盘导航 | Arrow Up/Down, Tab/Enter 确认, Escape 关闭 | 同原型 | 一致 |
| Escape 行为 | 只关闭菜单 | 关闭菜单 + 清空输入框 | 实现有 Bug |
| 关闭后 focus | 保留输入 focus | 保留输入 focus | 一致 |

### E2. @ 文件引用行为

| 方面 | 原型 | 实现 | 评价 |
|------|------|------|------|
| 触发 | 输入 '@' 且在单词末尾 | 输入 '@' 且前面是空格/开头/换行 | 兼容性相似 |
| 过滤 | 匹配 file name/path | 匹配 name/path | 一致 |
| 选中后 | 插入 chip + 移除 @query | 插入 chip + 移除 @query | 一致 |
| 去重 | 按 file path 去重 | 按 file path 去重 | 一致 |
| 删除 chip | 点击 × 删除 | 点击 × 删除 | 一致 |

### E3. 能力弹窗打开/关闭逻辑

| 方面 | 原型 | 实现 | 评价 |
|------|------|------|------|
| 打开方式 | 点击工具栏按钮 | 点击工具栏按钮 | 一致 |
| 再次点击 | 关闭弹窗 (toggle) | 关闭弹窗 (toggle) | 一致 |
| 多弹窗互斥 | 打开一个关闭其他 | 打开一个关闭其他 | 一致 |
| 外部点击关闭 | document click 检测 | document click 检测 | 一致 |
| 初始渲染 | HTML 静态内容 | 第一次打开时 renderCapPopupContent() | 实现延迟渲染 |

### E4. 模式切换逻辑

| 方面 | 原型 | 实现 | 评价 |
|------|------|------|------|
| 切换方式 | page navigation | leaf.setViewState | 技术差异 |
| 模式数量 | 对话/终端 (2) | 对话/终端 (2) | 一致 |

### E5. 主题切换逻辑

| 方面 | 原型 | 实现 | 评价 |
|------|------|------|------|
| 切换方式 | ☀/☾ 按钮 toggle .light | 无 UI — 依赖 Obsidian 原生主题 | 实现缺少主题切换能力 |
| 令牌切换 | CSS :root.light 变量覆盖 | CSS :root.light 变量覆盖 (tokens.ts) | 实现已准备但无触发 UI |

---

## 综合问题清单

### 严重性: 高

1. **[Bug] Escape 键清空输入框** (InputManager.ts:304)
   - 描述: 当斜杠或 @ 菜单打开时按下 Escape，菜单关闭且输入框内容被清空。
   - 影响: 用户辛辛苦苦打完的字会因为误按 Escape 全部丢失。
   - 修复: 仅关闭菜单，不清空 inputEl.value。
   - 代码: `InputManager.ts` 第 303-304 行 `this.inputEl.value = '';`

2. **[Diff] CSS 类名不一致: cap-popup 使用 .show 而非 .open**
   - 描述: 原型使用 `.cap-popup.open`，实现使用 `.cap-popup.show`。
   - 影响: 如果将来需要复用原型 CSS，class 不匹配。
   - 修复: 统一为 `.open` 或记录设计决策。

3. **[Diff] CSS 类名不一致: input-menu 使用 .show 而非 .open**
   - 描述: 同上，原型使用 `.input-menu.open`，实现使用 `.input-menu.show`。
   - 影响: 同上。

### 严重性: 中

4. **[Diff] 设计令牌不一致 (tokens.ts vs shared.css)**
   - 详细: D1 表列出的 15+ 个变量差异。
   - 影响: 实现的视觉风格偏离 "Eastern Minimal" 原型约 20%。
   - 建议: 逐项对齐 shared.css 的令牌体系。

5. **[Residue] Top bar skills 按钮为占位符**
   - 描述: renderTopBar() 中 skillsBtn 的 click handler 为空注释。
   - 影响: 用户点击无效按钮，无反馈。
   - 建议: 去除该按钮（能力弹窗已在下栏实现），或实现其功能。

6. **[Residue] TAB_BAR_CSS 使用 Obsidian 变量体系**
   - 描述: 大的 CSS 块 (380 行) 使用 --background-primary 等而非 --color-*。
   - 影响: 在多主题环境下可能与 Eastern Minimal 风格冲突。
   - 建议: 重构为使用 tokens.ts 的变量体系。

7. **[Missing] 主题切换 UI**
   - 描述: 原型有 ☀/☾ 主题切换按钮，实现无。
   - 影响: 无法在 UI Mode 内切换深浅主题。
   - 建议: 添加主题切换按钮（与 Tab 栏整合或放在 Top bar actions 中）。

8. **[Missing] 信号点呼吸动画**
   - 描述: 原型 `.signal-dot` 有 `pulse-breathe` 动画，实现无。
   - 影响: 视觉细节差异。
   - 建议: 添加 pulse-breathe 动画。

### 严重性: 低

9. **[Cleanup] buildTab 中未使用的字段**
   - headerStatusEl, headerCwdEl, isComposing, slashCommands (数组). 建议移除或加注释说明。

10. **[Style] 工具调用卡片未实现展开/折叠**
    - 影响: 长工具参数不可展开，占据更多空间。

11. **[Style] 消息动画 timing 差异**
    - 原型 0.5s, 实现 0.2-0.25s. Eastern Minimal 强调缓慢从容。

---

## 编译验证结果

### npm run check (TypeScript 类型检查)

```
src/main.ts(15,3): error TS2564: Property 'settings' has no initializer and is not definitely assigned in the constructor.
src/main.ts(78,51): error TS2339: Property 'file' does not exist on type 'View'.
```

**结论**: 
- UI Mode 所有源文件无类型错误。
- 2 个错误在 `src/main.ts`，与 UI Mode 无关（UI Mode 外的旧代码）。
- 类型检查通过率: UI Mode 文件 100%。

### npm run build (生产构建)

```
main.js  1.2mb
Done in 93ms
```

**结论**: 构建成功，无警告无错误。输出 main.js 1.2MB。

---

## 精简方案建议

### 应保留的功能 (与原型不冲突)

| 功能 | 理由 |
|------|------|
| 流式状态栏 | 无侵入, 提供有用反馈 |
| 审批卡 + 补充指令 | 核心产品能力 |
| Markdown 渲染 | 消息显示必需 |
| 思考过程折叠 | 核心体验 |
| 代码块复制 | 用户体验提升 |

### 应保留但重新设计位置

| 功能 | 当前位置 | 建议位置 |
|------|---------|---------|
| 多 Tab 系统 | Tab bar 在 content 顶部 | **保持** — 这是合理的位置，但需用 Eastern Minimal 风格重写 CSS |
| History 面板 | F5 展开面板 | **保持** — 建议将 History/Commands 按钮合并到 Input 区域左端，不占额外空间 |
| Commands 面板 | 底部弹出面板 | **保持** — 同上，与 History 合并 |
| Permission 切换 | Input extra btns | **移动至设置面板** — 不占用主界面空间 |

### 应删除的功能

| 功能 | 理由 |
|------|------|
| Top bar skills 占位按钮 | 已有完整的技能弹窗在 input-toolbar 中，占位按钮造成混淆 |
| 未使用的 buildTab 字段 (headerStatusEl, headerCwdEl, isComposing) | 死代码，增加维护成本 |

### 应补充的功能

| 功能 | 优先级 |
|------|--------|
| 主题切换 UI (☀/☾ 按钮) | 高 — 原型必需 |
| 信号点呼吸动画 | 中 — 原型细节 |
| 工具调用卡片展开/折叠 | 中 — 用户体验 |
| tokens.ts 对齐 shared.css 变量 | 高 — 视觉一致性 |
| TAB_BAR_CSS 重构为 Eastern Minimal 变量 | 高 — 风格一致 |

---

## 文件清单

### 原型文件
- `life_cycle_process/ui-mode/phase-1-design/prototype/01-chat-mode.html`
- `life_cycle_process/ui-mode/phase-1-design/prototype/shared.css`
- `life_cycle_process/ui-mode/phase-1-design/prototype/prototype-spec.md`

### 实现文件
- `src/ui-mode/UIModeView.ts` — 主视图
- `src/ui-mode/ui-styles.ts` — 组件样式注入
- `src/ui-mode/ui-components.ts` — DOM 组件渲染
- `src/ui-mode/ui-icons.ts` — SVG 图标库
- `src/ui-mode/theme/tokens.ts` — 设计令牌
- `src/ui-mode/input/InputManager.ts` — 输入区协调器
- `src/ui-mode/input/SlashCommandMenu.ts` — 斜杠命令菜单
- `src/ui-mode/input/AtFileMenu.ts` — @ 文件引用菜单
- `src/ui-mode/capabilities/SkillsPanel.ts` — 技能面板
- `src/ui-mode/capabilities/WorkflowsPanel.ts` — 工作流面板
- `src/ui-mode/capabilities/MemoryPanel.ts` — 记忆面板
- `src/ui-mode/capabilities/types.ts` — 能力类型定义
- `src/ui-mode/context/NoteTypeDetector.ts` — 笔记类型检测
- `src/ui-mode/context/QuickActions.ts` — 快捷操作
