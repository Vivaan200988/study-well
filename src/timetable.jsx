import React, { useState } from 'react'
import { api, printDate } from './data'
import { Button, ErrorMsg, Select } from './ui'
import { studySchedule } from './plan'
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export function Timetable({ state, community, refresh, open, navigate }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function change(path, data) {
    setError('')
    setBusy(true)
    try {
      await api('/community/' + path, 'POST', data)
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const {plan, conflicts} = studySchedule(state, community.slots, new Date(), community.published || [])
  return (
    <>
      <section className="panel learn-card space-top">
        <h2>Weekly timetable</h2>
        <p>Add the times you have free to study.</p>
        <form
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault()
            const v = Object.fromEntries(new FormData(e.currentTarget))
            change('slot', { ...v, minutes: +v.minutes, weekday: +v.weekday })
          }}
        >
          <div className="field-row">
            <label>
              Weekday
              <Select name="weekday" defaultValue="1">
                {days.map((d, i) => (
                  <option value={i} key={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Start time
              <input required type="time" name="clock" defaultValue="17:00" />
            </label>
            <label>
              Minutes
              <input required type="number" name="minutes" defaultValue={45} min={5} max={480} />
            </label>
          </div>
          <Button disabled={busy}>Add study slot</Button>
        </form>
        <ErrorMsg error={error} />
        {community.slots.map((s) => (
          <div key={s.id} className="study-row">
            <span>
              {days[s.weekday]} · {s.clock} · {s.minutes} min
            </span>
            <Button secondary disabled={busy} onClick={() => change('drop', { id: s.id })}>
              Remove
            </Button>
          </div>
        ))}
      </section>
      <section className="panel learn-card space-top">
        <h2>Your next two weeks</h2>
        <p>Sessions prioritize approaching exams and subjects with lower quiz scores.</p>
        {conflicts.map(({date,slot,exam}) => <p key={date + slot.id}>
          {printDate(date)} · {slot.clock} study slot skipped because {exam.title} starts at {exam.time}.
          {' '}Choose another free time in your weekly timetable.
        </p>)}
        {!plan.length && (
          <p>Add an upcoming exam and a free slot before its start time to generate your plan.</p>
        )}
        {plan.map((p) => (
          <div className="study-row" key={p.date + p.slot.id}>
            <span>
              <b>
                {p.activity} · {p.topic || p.exam.title}
              </b>
              <small>
                {printDate(p.date)} at {p.slot.clock} · {p.slot.minutes} min
                {p.material ? ' · ' + p.material.title : ''}
              </small>
            </span>
            {p.material && (
              <Button
                secondary
                onClick={() =>
                  p.activity === 'Test recall'
                    ? open('quiz', { materialId: p.material.id })
                    : open('material', p.material)
                }
              >
                Practice
              </Button>
            )}
          </div>
        ))}
      </section>
    </>
  )
}
