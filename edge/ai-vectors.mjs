// Distributional random indexing: terms accumulate sparse context vectors for
// words around them. A shared deterministic basis allows cosine comparisons.
const dim = 48,
  maxTerms = 1600
export const tokenize = (s) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []
const stop = new Set(
  'a an and are as at be by can do does explain for from how i in is it my of on or please summarize that the this to what which with would you'.split(
    ' ',
  ),
)
export const terms = (s) => tokenize(s).filter((w) => !stop.has(w) && w.length <= 80)
const normalize = (v) => {
  const norm = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0))
  return norm ? Array.from(v, (x) => Math.round((96 * x) / norm)) : Array(dim).fill(0)
}
const direction = (word) => {
  let hash = 2166136261
  for (let i = 0; i < word.length; i++) hash = Math.imul(hash ^ word.charCodeAt(i), 16777619)
  const n = hash >>> 0
  return [
    [n % dim, n & 256 ? 1 : -1],
    [(n >>> 12) % dim, n & 1024 ? 1 : -1],
  ]
}
export function buildVectors(text) {
  const words = terms(text).slice(0, 22000),
    counts = new Map()
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1)
  const vocab = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTerms)
    .map((x) => x[0])
  const vectors = new Map(vocab.map((w) => [w, new Float32Array(dim)])),
    basis = new Map(vocab.map((w) => [w, direction(w)]))
  for (let i = 0; i < words.length; i++) {
    const v = vectors.get(words[i])
    if (!v) continue
    for (let j = Math.max(0, i - 3); j <= Math.min(words.length - 1, i + 3); j++) {
      if (j === i) continue
      const b = basis.get(words[j])
      if (!b) continue
      for (const [index, sign] of b)
        v[index] += sign / (Math.abs(i - j) * Math.sqrt(counts.get(words[j])))
    }
  }
  return Object.fromEntries([...vectors].map(([w, v]) => [w, normalize(v)]))
}
export function embedding(words, vocab) {
  const vector = new Float32Array(dim)
  for (const w of new Set(words)) {
    if (!Object.hasOwn(vocab, w)) continue
    const v = vocab[w]
    for (let i = 0; i < dim; i++) vector[i] += v[i]
  }
  return normalize(vector)
}
export function similarity(a, b) {
  return a.reduce((sum, v, i) => sum + v * b[i], 0) / (96 * 96)
}
