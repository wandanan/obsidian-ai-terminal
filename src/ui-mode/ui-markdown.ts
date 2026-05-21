// ui-markdown.ts — Markdown to HTML renderer

export const CHUNKED_THRESHOLD = 20000; // chars — threshold for chunked rendering

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderTables(html: string): string {
  return html.replace(/((?:\s*\|[^\n]*\|\n?)+)/g, (match) => {
    const rows = match.trim().split('\n').map(r => r.trim()).filter(r => r);
    if (rows.length < 2) return match;

    const separatorIndex = rows.findIndex(r => {
      const stripped = r.replace(/^\|/, '').replace(/\|$/, '').trim();
      return /^[\s|:-]*-[\s|:-]*$/.test(stripped);
    });
    if (separatorIndex === -1) return match;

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

// ── Shared inline formatting (used by both sync and chunked paths) ──

function formatInlineMarkdown(html: string): string {
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote class="md-blockquote">$1</blockquote>');
  html = html.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>');
  html = html.replace(/^#### (.+)$/gm, '<div class="md-h4">$1</div>');
  html = html.replace(/^### (.+)$/gm, '<div class="md-h3">$1</div>');
  html = html.replace(/^## (.+)$/gm, '<div class="md-h2">$1</div>');
  html = html.replace(/^# (.+)$/gm, '<div class="md-h1">$1</div>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="md-link">$1</a>');
  html = html.replace(/^(\s*)[-*·•] \[ \] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box"></span> $2</div>');
  html = html.replace(/^(\s*)[-*·•] \[x\] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box md-task-checked"></span> $2</div>');
  html = html.replace(/^(\s*)[-*·•]\s+(.+)$/gm, '<div class="md-list-item"><span class="md-list-bullet">&#8226;</span> $2</div>');
  html = html.replace(/^(\s*)(\d+)\. (.+)$/gm, '<div class="md-list-item"><span class="md-list-num">$2.</span> $3</div>');
  html = html.replace(/^---+/gm, '<div class="md-hr"></div>');
  return html;
}

// ── Sync render path ──

export function renderMarkdown(text: string): string {
  const codeBlocks: { placeholder: string; html: string }[] = [];
  let codeIndex = 0;

  let html = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, lang, code) => {
    const placeholder = `__CODE_BLOCK_${codeIndex++}__`;
    codeBlocks.push({
      placeholder,
      html: `<div class="md-code-block"><div class="md-code-header"><span class="md-code-lang">${lang || "code"}</span><button class="md-code-copy">复制</button></div><pre><code>${escapeHtml(code)}</code></pre></div>`,
    });
    return placeholder;
  });

  html = escapeHtml(html);
  html = renderTables(html);
  html = formatInlineMarkdown(html);

  html = html.replace(/(<div class="md-list-item">[\s\S]*?<\/div>)\n\n+(?=<div class="md-list-item">)/g, '$1');
  html = html.replace(/\n/g, '<br>');
  html = html.replace(/(?:<br>){2,}/g, '<div class="md-para-gap"></div>');
  html = html.replace(/<\/div><br>/g, '</div>');

  for (const { placeholder, html: blockHtml } of codeBlocks) {
    html = html.replace(placeholder, blockHtml);
  }

  return html;
}

// ── Chunked render path (for texts >= CHUNKED_THRESHOLD) ──

const CHUNK_SLICE_MS = 4; // max ms per rAF slice

export function renderMarkdownChunked(
  text: string,
  callback: (html: string) => void
): void {
  if (text.length < CHUNKED_THRESHOLD) {
    callback(renderMarkdown(text));
    return;
  }

  // Phase 1 (sync): extract code blocks + escape on full text for correct fence matching
  const codeBlocks: { placeholder: string; html: string }[] = [];
  let codeIndex = 0;
  let html = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, lang, code) => {
    const placeholder = `__CODE_BLOCK_${codeIndex++}__`;
    codeBlocks.push({
      placeholder,
      html: `<div class="md-code-block"><div class="md-code-header"><span class="md-code-lang">${lang || "code"}</span><button class="md-code-copy">复制</button></div><pre><code>${escapeHtml(code)}</code></pre></div>`,
    });
    return placeholder;
  });
  html = escapeHtml(html);

  // Phase 2 (chunked): split into line groups, format in rAF slices
  const lines = html.split("\n");
  const CHUNK_LINES = 250;
  const chunks: string[][] = [];
  for (let i = 0; i < lines.length; i += CHUNK_LINES) {
    chunks.push(lines.slice(i, i + CHUNK_LINES));
  }

  let result = "";
  let chunkIdx = 0;

  function processSlice(): void {
    const deadline = performance.now() + CHUNK_SLICE_MS;
    while (chunkIdx < chunks.length) {
      result += formatInlineMarkdown(renderTables(chunks[chunkIdx].join("\n")));
      chunkIdx++;
      if (performance.now() > deadline && chunkIdx < chunks.length) {
        requestAnimationFrame(processSlice);
        return;
      }
    }

    // Finalize: list gap compression, newlines, restore code blocks
    result = result.replace(/(<div class="md-list-item">[\s\S]*?<\/div>)\n\n+(?=<div class="md-list-item">)/g, '$1');
    result = result.replace(/\n/g, '<br>');
    result = result.replace(/(?:<br>){2,}/g, '<div class="md-para-gap"></div>');
    result = result.replace(/<\/div><br>/g, '</div>');

    for (const { placeholder, html: blockHtml } of codeBlocks) {
      result = result.replace(placeholder, blockHtml);
    }

    callback(result);
  }

  requestAnimationFrame(processSlice);
}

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
