// Candidate similarity is a review aid; only a reviewer can merge a pair.
const synonyms = new Map(
  Object.entries({
    describe: 'explain',
    outline: 'explain',
    define: 'explain',
    state: 'explain',
    discuss: 'explain',
    function: 'role',
    purpose: 'role',
    functions: 'role',
    operation: 'working',
    operates: 'working',
    operating: 'working',
    calculate: 'compute',
    determine: 'compute',
    distinguish: 'compare',
    differentiate: 'compare',
  }),
)
const skip = new Set(
  'a an of the in and what is are how does with between from for to briefly marks mark'.split(' '),
)
function features(s) {
  return new Set(
    (
      s
        .toLowerCase()
        .replace(/\(?\d+\s*marks?\)?/gi, '')
        .match(/[\p{L}\p{M}\p{N}]+/gu) || []
    )
      .filter((w) => !skip.has(w))
      .map((w) => synonyms.get(w) || w),
  )
}
export function candidates(groups) {
  const rows = groups.slice(0, 300).map((r) => ({ r, terms: features(r.question) })),
    out = []
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i],
        b = rows[j]
      if (
        !a.terms.size ||
        !b.terms.size ||
        !a.r.papers.some((p) => b.r.papers.some((q) => q.id !== p.id))
      )
        continue
      const overlap = [...a.terms].filter((w) => b.terms.has(w)).length
      const score = overlap / (a.terms.size + b.terms.size - overlap)
      if (overlap >= 2 && score >= 0.55) out.push({ a: a.r.question, b: b.r.question, score })
    }
  return out.sort((a, b) => b.score - a.score).slice(0, 25)
}
export function reviewedGroups(groups, pairs) {
  const byQ = new Map(groups.map((r) => [r.question, r.question]))
  const root = (q) => {
    while (byQ.get(q) !== q) q = byQ.get(q)
    return q
  }
  for (const [a, b] of pairs) if (byQ.has(a) && byQ.has(b)) byQ.set(root(b), root(a))
  const merged = new Map()
  for (const r of groups) {
    const k = root(r.question),
      target = merged.get(k) || { question: k, papers: [], variants: [] }
    if (k !== r.question) target.variants.push(r.question)
    for (const p of r.papers) if (!target.papers.some((v) => v.id === p.id)) target.papers.push(p)
    merged.set(k, target)
  }
  return [...merged.values()].sort((a, b) => b.papers.length - a.papers.length)
}
export function marksReport(paper) {
  const counts = new Map()
  let unknown = 0
  for (const line of paper.questions.filter((s) => s.trim())) {
    const m = line.match(/(?:\[|\()?\b(\d{1,2})\s*marks?\b/i)
    if (m) counts.set(+m[1], (counts.get(+m[1]) || 0) + 1)
    else unknown++
  }
  return { counts: [...counts].sort((a, b) => a[0] - b[0]), unknown }
}
