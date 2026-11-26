import { normalize } from "../../extension/core.mjs";

function editDistance(left: string, right: string) {
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const next = [i];
    for (let j = 1; j <= right.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(left[i - 1] !== right[j - 1]));
    }
    row = next;
  }
  return row[right.length];
}

export function similarTitles<T extends { title: string }>(query: string, entries: T[]): T[] {
  const target = normalize(query);
  if (target.length < 3) return [];

  return entries.flatMap((entry) => {
    const title = normalize(entry.title);
    if (!title || title === target) return [];

    const [shorter, longer] = title.length < target.length ? [title, target] : [target, title];
    // Rank a shared base title above spelling similarity, without implying ownership.
    const score = longer.startsWith(shorter + " ")
      ? 1 + shorter.length / longer.length
      : 1 - editDistance(target, title) / longer.length;

    return score >= 0.72 ? [{ entry, score }] : [];
  }).sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, 5).map(({ entry }) => entry);
}
