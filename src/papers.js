const questionStart = /^\s*(?:Q(?:uestion)?\.?\s*\d+[a-z]?\s*[.):\-]?|\d{1,2}\s*[.)])\s+/i
export function extractQuestions(text) {
  const chunks = []
  let current = ''
  for (const line of text.split(/\n|(?=\bQ(?:uestion)?\.?\s*\d+\s*[.)])/i)) {
    const clean = line.trim()
    if (!clean) continue
    if (questionStart.test(clean)) {
      if (current) chunks.push(current)
      current = clean.replace(questionStart, '')
    } else if (current) current += ' ' + clean
    else if (clean.includes('?')) chunks.push(clean)
  }
  if (current) chunks.push(current)
  return chunks.map((q) => q.trim()).filter((q) => q.length >= 12)
}
const normalize = (q) =>
  q
    .toLowerCase()
    .replace(/\[?\(?\d+\s*marks?\)?\]?/gi, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function paperReport(papers) {
  const groups = new Map()
  for (const paper of papers) {
    for (const question of paper.questions) {
      const key = normalize(question)
      if (!key) continue
      const row = groups.get(key) || { question, papers: [] }
      if (!row.papers.some((p) => p.id === paper.id))
        row.papers.push({ id: paper.id, title: paper.title, year: paper.year })
      groups.set(key, row)
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.papers.length - a.papers.length || a.question.localeCompare(b.question),
  )
}
