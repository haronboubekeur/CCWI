export function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const dp: number[] = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const temp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[t.length];
}

export function fuzzyScore(query: string, candidate: string): number {
  const q = query.toLowerCase().trim();
  const c = candidate.toLowerCase().trim();
  if (!q) return 1;
  if (!c) return 0;
  if (c === q) return 1;
  if (c.startsWith(q)) return 0.94;
  if (c.includes(q)) return 0.85;
  const tokens = c.split(/\s+/);
  let best = 0;
  for (const tok of tokens) {
    const dist = levenshtein(q, tok);
    const maxLen = Math.max(q.length, tok.length);
    const sim = 1 - dist / maxLen;
    if (sim > best) best = sim;
  }
  const fullDist = levenshtein(q, c.slice(0, Math.max(q.length + 3, 8)));
  const fullSim = 1 - fullDist / Math.max(q.length, 1);
  return Math.max(best, fullSim * 0.8);
}

export function generateTypoVariants(query: string): string[] {
  const trimmed = query.trim();
  if (trimmed.length < 4) return [];
  const variants: string[] = [];
  // Drop duplicated characters (e.g., "barbiie" -> "barbie")
  const deduped = trimmed.replace(/(.)\1{1,}/g, '$1');
  if (deduped !== trimmed) variants.push(deduped);
  // Drop last character to catch trailing typos
  if (trimmed.length >= 5) variants.push(trimmed.slice(0, -1));
  return Array.from(new Set(variants));
}
