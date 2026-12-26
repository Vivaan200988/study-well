import { dateKey, printDate } from './data.js'
import { preparationPlan } from './plan.js'

const subjectKey = (value) => (value || '').trim().toLocaleLowerCase()

export function nextStudyTask(state, published = [], now = new Date(), slots = []) {
  const materials = state.material.filter((m) => !m.sample)
  const tasks = published.filter((t) => t.kind === 'Revision task' && !t.completed)
  const today = dateKey(now)
  const scheduled =
    slots.length &&
    preparationPlan(
      {
        ...state,
        material: materials,
        exam: state.exam.filter((e) => !e.sample),
        result: state.result.filter((r) => !r.sample),
      },
      slots,
      now,
      published,
    ).find((p) => p.date === today)
  if (scheduled) {
    const recall = scheduled.activity === 'Test recall'
    return {
      title: scheduled.activity + ' · ' + (scheduled.topic || scheduled.exam.title),
      reason:
        'Today at ' +
        scheduled.slot.clock +
        ' you have ' +
        scheduled.slot.minutes +
        ' minutes set aside for ' +
        scheduled.exam.subject +
        '.',
      label: scheduled.material
        ? recall
          ? 'Practise this material'
          : 'Open study material'
        : 'Open exam planner',
      materialId: recall && scheduled.material?.id,
      material: !recall && scheduled.material,
      page: scheduled.material ? undefined : 'planner',
    }
  }
  const clock = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')
  const exam = state.exam
    .filter(
      (e) => !e.sample && (e.date > today || (e.date === today && (!e.time || e.time >= clock))),
    )
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0]
  const examSubject = subjectKey(exam?.subject)
  const examTask = examSubject && tasks.find((t) => subjectKey(t.subject) === examSubject)
  const examSource =
    exam &&
    (materials.find((m) => m.id === exam.materialId) ||
      (examSubject && materials.find((m) => subjectKey(m.subject) === examSubject)))
  const task = examTask || (!examSource && tasks[0])
  if (task)
    return {
      title: task.title,
      reason: examTask
        ? exam.title + ' is on ' + printDate(exam.date) + '. This checklist item is still open.'
        : 'This item is open on your revision checklist.',
      label: 'Open revision checklist',
      page: 'syllabuses',
    }
  if (examSource)
    return {
      title: 'Practise with ' + examSource.title,
      reason: 'Your next exam is ' + exam.title + ' on ' + printDate(exam.date) + '.',
      label: 'Practise for this exam',
      materialId: examSource.id,
    }
  const scores = new Map()
  for (const r of state.result) {
    if (
      r.sample ||
      !Number.isFinite(r.correctCount) ||
      !Number.isFinite(r.total) ||
      r.total <= 0 ||
      r.correctCount < 0 ||
      r.correctCount > r.total
    )
      continue
    const subject = subjectKey(r.subject)
    const entry = scores.get(subject) || { correct: 0, total: 0 }
    entry.correct += r.correctCount
    entry.total += r.total
    scores.set(subject, entry)
  }
  const withEvidence = materials.filter((m) => scores.has(subjectKey(m.subject)))
  const accuracy = (m) => {
    const s = scores.get(subjectKey(m.subject))
    return s.correct / s.total
  }
  const source = withEvidence.sort((a, b) => accuracy(a) - accuracy(b))[0]
  if (source) {
    const result = scores.get(subjectKey(source.subject))
    return {
      title: 'Review ' + source.subject,
      reason:
        'You answered ' +
        result.correct +
        ' of ' +
        result.total +
        ' questions correctly in this subject.',
      label: 'Start adaptive practice',
      materialId: source.id,
    }
  }
  if (exam)
    return {
      title: 'Plan revision for ' + exam.title,
      reason: 'Your next exam is on ' + printDate(exam.date) + '. Set aside a study slot.',
      label: 'Open exam planner',
      page: 'planner',
    }
  if (materials.length)
    return {
      title: 'Try a recall quiz',
      reason: 'Use your material “' + materials[0].title + '” for a first practice round.',
      label: 'Practise this material',
      materialId: materials[0].id,
    }
  return {
    title: 'Add your first study material',
    reason: 'Upload notes or a course document to start practising your own topics.',
    label: 'Add study material',
    dialog: 'upload',
  }
}
