// ui-markdown.ts — Markdown 转 HTML 渲染器

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderTables(html: string): string {
  // 匹配以 | 开头和结尾的连续行
  return html.replace(/((?:\s*\|[^\n]*\|\n?)+)/g, (match) => {
    const rows = match.trim().split('\n').map(r => r.trim()).filter(r => r);
    if (rows.length < 2) return match;

    // 检查是否有分隔行 (| --- | --- |)
    const separatorIndex = rows.findIndex(r => {
      const stripped = r.replace(/^\|/, '').replace(/\|$/, '').trim();
      return /^[\s|:-]*-[\s|:-]*$/.test(stripped);
    });
    if (separatorIndex === -1) return match; // 没有分隔行，不是表格

    let out = '<table class="md-table">';
    let isHeader = true;
    for (let i = 0; i < rows.length; i++) {
      if (i === separatorIndex) {
        isHeader = false;
        continue;
      }
      const row = rows[i];
      const cells = row.split('|').map(c => c.trim()).filter((c, idx, arr) => {
        if ((idx === 0 || idx === arr.length - 1) && c === '') return false;
        return true;
      });
      if (cells.length === 0) continue;
      const tag = isHeader ? 'th' : 'td';
      out += `<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
      isHeader = false;
    }
    out += '</table>';
    return out;
  });
}

export function renderMarkdown(text: string): string {
  // 先提取代码块，避免内部内容被其他规则处理
  const codeBlocks: { placeholder: string; html: string }[] = [];
  let codeIndex = 0;

  let html = text.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    const placeholder = `__CODE_BLOCK_${codeIndex++}__`;
    const escapedCode = escapeHtml(code);
    const copyBtn = `<button class="md-code-copy">复制</button>`;
    codeBlocks.push({
      placeholder,
      html: `<div class="md-code-block"><div class="md-code-header"><span class="md-code-lang">${lang || "code"}</span>${copyBtn}</div><pre><code>${escapedCode}</code></pre></div>`
    });
    return placeholder;
  });

  // 转义剩余 HTML
  html = escapeHtml(html);

  // 处理表格（必须在换行前）
  html = renderTables(html);

  // 引用块
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote class="md-blockquote">$1</blockquote>');

  // 行内代码
  html = html.replace(/`([^`]+)`/g, "<code class=\"md-inline-code\">$1</code>");

  // 标题
  html = html.replace(/^#### (.+)$/gm, '<div class="md-h4">$1</div>');
  html = html.replace(/^### (.+)$/gm, '<div class="md-h3">$1</div>');
  html = html.replace(/^## (.+)$/gm, '<div class="md-h2">$1</div>');
  html = html.replace(/^# (.+)$/gm, '<div class="md-h1">$1</div>');

  // 粗体 / 斜体
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // 链接
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="md-link">$1</a>');

  // 任务列表（必须在无序列表之前处理）
  html = html.replace(/^(\s*)[-*·•] \[ \] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box"></span> $2</div>');
  html = html.replace(/^(\s*)[-*·•] \[x\] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box md-task-checked"></span> $2</div>');

  // 无序列表（支持标准 - / * 以及 Claude 常用的 · / •）
  // 兼容无空格（•pipeline.py）和有空格（- text）两种格式
  html = html.replace(/^(\s*)[-*·•]\s+(.+)$/gm, '<div class="md-list-item"><span class="md-list-bullet">&#8226;</span> $2</div>');

  // 有序列表（保留实际序号）
  html = html.replace(/^(\s*)(\d+)\. (.+)$/gm, '<div class="md-list-item"><span class="md-list-num">$2.</span> $3</div>');

  // 分隔线
  html = html.replace(/^---+/gm, '<div class="md-hr"></div>');

  // 压缩相邻列表项之间的空行（包括多行空行），避免列表间距过大
  html = html.replace(/(<div class="md-list-item">[\s\S]*?<\/div>)\n\n+(?=<div class="md-list-item">)/g, '$1');

  // 换行：单个换行 → <br>，连续换行 → 紧凑段落间隙
  html = html.replace(/\n/g, "<br>");
  html = html.replace(/(?:<br>){2,}/g, '<div class="md-para-gap"></div>');

  // 去掉块级元素后面多余的 <br>（<div> 自己会换行，不需要 <br>）
  html = html.replace(/<\/div><br>/g, '</div>');

  // 恢复代码块（必须在换行处理之后，避免破坏代码块内部格式）
  for (const { placeholder, html: blockHtml } of codeBlocks) {
    html = html.replace(placeholder, blockHtml);
  }

  return html;
}

/** 绑定代码块复制按钮点击事件 */
export function bindCodeCopyButtons(container: HTMLElement): void {
  container.querySelectorAll(".md-code-copy").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = (btn as HTMLElement).closest(".md-code-block")?.querySelector("pre")?.textContent || "";
      navigator.clipboard.writeText(code).then(() => {
        (btn as HTMLElement).textContent = "已复制";
        setTimeout(() => (btn as HTMLElement).textContent = "复制", 1500);
      });
    });
  });
}
