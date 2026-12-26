export async function api(path, method = 'GET', data) {
  const options = { method, credentials: 'same-origin', headers: {} }
  if (data instanceof Blob) {
    options.body = data
    options.headers['Content-Type'] =
      data.type === 'application/vnd.studywell.ocr' ? data.type : 'application/pdf'
  } else if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(data)
  }
  const response = await fetch('/api' + path, options)
  const payload = await response.json().catch(() => ({}))
  if (!response.ok)
    throw Object.assign(
      new Error(
        typeof payload.detail === 'string'
          ? payload.detail
          : 'The request could not be completed. Try again.',
      ),
      { maintenance: payload.maintenance === true },
    )
  return payload
}
export const dateKey = (day = new Date()) =>
  [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0'),
  ].join('-')
export function before(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return dateKey(d)
}
export const dayDate = (s) => new Date(String(s).slice(0, 10) + 'T12:00:00')
export const printDate = (s, options = { month: 'short', day: 'numeric' }) =>
  dayDate(s).toLocaleDateString('en-US', options)
export const avg = (xs) =>
  xs.length ? Math.round(xs.reduce((v, x) => v + x.score, 0) / xs.length) : 0
export const byNewest = (a, b) => b.created.localeCompare(a.created)
export function trends(state) {
  const days = [...new Set(state.result.map((r) => r.created.slice(0, 10)))].sort()
  let streak = 0,
    best = 0,
    run = 0,
    previous = null
  for (const day of days) {
    run = previous && Math.round((dayDate(day) - dayDate(previous)) / 86400000) === 1 ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  if (days.at(-1) >= before(1)) streak = run
  const recent = state.result.filter((x) => x.created.slice(0, 10) >= before(6))
  const prior = state.result.filter(
    (x) => x.created.slice(0, 10) >= before(13) && x.created.slice(0, 10) < before(6),
  )
  return {
    streak,
    best,
    score: avg(state.result),
    gain: prior.length && recent.length ? avg(recent) - avg(prior) : null,
    quizzes: recent.length,
    materials: state.material.filter((x) => x.created >= before(6)).length,
  }
}
export const subjectColor = (s) =>
  ({
    Biology: 'sage',
    Mathematics: 'lavender',
    Psychology: 'peach',
    Physics: 'sky',
    Chemistry: 'gold',
  })[s] || 'sky'
export const daysUntil = (s) => Math.round((dayDate(s) - dayDate(dateKey())) / 86400000)
export const subjects = [
  'Biology',
  'Mathematics',
  'Psychology',
  'Physics',
  'Chemistry',
  'Computer Science',
  'History',
  'Other',
]
