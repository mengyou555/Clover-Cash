/** Case-insensitive, whitespace-trimmed comparison key. */
const norm = (s: string) => s.trim().toLocaleLowerCase();

/**
 * The note history narrowed to what's typed: everything when nothing is typed; otherwise notes
 * containing the text, those that start with it first (each group keeps history order, i.e. newest
 * first). The exact note already typed is left out, since picking it would change nothing.
 */
export function filterHistory(history: string[], query: string, max = 8): string[] {
  const q = norm(query);
  if (!q) return history.slice(0, max);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const note of history) {
    const n = norm(note);
    if (n === q) continue;
    if (n.startsWith(q)) starts.push(note);
    else if (n.includes(q)) contains.push(note);
  }
  return [...starts, ...contains].slice(0, max);
}

/** Words used across past notes, most frequent first (for word-level completion). */
export function buildVocabulary(history: string[]): string[] {
  const counts = new Map<string, number>();
  for (const note of history) {
    for (const word of note.split(/\s+/)) {
      if (word.length >= 2) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([w]) => w);
}

/**
 * Predictive completion: the text that would finish what's typed, shown greyed after the caret and
 * accepted with Enter/Tab. Prefers a whole past note that starts with the input; otherwise
 * finishes the word being typed from the vocabulary. "" when there's nothing to suggest.
 */
export function completion(history: string[], vocabulary: string[], query: string): string {
  if (!query.trim()) return '';
  const q = query.toLocaleLowerCase();
  const note = history.find((n) => n.toLocaleLowerCase().startsWith(q) && n.length > query.length);
  if (note) return note.slice(query.length);

  const lastWord = query.split(/\s/).at(-1) ?? '';
  if (!lastWord) return '';
  const lw = lastWord.toLocaleLowerCase();
  const word = vocabulary.find((w) => w.toLocaleLowerCase().startsWith(lw) && w.length > lastWord.length);
  return word ? word.slice(lastWord.length) : '';
}
