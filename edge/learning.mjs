// Weighted TextRank over a four-word co-occurrence graph. Only extracted source
// sentences may become questions or explanations.
const stop = new Set(
  'about across after along also among another around become becomes because been before being between both called changes contain describes different does during each even form from have higher into involves known less many more most near occurs often only onto other over part process provides rate refer refers same several should some specific such than that their them then there these they this those through toward under used uses using when where which while with within without would information'.split(
    ' ',
  ),
)
const words = (s) => (s.toLowerCase().match(/[\p{L}][\p{L}\p{M}'-]{2,}/gu) || []).filter((w) => !stop.has(w))
export function analyze(text) {
  const sentences = [
    ...new Set(
      text
        .split(/(?<=[.!?।॥])\s+|\n\s*\n/)
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter((s) => s.length >= 20),
    ),
  ].slice(0, 500)
  if (!sentences.length)
    throw new Error('This PDF needs more readable text. Upload notes with complete sentences.')
  const graph = new Map()
  for (const s of sentences) {
    const tokens = words(s).slice(0, 100)
    for (const [i, w] of tokens.entries()) {
      if (!graph.has(w)) graph.set(w, new Map())
      for (const v of tokens.slice(i + 1, i + 5)) {
        if (v === w) continue
        if (!graph.has(v)) graph.set(v, new Map())
        graph.get(w).set(v, (graph.get(w).get(v) || 0) + 1)
        graph.get(v).set(w, (graph.get(v).get(w) || 0) + 1)
      }
    }
  }
  const totals = new Map(
    [...graph].map(([w, n]) => [w, [...n.values()].reduce((a, b) => a + b, 0) || 1]),
  )
  let rank = new Map([...graph.keys()].map((w) => [w, 1]))
  for (let i = 0; i < 12; i++)
    rank = new Map(
      [...graph].map(([w, n]) => [
        w,
        0.15 +
          0.85 * [...n].reduce((a, [v, weight]) => a + (rank.get(v) * weight) / totals.get(v), 0),
      ]),
    )
  const ordered = sentences
    .map((s, i) => {
      const tokens = words(s)
      return {
        i,
        score:
          [...new Set(tokens)].reduce((a, w) => a + (rank.get(w) || 0), 0) /
          Math.sqrt(tokens.length || 1),
      }
    })
    .sort((a, b) => b.score - a.score)
  return {
    sentences,
    rank,
    info: {
      summary: ordered
        .slice(0, 3)
        .sort((a, b) => a.i - b.i)
        .map((x) => sentences[x.i])
        .join(' ')
        .slice(0, 1400),
      keywords: [...rank]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map((x) => x[0]),
      words: text.trim().split(/\s+/).length,
    },
  }
}
function shuffle(list) {
  const xs = [...list]
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[xs[i], xs[j]] = [xs[j], xs[i]]
  }
  return xs
}
export function questions(text, count, difficulty) {
  const { sentences, rank } = analyze(text),
    out = []
  const items = sentences
    .filter((s) => s.length <= 500)
    .map((s) => {
      const tokens = words(s).filter((w) => rank.has(w))
      const score = (w) => rank.get(w) * (w.length > 6 ? 1.3 : 1)
      const answer =
        difficulty === 'Foundational' ? tokens[0] : tokens.sort((a, b) => score(b) - score(a))[0]
      return { s, answer }
    })
    .filter((x) => x.answer)
  for (const { s, answer } of shuffle(items)) {
    const options = shuffle(
      [...new Set(items.map((x) => x.answer))].filter((w) => !s.toLowerCase().includes(w)),
    )
    for (const w of rank.keys()) {
      if (options.length >= 3) break
      if (!s.toLowerCase().includes(w) && !options.includes(w)) options.push(w)
    }
    if (options.length < 3) continue
    const choices = shuffle([...options.slice(0, 3), answer])
    out.push({
      prompt: s.replace(new RegExp("(?<![\\p{L}\\p{M}'-])"+answer+"(?![\\p{L}\\p{M}'-])","giu"), '_____'),
      options: choices,
      correct: choices.indexOf(answer),
      explanation: s,
    })
    if (out.length === count) break
  }
  if (!out.length) throw new Error('Add more varied study notes to generate a quiz.')
  return out
}
