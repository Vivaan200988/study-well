import {readiness} from './readiness'
import {dateKey} from './data'
import React from 'react'
import { NextTask } from './next-task.jsx'
export function StudyProgress({ state, community, open, navigate }) {
  const tasks = (community?.published || []).filter((r) => r.kind === 'Revision task')
  const buckets = new Map()
  for (const r of tasks) {
    const key = [r.subject, r.module].filter(Boolean).join(' · ') || 'Revision'
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(r)
  }
  const completed = tasks.filter((r) => r.completed).length
  return (
    <section className="panel learn-card space-top">
      <h2>Revision progress</h2>
      <p>
        {Math.floor((community?.profile?.seconds || 0) / 60)} recorded focus minutes
        {tasks.length
          ? ' · ' + completed + ' of ' + tasks.length + ' assigned revision tasks complete'
          : ''}
      </p>
      {tasks.length > 0 && (
        <>
          <progress max={tasks.length} value={completed} />
          <p>
            {Math.round((completed / tasks.length) * 100)}% of your assigned checklist complete.
          </p>
          <details>
            <summary>Progress by module</summary>
            {[...buckets].map(([key, rows]) => (
              <p key={key}>
                {key} · {rows.filter((r) => r.completed).length}/{rows.length} complete
              </p>
            ))}
          </details>
        </>
      )}
      {state.exam.filter(e=>e.date>=dateKey()).map(e=>{
        const r=readiness(e,state.result,tasks)
        return <details key={e.id}><summary>{e.title} · readiness estimate</summary>{r.percent===null?<p>Complete a quiz in {e.subject} to estimate readiness.</p>:<p>Practice accuracy is {r.percent}% across {r.attempts} recent attempts ({r.correct}/{r.total} answers). {r.targetPercent===null?'Add an exam target to compare.':'Your target is '+r.targetPercent+'%. '+(r.percent>=r.targetPercent?'Recent practice meets that target.':'Recent practice is below that target.')}</p>}<p>Practice conditions and topic coverage can differ from the actual exam.</p>{r.remaining.length>0&&<p>Remaining revision tasks · {r.remaining.join(', ')}</p>}</details>
      })}
      <NextTask {...{state,community,open,navigate}}/>
    </section>
  )
}
