// Describe observed practice outcomes rather than fitting a pass probability without exam outcomes.
export function readiness(exam, results, tasks) {
  const subject = exam.subject.trim().toLocaleLowerCase(),
    recent = results
      .filter((r) => r.subject?.trim().toLocaleLowerCase() === subject && r.total > 0)
      .sort((a, b) => b.created.localeCompare(a.created))
      .slice(0, 5)
  const relevant = tasks.filter(
    (t) => t.kind === 'Revision task' && t.subject?.trim().toLocaleLowerCase() === subject,
  )
  const total = recent.reduce((sum, r) => sum + r.total, 0),
    correct = recent.reduce((sum, r) => sum + r.correctCount, 0)
  const percent = total ? Math.round((100 * correct) / total) : null,
    target = exam.targetMarks ?? exam.passMarks
  const targetPercent =
    exam.totalMarks > 0 && target != null ? Math.ceil((100 * target) / exam.totalMarks) : null
  return {
    percent,
    targetPercent,
    attempts: recent.length,
    total,
    correct,
    remaining: relevant.filter((t) => !t.completed).map((t) => t.title),
  }
}
