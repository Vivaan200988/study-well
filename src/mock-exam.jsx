import {SaveMistake} from './mistakes'
import React, { useEffect, useState } from 'react'
import { Button, Select, ErrorMsg } from './ui'
import { Dictate } from './dictate'
import { api } from './data'
export function MockReview({ result }) {
  return (
    <div className="review">
      <h3>Mock exam review</h3>
      <p>
        {result.marks} of {result.total} marks · wrong answers cost {result.penalty} each · blanks
        score zero.
      </p>
      {result.review?.map((q, i) => (
        <details key={i}>
          <summary>
            {i + 1}. {q.outcome === null ? 'Unanswered' : q.outcome ? 'Correct' : 'Review'} ·{' '}
            {q.type}
          </summary>
          <p>{q.prompt}</p>
          <p>Your answer · {q.answer}</p>
          <p>Answer key · {q.expected}</p>
          <blockquote>{q.explanation}</blockquote>
          {q.outcome!==true&&<SaveMistake result={result} index={i}/>}
        </details>
      ))}
    </div>
  )
}
export function MockExam({ state, refresh }) {
  const [a, set] = useState(null),
    [result, res] = useState(null),
    [idx, index] = useState(0),
    [input, edit] = useState(null),
    [busy, b] = useState(true),
    [error, err] = useState(''),
    [tick, time] = useState(Date.now())
  const [limit, setLimit] = useState(20)
  useEffect(() => {
    api('/ai/status')
      .then((s) => {
        setLimit(s.plan.mockQuestions)
        n((x) => Math.min(x, s.plan.mockQuestions))
      })
      .catch(() => {})
  }, [])
  const [selectedMaterial, file] = useState(state.material[0]?.id || ''),
    [count, n] = useState(10),
    [minutes, duration] = useState(15),
    [penalty, cost] = useState(0)
  const material = state.material.some(m => m.id === selectedMaterial) ? selectedMaterial : state.material[0]?.id || ''
  function accept(value, i = 0) {
    if (value?.result) {
      res(value.result)
      set(null)
      refresh().catch((e) => err(e.message))
      return
    }
    set(value)
    res(null)
    index(i)
    edit(value?.answers?.[i] ?? null)
  }
  async function run(fn) {
    b(true)
    err('')
    try {
      await fn()
    } catch (e) {
      err(e.message)
    } finally {
      b(false)
    }
  }
  useEffect(() => {
    let alive = true
    api('/ai/mock/current')
      .then((x) => {
        if (alive) accept(x)
      })
      .catch((e) => alive && err(e.message))
      .finally(() => alive && b(false))
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (!a) return
    const timer = setInterval(() => time(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [a?.id])
  const remaining = a ? Math.max(0, a.deadline - Math.floor(tick / 1000)) : 0
  useEffect(() => {
    if (a && !remaining && !busy && !error) run(async () => accept(await api('/ai/mock/current')))
  }, [remaining, busy, a?.id, error])
  const q = a?.items[idx]
  async function save(next, finish = false) {
    let current = a
    if (JSON.stringify(input) !== JSON.stringify(a.answers[idx]))
      current = await api('/ai/mock/answer', 'POST', {
        id: a.id,
        version: a.version,
        index: idx,
        answer: input,
      })
    if (current.result) {
      accept(current)
      return
    }
    if (finish)
      accept(await api('/ai/mock/finish', 'POST', { id: current.id, version: current.version }))
    else accept(current, next)
  }
  return (
    <section className="panel learn-card space-top">
      <h2>Timed mock exam</h2>
      <ErrorMsg error={error} />
      {error && (
        <Button
          secondary
          disabled={busy}
          onClick={() => run(async () => accept(await api('/ai/mock/current')))}
        >
          Reload attempt
        </Button>
      )}
      {result ? (
        <>
          <MockReview result={result} />
          <Button secondary onClick={() => res(null)}>
            Prepare another mock
          </Button>
        </>
      ) : a ? (
        <>
          <p role="timer">
            {Math.floor(remaining / 60)}m {remaining % 60}s remaining ·{' '}
            {
              a.answers.filter((x) => x !== null && x !== '' && (!Array.isArray(x) || x.length))
                .length
            }{' '}
            answers saved
          </p>
          <h3>
            Question {idx + 1} of {a.items.length}
          </h3>
          <p>{q.prompt}</p>
          <fieldset className="learn-form" disabled={busy || !remaining}>
            <legend>{q.type === 'multi' ? 'Choose all matching terms' : 'Your answer'}</legend>
            {q.options ? (
              q.options.map((opt, i) => (
                <label key={i} className="ai-check">
                  <input
                    name="mock-option"
                    type={q.type === 'multi' ? 'checkbox' : 'radio'}
                    checked={
                      q.type === 'multi' ? Array.isArray(input) && input.includes(i) : input === i
                    }
                    onChange={() =>
                      edit(
                        q.type === 'multi'
                          ? (input || []).includes(i)
                            ? input.filter((x) => x !== i)
                            : [...(input || []), i]
                          : i,
                      )
                    }
                  />
                  {opt}
                </label>
              ))
            ) : (
              <>
                <input
                  aria-label="Answer"
                  inputMode={q.type === 'number' ? 'decimal' : 'text'}
                  maxLength={180}
                  value={input ?? ''}
                  onChange={(e) => edit(e.target.value)}
                />
                {q.type === 'oral' && (
                  <Dictate
                    language="English"
                    disabled={busy}
                    onText={(x) => edit(x.slice(0, 180))}
                    onError={err}
                  />
                )}
              </>
            )}
            <div className="chips">
              <Button secondary type="button" onClick={() => edit(null)}>
                Clear answer
              </Button>
              <Button secondary disabled={!idx} onClick={() => run(() => save(idx - 1))}>
                Save and go back
              </Button>
              {idx < a.items.length - 1 && (
                <Button onClick={() => run(() => save(idx + 1))}>Save and continue</Button>
              )}
              <Button
                secondary
                onClick={() => {
                  if (window.confirm('Finish this mock with the answers entered?'))
                    run(() => save(idx, true))
                }}
              >
                Finish mock
              </Button>
            </div>
          </fieldset>
          <small>
            Moving between questions saves the current answer. When time runs out, saved answers are
            marked.
          </small>
        </>
      ) : (
        <form
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              time(Date.now())
              accept(await api('/ai/mock/start', 'POST', { material, count, minutes, penalty }))
            })
          }}
        >
          <p>Practise with questions drawn from your file. Each correct answer earns one mark.</p>
          <label>
            Study material
            <Select required value={material} onChange={(e) => file(e.target.value)}>
              <option value="">Select material</option>
              {state.material.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </Select>
          </label>
          <div className="field-row">
            <label>
              Maximum questions
              <Select value={count} onChange={(e) => n(+e.target.value)}>
                {[...new Set([5, 10, 20, limit])]
                  .filter((x) => x <= limit)
                  .sort((a, b) => a - b)
                  .map((x) => (
                    <option key={x}>{x}</option>
                  ))}
              </Select>
            </label>
            <label>
              Minutes
              <input
                type="number"
                min="1"
                max="180"
                required
                value={minutes}
                onChange={(e) => duration(+e.target.value)}
              />
            </label>
            <label>
              Penalty for a wrong answer
              <Select value={penalty} onChange={(e) => cost(+e.target.value)}>
                {[0, 0.25, 0.5, 1].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </label>
          </div>
          <Button disabled={busy || !material}>Start timed mock</Button>
        </form>
      )}
    </section>
  )
}
