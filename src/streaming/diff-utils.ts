// diff-utils.ts — 文本差异算法（用于 streaming-extension 的编辑检测动画）

export interface DiffRange {
  from: number;
  to: number;
}

/** LCS-based diff for small texts (≤500 chars). Returns changed ranges in new text. */
export function lcsDiff(oldStr: string, newStr: string, offset: number): DiffRange[] {
  const m = oldStr.length;
  const n = newStr.length;

  const dp: number[][] = [];
  for (let i = 0; i <= m; i++) {
    dp[i] = new Array(n + 1).fill(0);
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldStr.charCodeAt(i - 1) === newStr.charCodeAt(j - 1)) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const inLcs = new Uint8Array(n);
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (oldStr.charCodeAt(i - 1) === newStr.charCodeAt(j - 1)) {
      inLcs[j - 1] = 1;
      i--;
      j--;
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  const rawRanges: DiffRange[] = [];
  let start = -1;
  for (let k = 0; k < n; k++) {
    if (!inLcs[k]) {
      if (start === -1) start = k;
    } else {
      if (start !== -1) {
        rawRanges.push({ from: offset + start, to: offset + k });
        start = -1;
      }
    }
  }
  if (start !== -1) {
    rawRanges.push({ from: offset + start, to: offset + n });
  }

  const merged: DiffRange[] = [];
  for (const r of rawRanges) {
    if (merged.length > 0 && r.from - merged[merged.length - 1].to <= 3) {
      merged[merged.length - 1].to = r.to;
    } else {
      merged.push({ ...r });
    }
  }

  return merged;
}

/** Prefix/suffix diff for large texts. Returns a single changed range (or empty). */
export function prefixSuffixDiff(oldStr: string, newStr: string, offset: number): DiffRange[] {
  let pi = 0;
  const minLen = Math.min(oldStr.length, newStr.length);
  while (pi < minLen && oldStr.charCodeAt(pi) === newStr.charCodeAt(pi)) pi++;

  let si = 0;
  const maxSuffix = Math.min(oldStr.length - pi, newStr.length - pi);
  while (
    si < maxSuffix &&
    oldStr.charCodeAt(oldStr.length - 1 - si) === newStr.charCodeAt(newStr.length - 1 - si)
  ) si++;

  const start = pi;
  const end = newStr.length - si;
  if (start >= end) return [];
  return [{ from: offset + start, to: offset + end }];
}

/** Dispatch to appropriate diff algorithm based on text size. */
export function diffChangedRanges(
  oldStr: string,
  newStr: string,
  offset: number
): DiffRange[] {
  if (oldStr === newStr) return [];
  if (oldStr.length === 0) return [{ from: offset, to: offset + newStr.length }];
  if (newStr.length === 0) return [];

  const maxLen = Math.max(oldStr.length, newStr.length);
  if (maxLen <= 500) {
    return lcsDiff(oldStr, newStr, offset);
  }
  return prefixSuffixDiff(oldStr, newStr, offset);
}
