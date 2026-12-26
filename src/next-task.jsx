import React from 'react'
import { Button } from './ui'
import { nextStudyTask } from './next-task.js'

export function NextTask({ state, community, open, navigate }) {
  const step = nextStudyTask(state, community?.published, new Date(), community?.slots)
  function start() {
    if (step.page) navigate(step.page)
    else if (step.material) open('material', step.material)
    else if (step.materialId) open('quiz', { materialId: step.materialId })
    else open(step.dialog)
  }
  return (
    <section className="next-study" aria-label="Next study task">
      <div>
        <small>Next study task</small>
        <h3>{step.title}</h3>
        <p>{step.reason}</p>
      </div>
      <Button secondary onClick={start}>
        {step.label}
      </Button>
    </section>
  )
}
