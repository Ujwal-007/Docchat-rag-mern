// Split text into overlapping chunks, preferring paragraph / sentence / word boundaries.
// Overlap keeps a sentence that straddles a boundary retrievable from either side.
export function chunkText(text, size = 900, overlap = 150) {
  const clean = text
    .replace(/\u0000/g, '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const chunks = [];
  const minCut = Math.floor(size * 0.5);
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const window = clean.slice(start, end);
      for (const sep of ['\n\n', '. ', '\n', ' ']) {
        const idx = window.lastIndexOf(sep);
        if (idx >= minCut) {
          end = start + idx + sep.length;
          break;
        }
      }
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    // Begin the next chunk on a word boundary, never mid-word
    let next = Math.max(end - overlap, start + 1);
    while (next < end && clean[next - 1] && !/\s/.test(clean[next - 1])) next++;
    start = next;
  }
  return chunks;
}
