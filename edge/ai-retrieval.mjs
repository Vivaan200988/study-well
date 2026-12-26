// Keep offsets tied to physical pages only when the parser recorded boundaries.
import { terms, embedding, similarity } from './ai-vectors.mjs'
export function passages(materials, query, indexes = new Map()) {
  const chunks = []
  for (const m of materials) {
    const mapped = m.pages === 1 || (m.pageMapped && m.text.split('\f').length === m.pages)
    for (const [index, page] of (mapped ? m.text.split('\f') : [m.text]).entries()) {
      const words = page.trim().split(/\s+/)
      for (let i = 0; i < words.length; i += 68) {
        const quote = words
          .slice(i, i + 78)
          .join(' ')
          .slice(0, 1600)
        if (!quote.trim()) continue
        chunks.push({
          id: m.id,
          title: m.title,
          page: mapped ? index + 1 : null,
          quote,
          tokens: new Set(terms(quote)),
        })
      }
    }
  }
  const queryWords = [...new Set(terms(query))].slice(0, 64)
  const weights = queryWords.map((w) =>
    Math.log(1 + (chunks.length + 1) / (1 + chunks.filter((c) => c.tokens.has(w)).length)),
  )
  const overview =
    !queryWords.length ||
    /summar|overview|flashcard|revision notes|formula sheet|checklist|mind map|practice paper|सारांश/i.test(
      query,
    )
  const queries = new Map([...indexes].map(([id, v]) => [id, embedding(queryWords, v)]))
  return chunks
    .map((c, i) => {
      const lexical = queryWords.reduce((sum, w, j) => sum + (c.tokens.has(w) ? weights[j] : 0), 0)
      const vocab = indexes.get(c.id)
      const cosine = vocab ? similarity(queries.get(c.id), embedding(c.tokens, vocab)) : 0
      const semantic = cosine >= 0.68 ? cosine : 0
      return { c, i, score: lexical + (lexical ? Math.max(0, cosine) * 0.3 : semantic * 0.6) }
    })
    .filter((r) => overview || r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 5)
    .map(({ c: { tokens, ...source } }) => source)
}
