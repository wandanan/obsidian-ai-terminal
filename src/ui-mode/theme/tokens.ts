// tokens.ts — Eastern Minimal 设计令牌（CSS Custom Properties）

/**
 * Eastern Minimal 设计令牌，以 CSS 变量字符串形式导出。
 * 完全对齐 prototype/shared.css 原型定义。
 * 包含四层：primitives → semantic (dark+light) → layout。
 */

export const EASTERN_MINIMAL_TOKENS = `
/* ═══ Layer 0 — Primitives ═══ */
:root {
  /* ─── Spacing ─── */
  --space-0:   0px;
  --space-xs:  4px;
  --space-sm:  8px;
  --space-md:  16px;
  --space-lg:  24px;
  --space-xl:  32px;
  --space-2xl: 48px;
  --space-3xl: 64px;

  /* ─── Typography — size ─── */
  --text-xs:   0.6875rem;
  --text-sm:   0.8125rem;
  --text-base: 0.875rem;
  --text-lg:   1rem;
  --text-xl:   1.25rem;
  --text-2xl:  1.5rem;

  /* ─── Typography — weight ─── */
  --weight-light:    300;
  --weight-regular:  400;
  --weight-medium:   500;
  --weight-semibold: 600;
  --weight-bold:     700;

  /* ─── Typography — leading ─── */
  --leading-tight:   1.2;
  --leading-snug:    1.35;
  --leading-normal:  1.5;
  --leading-relaxed: 1.625;

  /* ─── Typography — tracking ─── */
  --tracking-tight:  -0.025em;
  --tracking-normal:  0em;
  --tracking-wide:    0.025em;
  --tracking-wider:   0.05em;
  --tracking-widest:  0.1em;

  /* ─── Typography — family ─── */
  --font-heading: Georgia, 'Noto Serif SC', 'Source Han Serif SC', serif;
  --font-body:    system-ui, -apple-system, 'Segoe UI', 'Noto Sans SC', sans-serif;
  --font-mono:    'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, monospace;

  /* ─── Border Radius ─── */
  --radius-sm:   4px;
  --radius-md:   6px;
  --radius-lg:   8px;
  --radius-card: 8px;
  --radius-badge: 9999px;
  --radius-full: 9999px;

  /* ─── Motion ─── */
  --ease-out:    cubic-bezier(0, 0, 0.2, 1);
  --ease-spring: cubic-bezier(0.175, 0.885, 0.32, 1.275);

  --duration-fast:   150ms;
  --duration-normal: 300ms;
  --duration-slow:   500ms;

  /* ─── Z-index ─── */
  --z-base:   0;
  --z-raised: 10;
  --z-nav:    100;
  --z-modal:  1000;
}

/* ═══ Layer 1 — Semantic (dark) ═══ */
:root {
  /* ─── Surface ─── */
  --color-bg:            #1c1917;
  --color-bg-alt:        #231f1c;
  --color-surface:       #292524;
  --color-surface-hover: #33302d;
  --color-surface-active:#3d3935;
  --color-surface-raised:#2e2a27;

  /* ─── Text ─── */
  --color-text:          #f5f0eb;
  --color-text-secondary:#b8b0a6;
  --color-text-muted:    #78716c;
  --color-text-inverse:  #1c1917;
  --color-text-on-accent:#ffffff;

  /* ─── Brand ─── */
  --color-accent:        #c96442;
  --color-accent-hover:  #d9845f;
  --color-accent-soft:   rgba(201, 100, 66, 0.1);
  --color-accent-glow:   rgba(201, 100, 66, 0.18);
  --color-accent-secondary: #a67c52;
  --color-accent-secondary-soft: rgba(166, 124, 82, 0.1);

  /* ─── Feedback ─── */
  --color-success:       #6b9e6b;
  --color-success-soft:  rgba(107, 158, 107, 0.1);
  --color-warning:       #c9944a;
  --color-warning-soft:  rgba(201, 148, 74, 0.1);
  --color-danger:        #c75f5f;
  --color-danger-soft:   rgba(199, 95, 95, 0.1);
  --color-info:          #7a8ea8;

  /* ─── Border ─── */
  --color-border:        rgba(255, 255, 255, 0.06);
  --color-border-strong: rgba(255, 255, 255, 0.12);
  --color-border-accent: rgba(201, 100, 66, 0.25);
  --color-border-focus:  var(--color-accent);

  /* ─── Shadows ─── */
  --shadow-sm:         none;
  --shadow-md:         0 2px 8px rgba(0, 0, 0, 0.2);
  --shadow-lg:         0 4px 16px rgba(0, 0, 0, 0.3);
  --shadow-glow-accent:none;
  --shadow-glow-purple:none;

  /* ─── Transitions ─── */
  --transition-fast:   var(--duration-normal) var(--ease-out);
  --transition-normal: var(--duration-slow) var(--ease-out);
  --transition-spring: var(--duration-slow) var(--ease-spring);

  /* ─── Border signature ─── */
  --border-highlight: 1px solid rgba(201, 100, 66, 0.2);
  --border-subtle:    1px solid var(--color-border);
  --border-panel:     1px solid var(--color-border-strong);

  /* ─── Backward compat aliases ─── */
  --color-error:       var(--color-danger);
  --color-error-soft:  var(--color-danger-soft);
  --weight-normal:     var(--weight-regular);
}

/* ═══ Layer 1b — Semantic (light) ═══ */
:root.light {
  /* ─── Surface ─── */
  --color-bg:            #f4f0eb;
  --color-bg-alt:        #ede8e1;
  --color-surface:       #faf8f5;
  --color-surface-hover: #ece7e0;
  --color-surface-active:#e4ddd4;
  --color-surface-raised:#ffffff;

  /* ─── Text ─── */
  --color-text:          #1a1816;
  --color-text-secondary:#5c5650;
  --color-text-muted:    #9a938b;
  --color-text-inverse:  #faf8f5;
  --color-text-on-accent:#ffffff;

  /* ─── Brand ─── */
  --color-accent:        #b8532f;
  --color-accent-hover:  #a04525;
  --color-accent-soft:   rgba(184, 83, 47, 0.07);
  --color-accent-glow:   rgba(184, 83, 47, 0.12);
  --color-accent-secondary: #8a6538;
  --color-accent-secondary-soft: rgba(138, 101, 56, 0.07);

  /* ─── Feedback ─── */
  --color-success:       #4a7a4a;
  --color-success-soft:  rgba(74, 122, 74, 0.07);
  --color-warning:       #a07830;
  --color-warning-soft:  rgba(160, 120, 48, 0.07);
  --color-danger:        #a84848;
  --color-danger-soft:   rgba(168, 72, 72, 0.07);
  --color-info:          #5a7290;

  /* ─── Border ─── */
  --color-border:        rgba(0, 0, 0, 0.06);
  --color-border-strong: rgba(0, 0, 0, 0.12);
  --color-border-accent: rgba(184, 83, 47, 0.2);
  --color-border-focus:  var(--color-accent);

  /* ─── Shadows ─── */
  --shadow-sm:         none;
  --shadow-md:         0 1px 4px rgba(0, 0, 0, 0.06);
  --shadow-lg:         0 2px 8px rgba(0, 0, 0, 0.08);
  --shadow-glow-accent:none;
  --shadow-glow-purple:none;

  /* ─── Border signature ─── */
  --border-highlight: 1px solid rgba(184, 83, 47, 0.15);
  --border-subtle:    1px solid var(--color-border);
  --border-panel:     1px solid var(--color-border-strong);

  /* ─── Backward compat aliases ─── */
  --color-error:       var(--color-danger);
  --color-error-soft:  var(--color-danger-soft);
}

/* ═══ Layer 2 — Project layout ═══ */
:root {
  --sidebar-width:    400px;
  --sidebar-min:      360px;
  --sidebar-max:      480px;
  --top-bar-height:   44px;
  --input-bar-height: 52px;
  --tab-height:       36px;
  --panel-padding:    var(--space-md);

  /* ─── Backward compat layout aliases ─── */
  --tab-bar-height:   34px;
  --cap-popup-width:  260px;
  --cap-popup-max-height: 280px;
  --menu-width:       280px;
  --menu-max-height:  240px;
}

/* ═══ Layer 3 — Keyframes ═══ */
@keyframes pulse-breathe {
  0%, 100% { opacity: 1; }
  50%      { opacity: 0.4; }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
`;

/**
 * 将 Eastern Minimal 设计令牌注入到目标 Document。
 * 幂等：若已存在则更新 textContent，不重复创建元素。
 */
export function loadThemeTokens(doc: Document): void {
  const id = "ai-terminal-theme-tokens";
  const existing = doc.getElementById(id) as HTMLStyleElement | null;
  if (existing) {
    existing.textContent = EASTERN_MINIMAL_TOKENS;
    return;
  }
  const style = doc.createElement("style");
  style.id = id;
  style.textContent = EASTERN_MINIMAL_TOKENS;
  doc.head.appendChild(style);
}
