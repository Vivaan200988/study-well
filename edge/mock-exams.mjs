import { accountPlan } from './plans.mjs'
import { questions } from './learning.mjs'
const fail = (status, message) => {
  throw Object.assign(Error(message), { aiStatus: status })
}
const normal = (s) => String(s).normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
const now = () => Math.floor(Date.now() / 1000)
function buildItems(material, count) {
  let pool = []
  try {
    pool = questions(material.text, Math.max(40, count * 3), 'Advanced')
  } catch {}
  const items = [],
    used = new Set()
  const push = (item, source) => {
    if (!used.has(source) && items.length < count) {
      used.add(source)
      items.push(item)
    }
  }
  const numbers = material.text
    .split(/(?<=[.!?।])\s+|[\n\f]+/)
    .filter((s) => s.length >= 20 && s.length <= 480)
  for (const s of numbers) {
    const match = s.match(/(?<![\w.\-+])[-+]?\d+(?:\.\d+)?(?![\w.])/)
    if (match) {
      push(
        {
          type: 'number',
          prompt:
            'Supply the missing number from the source. ' +
            s.slice(0, match.index) +
            '___' +
            s.slice(match.index + match[0].length),
          key: match[0],
          explanation: s,
        },
        s,
      )
      break
    }
  }
  for (let n = 0; n < pool.length && items.length < count; n++) {
    const q = pool[n],
      answer = q.options[q.correct],
      type = ['single', 'blank', 'boolean', 'multi', 'oral'][n % 5]
    if (used.has(q.explanation)) continue
    const item = { type, prompt: q.prompt, key: answer, explanation: q.explanation }
    if (type === 'single') {
      item.options = q.options
      item.key = q.correct
    }
    if (type === 'boolean') {
      const yes = Math.random() < 0.5,
        word = yes ? answer : q.options[(q.correct + 1) % q.options.length]
      item.prompt =
        'Does this sentence match the source wording? ' + q.prompt.replaceAll('_____', word)
      item.options = ['True', 'False']
      item.key = yes ? 0 : 1
    }
    if (type === 'multi') {
      const found = [
        ...new Set((q.explanation.match(/\b[A-Za-z][A-Za-z-]{3,}\b/g) || []).map(normal)),
      ]
      const outside = q.options.filter((w) => !found.includes(normal(w)))
      if (found.length < 2 || outside.length < 2) continue
      item.prompt =
        'Select both terms that occur in this source passage. ' +
        q.explanation.replace(
          new RegExp('\\b(' + found.slice(0, 2).join('|') + ')\\b', 'gi'),
          '_____',
        )
      item.options = [...found.slice(0, 2), ...outside.slice(0, 2)]
      for (let j = 3; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1))
        ;[item.options[j], item.options[k]] = [item.options[k], item.options[j]]
      }
      item.key = item.options.flatMap((w, i) => (found.slice(0, 2).includes(w) ? [i] : []))
    }
    push(item, q.explanation)
  }
  if (!items.length)
    fail(422, 'This material has too little readable text for an automatically marked mock.')
  return items
}
function marked(item, answer) {
  if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null
  if (item.type === 'multi')
    return (
      Array.isArray(answer) &&
      answer.length === item.key.length &&
      [...answer].sort().every((v, i) => v === item.key[i])
    )
  if (item.type === 'number')
    return (
      /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(String(answer).trim()) &&
      Number(answer) === Number(item.key)
    )
  return typeof item.key === 'number' ? answer === item.key : normal(answer) === normal(item.key)
}
function publicAttempt(a) {
  return {
    id: a.id,
    title: a.title,
    deadline: a.deadline,
    penalty: a.penalty,
    version: a.version,
    answers: a.answers,
    items: a.items.map(({ type, prompt, options }) => ({ type, prompt, options })),
  }
}
function format(item, answer) {
  if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length))
    return 'Unanswered'
  if (Array.isArray(answer)) return answer.map((i) => item.options[i]).join(', ')
  return item.options ? item.options[answer] : String(answer)
}
export async function mockRoute({ action, method, owner, sql, table, required, data, batch }) {
  const record = (kind, id) =>
    sql(
      'SELECT value FROM ' + table + ' WHERE owner=? AND kind=? AND id=?',
      owner,
      kind,
      id,
    ).first()
  const active = () => record('mock', 'current')
  if (action === 'mock/start' && method === 'POST') {
    const plan = await accountPlan(sql, owner)
    if (
      !Number.isInteger(data.count) ||
      data.count < 1 ||
      data.count > plan.mockQuestions ||
      !Number.isInteger(data.minutes) ||
      data.minutes < 1 ||
      data.minutes > 180 ||
      ![0, 0.25, 0.5, 1].includes(data.penalty)
    )
      fail(422, 'Check question count, duration and penalty.')
    if (typeof data.material !== 'string') fail(422, 'Choose a study file.')
    const material = await required('material', data.material)
    const items = buildItems(material, data.count)
    const a = {
      id: crypto.randomUUID(),
      material: material.id,
      subject: material.subject,
      title: material.title + ' · mock exam',
      deadline: now() + data.minutes * 60,
      penalty: data.penalty,
      version: 0,
      items,
      answers: items.map(() => null),
    }
    const put = await sql(
      'INSERT OR IGNORE INTO ' + table + ' VALUES(?,?,?,?)',
      owner,
      'mock',
      'current',
      JSON.stringify(a),
    ).run()
    if (!put.meta.changes) fail(409, 'Resume your existing mock first.')
    return publicAttempt(a)
  }
  if (action === 'mock/current' && method === 'GET') {
    const row = await active()
    if (!row) return null
    const a = JSON.parse(row.value)
    return a.deadline <= now() ? finish(a) : publicAttempt(a)
  }
  if (method !== 'POST' || !['mock/answer', 'mock/finish'].includes(action))
    fail(404, 'Unknown mock action.')
  if (typeof data.id !== 'string') fail(422, 'Choose an attempt.')
  const saved = await record('result', data.id)
  if (saved) return { result: JSON.parse(saved.value) }
  const row = await active()
  if (!row) fail(404, 'Attempt unavailable.')
  const a = JSON.parse(row.value)
  if (a.id !== data.id) fail(404, 'Attempt unavailable.')
  if (a.deadline <= now()) return finish(a)
  if (a.version !== data.version)
    fail(409, 'Attempt changed in another tab. Reload it to continue.')
  if (action === 'mock/finish') return finish(a)
  const i = data.index,
    x = data.answer
  if (!Number.isInteger(i) || !a.items[i]) fail(422, 'Unknown question.')
  const item = a.items[i],
    option = (v) => Number.isInteger(v) && v >= 0 && v < item.options.length
  const valid =
    x === null ||
    (item.type === 'multi'
      ? Array.isArray(x) && x.every(option) && new Set(x).size === x.length
      : item.options
        ? option(x)
        : typeof x === 'string' && x.length <= 180)
  if (!valid) fail(422, 'Enter a valid answer.')
  a.answers[i] = x
  a.version++
  const updated = await sql(
    'UPDATE ' + table + " SET value=? WHERE owner=? AND kind='mock' AND id='current' AND value=?",
    JSON.stringify(a),
    owner,
    row.value,
  ).run()
  if (!updated.meta.changes) fail(409, 'Attempt changed in another tab. Reload it.')
  return publicAttempt(a)
  async function finish(attempt) {
    const review = attempt.items.map((q, i) => ({
      prompt: q.prompt,
      type: q.type,
      answer: format(q, attempt.answers[i]),
      expected: format(q, q.key),
      outcome: marked(q, attempt.answers[i]),
      explanation: q.explanation,
    }))
    const correctCount = review.filter((q) => q.outcome === true).length,
      wrong = review.filter((q) => q.outcome === false).length
    const total = review.length,
      marks = correctCount - attempt.penalty * wrong
    const result = {
      id: attempt.id,
      title: attempt.title,
      subject: attempt.subject,
      sourceMaterialId: attempt.material,
      mock: true,
      marks,
      penalty: attempt.penalty,
      correctCount,
      total,
      score: Math.max(0, Math.round((100 * marks) / total)),
      review,
      created: new Date().toISOString(),
    }
    const raw = JSON.stringify(attempt)
    await batch([
      sql(
        'INSERT OR IGNORE INTO ' +
          table +
          ' SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM ' +
          table +
          " WHERE owner=? AND kind='mock' AND id='current' AND value=?)",
        owner,
        'result',
        attempt.id,
        JSON.stringify(result),
        owner,
        raw,
      ),
      sql(
        'DELETE FROM ' + table + " WHERE owner=? AND kind='mock' AND id='current' AND value=?",
        owner,
        raw,
      ),
    ])
    const final = await record('result', attempt.id)
    if (!final) fail(409, 'Another tab saved changes. Reload the attempt.')
    return { result: JSON.parse(final.value) }
  }
}
