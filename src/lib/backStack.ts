/**
 * Android hardware Back: open layers (sheets, the entry screen) register a close handler here,
 * and Back closes the most recently opened one first.
 */
const stack: (() => void)[] = [];

export function pushBack(close: () => void): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Closes the top layer. Returns false when nothing was open. */
export function popBack(): boolean {
  const close = stack.at(-1);
  if (!close) return false;
  close();
  return true;
}
