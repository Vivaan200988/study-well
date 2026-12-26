import React, { useState, useEffect } from 'react'
import { Bell, CalendarDays, UserRoundCheck } from 'lucide-react'
import { api, daysUntil, printDate } from './data'
import { Button, Empty, Modal } from './ui'

export function Notifications({
  state,
  community,
  refresh,
  close,
  open,
  navigate,
  activity,
  fetchActivity,
  feedError,
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [sessions,setSessions]=useState([]),[sessionError,setSessionError]=useState('')
  useEffect(()=>{let alive=true;api('/study/sessions').then(rows=>{if(alive)setSessions(rows.filter(s=>s.starts<=Date.now()/1000+86400))}).catch(e=>{if(alive)setSessionError(e.message)});return()=>{alive=false}},[])
  const requests = community.friends.filter((x) => !x.accepted && x.direction === 'received')
  const exams = state.exam
    .filter((e) => daysUntil(e.date) >= 0 && daysUntil(e.date) <= 7)
    .sort((a, b) => a.date.localeCompare(b.date))
  async function act(action, code) {
    setBusy(true)
    setError('')
    try {
      await api('/community/' + action, 'POST', { code })
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Notifications"
      subtitle="Class updates, study activity and upcoming exams."
      onClose={close}
    >
      {!!sessions.length&&<section><h3>Live sessions in the next 24 hours</h3>{sessions.map(s=><p key={s.id}><a href={s.url} rel="noreferrer" target="_blank">{s.title}</a> · {new Date(s.starts*1000).toLocaleString()}</p>)}</section>}
      {sessionError&&<p role="status">Live session reminders unavailable · {sessionError}</p>}
      {feedError && (
        <p role="alert">
          {feedError} <button onClick={fetchActivity}>Retry</button>
        </p>
      )}
      {activity.unread > 0 && (
        <Button
          secondary
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await api('/community/seen', 'POST', { through: activity.items[0].id })
              await fetchActivity()
            } catch (e) {
              setError(e.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Mark all as read ({activity.unread})
        </Button>
      )}
      {error && <p className="error">{error}</p>}
      {requests.map((r) => (
        <div className="reminder" key={r.code}>
          <UserRoundCheck size={21} />
          <span>
            <b>{r.handle}</b>
            <small>Wants to connect</small>
          </span>
          <Button disabled={busy} onClick={() => act('accept', r.code)}>
            Accept
          </Button>
          <Button secondary disabled={busy} onClick={() => act('unlink', r.code)}>
            Decline
          </Button>
        </div>
      ))}
      {activity.items.map((item) => (
        <button
          key={item.id}
          className={'reminder activity-item ' + (item.seen ? '' : 'activity-unread')}
          onClick={async () => {
            try {
              if (!item.seen) {
                await api('/community/seen', 'POST', { through: item.id, single: true })
                await fetchActivity()
              }
              if (item.destination === 'settings') open('settings')
              else if (item.destination !== 'notifications') {
                close()
                navigate(
                  community.profile.role === 'teacher' && item.destination === 'materials'
                    ? 'classes'
                    : item.destination,
                )
              }
            } catch (e) {
              setError(e.message)
            }
          }}
        >
          <small>
            {item.kind} · {new Date(item.created * 1000).toLocaleString()}
          </small>
          <b>{item.title}</b>
          <span>{item.detail}</span>
        </button>
      ))}
      {exams.map((e) => (
        <button key={e.id} className="reminder" onClick={() => open('exam', e)}>
          <CalendarDays size={21} />
          <span>
            <b>{e.title}</b>
            <small>
              {printDate(e.date)} at {e.time}
            </small>
          </span>
        </button>
      ))}
      {!activity.items.length && !requests.length && !exams.length && (
        <Empty icon={Bell} title="All caught up">
          Your next study or classroom update will appear here.
        </Empty>
      )}
    </Modal>
  )
}
