import React, { useEffect, useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
export function SiteControls({ owner = false }) {
  const [v, set] = useState(null),
    [err, error] = useState(''),
    [msg, note] = useState(''),
    [busy, b] = useState(false)
  const load = () =>
    api('/study/plans')
      .then(set)
      .catch((e) => error(e.message))
  useEffect(() => {
    load()
  }, [])
  async function save(e) {
    e.preventDefault()
    if (v.maintenance && !confirm('Enable maintenance and pause student and teacher access?'))
      return
    b(true)
    error('')
    note('')
    try {
      await api('/study/plans', 'POST', { ...v, maintenance: !!v.maintenance })
      await load()
      note('Settings saved.')
    } catch (e) {
      error(e.message)
    } finally {
      b(false)
    }
  }
  if (!v)
    return (
      <section>
        {err ? (
          <>
            <ErrorMsg error={err} />
            <Button secondary onClick={load}>
              Retry
            </Button>
          </>
        ) : (
          'Loading plans…'
        )}
      </section>
    )
  if (!owner)
    return (
      <section>
        <h3>Studywell plans</h3>
        <p>Current access · <strong>Free</strong></p>
        <p>
          <b>Free · ₹0</b>
          <br />
          Syllabuses, classes, live session links, AI study help and practice.
        </p>
        <p className="muted">Paid plans are paused while Studywell is in its free launch phase.</p>
      </section>
    )
  return (
    <form className="learn-form" onSubmit={save}>
      <h2>Plans and site availability</h2>
      <p>Studywell is currently free for every learner. Paid plan settings are hidden until a payment gateway is deliberately enabled.</p>
      <label>
        <input
          type="checkbox"
          checked={!!v.maintenance}
          onChange={(e) => set({ ...v, maintenance: e.target.checked })}
        />{' '}
        Enable maintenance mode
      </label>
      <label>
        Message for students and teachers
        <textarea
          required
          maxLength="220"
          value={v.message}
          onChange={(e) => set({ ...v, message: e.target.value })}
        />
      </label>
      <Button busy={busy}>Save site controls</Button>
      <ErrorMsg error={err} />
      <p role="status">{msg}</p>
    </form>
  )
}
