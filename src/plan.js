import { dateKey } from './data.js'
export function studySchedule(state, slots, now = new Date(), assignments = []) {
  const used = new Map(),
    plan = [],
    conflicts = []
  const timedExams = state.exam.map((e) => ({ ...e, at: +new Date(e.date + 'T' + e.time) }))
  const score = (subject) => {
    const results = state.result.filter((r) => r.subject.toLowerCase() === subject.toLowerCase())
    return results.length ? results.reduce((s, r) => s + r.score, 0) / results.length : 70
  }
  for (let day = 0; day < 14; day++) {
    const d = new Date(now)
    d.setDate(d.getDate() + day)
    for (const slot of [...slots]
      .filter((s) => s.weekday === d.getDay())
      .sort((a, b) => a.clock.localeCompare(b.clock))) {
      const when = new Date(dateKey(d) + 'T' + slot.clock),
        end = +when + slot.minutes * 60000
      if (when < now) continue
      const clash = timedExams.find((e) => e.at >= +when && e.at < end)
      if (clash) {
        conflicts.push({ date: dateKey(d), slot, exam: clash })
        continue
      }
      const exams = timedExams.filter((e) => e.at >= end)
      const weight = (e) =>
        (1 + (used.get(e.id) || 0)) *
        Math.sqrt(1 + (e.at - end) / 86400000) *
        (0.6 + score(e.subject) / 100)
      const exam = exams.sort((a, b) => weight(a) - weight(b))[0]
      if (!exam) continue
      const n = used.get(exam.id) || 0
      used.set(exam.id, n + 1)
      const related = state.material
        .filter(
          (m) =>
            m.subject.toLowerCase() === exam.subject.toLowerCase() ||
            m.title.toLowerCase().includes(exam.subject.toLowerCase()),
        )
        .sort((a, b) => Number(b.purpose === 'Syllabus') - Number(a.purpose === 'Syllabus'))
      const material =
        state.material.find((m) => m.id === exam.materialId) || related[n % related.length]
      const tasks = assignments.filter(
        (t) =>
          t.kind === 'Revision task' && t.subject?.toLowerCase() === exam.subject.toLowerCase(),
      )
      const completed = new Set(tasks.filter((t) => t.completed).map((t) => t.title.toLowerCase()))
      const topics = [
        ...new Set([
          ...tasks.filter((t) => !t.completed).map((t) => t.title),
          ...(material?.topics || []),
        ]),
      ].filter((topic) => !completed.has(topic.toLowerCase()))
      const topic = topics[n % topics.length]
      plan.push({
        topic,
        date: dateKey(d),
        slot,
        exam,
        material,
        activity: ['Review theory', 'Work a practical example', 'Test recall'][n % 3],
      })
    }
  }
  return { plan, conflicts }
}

export function preparationPlan(state, slots, now = new Date(), assignments = []) {
  return studySchedule(state, slots, now, assignments).plan
}
