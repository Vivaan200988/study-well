const words = (value) => new Set(String(value || '').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])

export function localTutor(question, materials) {
  const query = words(question)
  const passages = materials
    .flatMap((material) => String(material.text || '').split(/\n+|(?<=[.!?])\s+/u).map((quote) => ({ material, quote: quote.trim() })))
    .filter((row) => row.quote.length >= 24)
    .sort((a, b) => score(b.quote, query) - score(a.quote, query))
    .slice(0, 4)
  if (!passages.length) return { answer: 'Select a text-based note or run OCR on the scanned page first.', sources: [] }
  return {
    answer: `## Exam-ready explanation\n\n${passages.map((row) => `• ${row.quote}`).join('\n')}\n\n### Recall check\nExplain the idea in your own words, give one example, and include any formula or condition from the notes.`,
    sources: passages.map(({ material, quote }) => ({ id: material.id, title: material.title, quote })),
  }
}

function score(text, query) {
  let total = 0
  for (const word of words(text)) if (query.has(word)) total += 1
  return total
}
