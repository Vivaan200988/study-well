import React, { useEffect, useRef, useState } from 'react'
import { api } from './data'
import { Button, Empty, ErrorMsg, PageHead, Select } from './ui'
export const duration = (s) =>
  s < 60 ? Math.floor(s) + ' sec' : Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm'
export function Community({ community: c, refresh, state }) {
  const [code, setCode] = useState(''),
    [selected, setSelected] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(Date.now()),
    lastActivity = useRef(Date.now())
  useEffect(() => {
    if (!c.profile.started) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [c.profile.started])
  useEffect(() => {
    if (!c.profile.started) return
    const active = () => {
      lastActivity.current = Date.now()
    }
    const stop = () => {
      if (!c.profile.started) return
      fetch('/api/community/stop', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        keepalive: true,
      })
    }
    const visible = () => {
      if (document.hidden) stop()
    }
    for (const event of ['pointerdown', 'keydown', 'touchstart', 'scroll'])
      addEventListener(event, active, { passive: true })
    document.addEventListener('visibilitychange', visible)
    addEventListener('pagehide', stop)
    const heartbeat = setInterval(async () => {
      if (document.hidden || Date.now() - lastActivity.current > 120000) {
        stop()
        await refresh()
        return
      }
      try {
        await api('/community/heartbeat', 'POST', {})
        await refresh()
      } catch {}
    }, 30000)
    return () => {
      clearInterval(heartbeat)
      document.removeEventListener('visibilitychange', visible)
      removeEventListener('pagehide', stop)
      for (const event of ['pointerdown', 'keydown', 'touchstart', 'scroll'])
        removeEventListener(event, active)
    }
  }, [c.profile.started, refresh])
  async function act(action, data, message) {
    setError('')
    setBusy(true)
    try {
      await api('/community/' + action, 'POST', data)
      await refresh()
      setNotice(message)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHead
        title="Study circle"
        description="Connect by invitation and choose which materials to share."
      />
      <div className="study-grid">
        <section className="panel learn-card">
          <h2>Study timer</h2>
          <p>
            Counts active study time only while this tab is visible. It pauses when you leave or
            after two minutes without activity.
          </p>
          <strong className="timer">
            {duration(
              c.profile.started
                ? c.profile.seconds +
                    Math.max(0, now / 1000 - (c.profile.last_seen || c.profile.started))
                : c.profile.seconds,
            )}
          </strong>
          <Button
            disabled={busy}
            onClick={() =>
              act(
                c.profile.started ? 'stop' : 'start',
                {},
                c.profile.started ? 'Study session saved.' : 'Timer started.',
              )
            }
          >
            {c.profile.started ? 'Finish session' : 'Start studying'}
          </Button>
        </section>
        <section className="panel learn-card">
          <h2>Add a friend</h2>
          <p>Give your invitation code to someone you know.</p>
          <code className="invite-code">{c.profile.code}</code>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault()
              act('invite', { code: code.trim().toLowerCase() }, 'Friend request sent.')
            }}
          >
            <input
              aria-label="Friend invitation code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              maxLength={16}
              placeholder="Their invitation code"
            />
            <Button disabled={busy}>Invite</Button>
          </form>
        </section>
      </div>
      <ErrorMsg error={error} />
      {notice && (
        <p role="status" className="form-note">
          {notice}
        </p>
      )}
      <section className="panel learn-card space-top">
        <h2>Friends and requests</h2>
        {!c.friends.length && <p>No connections yet.</p>}
        {state.material.length > 0 && (
          <label className="learn-label">
            Material to share
            <Select value={selected} onChange={(e) => setSelected(e.target.value)}>
              <option value="">Select a material</option>
              {state.material.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </Select>
          </label>
        )}
        {c.friends.map((f) => (
          <div key={f.code} className="study-row">
            <span>
              <b>{f.handle}</b>
              <small>
                {f.accepted
                  ? f.seconds == null
                    ? 'Friend'
                    : duration(f.seconds) + ' studied'
                  : f.direction === 'sent'
                    ? 'Request sent'
                    : 'Wants to connect'}
              </small>
            </span>
            {!f.accepted && f.direction === 'received' && (
              <Button
                disabled={busy}
                onClick={() => act('accept', { code: f.code }, 'Friend added.')}
              >
                Accept
              </Button>
            )}
            {!!f.accepted && (
              <Button
                disabled={!selected || busy}
                onClick={() =>
                  act(
                    'share',
                    { code: f.code, material: selected },
                    'Material shared with ' + f.handle + '.',
                  )
                }
              >
                Share
              </Button>
            )}
            <Button
              secondary
              disabled={busy}
              onClick={() =>
                act('unlink', { code: f.code }, 'Connection removed. Shared-file access revoked.')
              }
            >
              {f.accepted ? 'Remove' : f.direction === 'sent' ? 'Cancel' : 'Decline'}
            </Button>
          </div>
        ))}
      </section>
      <section className="panel learn-card space-top">
        <h2>Shared with you</h2>
        {!c.received.length && <p>Files shared by accepted friends appear here.</p>}
        {c.received.map((m) => (
          <div className="study-row" key={m.id}>
            <span>
              <b>{m.title}</b>
              <small>From {m.handle}</small>
            </span>
            <a
              className="btn secondary"
              href={'/api/materials/' + m.material + '/file?share=' + m.id}
              download
            >
              Download
            </a>
          </div>
        ))}
      </section>
      <a className="btn secondary space-top" href="#leaderboard">View worldwide leaderboard</a>
    </>
  )
}

export function Leaderboard({community: c}) {
  const minutes = Math.floor(c.profile.seconds / 60)
  return (
    <>
      <PageHead title="Worldwide leaderboard" description="Completed study time from learners who choose to share their ranking."/>
      <section className="panel learn-card space-top">
        <h2>Study rankings</h2>
        <p>
          Each completed study minute earns 1 XP. The top 50 participants and your own rank appear here. <a href="#profile">Ranking preferences</a>
        </p>
        <div className="form-note">
          <b>Your next study milestone</b>
          <p>
            {minutes} XP · {minutes} completed minutes · Next milestone at{' '}
            {(Math.floor(c.profile.seconds / 1800) + 1) * 30} minutes
          </p>
          <progress
            aria-label="Progress toward the next 30 study minutes"
            max="1800"
            value={c.profile.seconds % 1800}
          />
        </div>
        {!c.leaders.length ? (
          <p>No ranked sessions yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Username</th>
                <th>Study time</th><th>XP</th>
              </tr>
            </thead>
            <tbody>
              {c.leaders.map((l) => (
                <tr
                  key={l.handle}
                  className={l.handle === c.profile.handle ? 'rank-self' : undefined}
                >
                  <td>{l.position}</td>
                  <td>
                    {l.handle}
                    {l.handle === c.profile.handle ? ' (you)' : ''}
                  </td>
                  <td>{duration(l.seconds)}</td><td>{Math.floor(l.seconds / 60)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
