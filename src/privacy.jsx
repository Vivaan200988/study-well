import React, { useEffect, useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
export function AccountPrivacy({ manage = false }) {
  const [value, set] = useState(null),
    [busy, b] = useState(true),
    [error, err] = useState(''),
    [typed, edit] = useState(''),
    [notice, n] = useState('')
  const path = manage ? '/ai/privacy/queue' : '/ai/privacy/request'
  async function load() {
    set(await api(path))
  }
  useEffect(() => {
    let active = true
    api(path)
      .then((v) => active && set(v))
      .catch((e) => active && err(e.message))
      .finally(() => active && b(false))
    return () => {
      active = false
    }
  }, [path])
  async function act(fn, message) {
    b(true)
    err('')
    n('')
    try {
      await fn()
      await load()
      edit('')
      n(message)
    } catch (e) {
      err(e.message)
    } finally {
      b(false)
    }
  }
  return (
    <section className="learn-form">
      <h3>{manage ? 'Account deletion requests' : 'Delete Studywell account'}</h3>
      {manage ? (
        (value || []).map((r) => (
          <article key={r.id} className="panel learn-card">
            <b>{r.handle || 'Account ' + r.id.slice(0, 8)}</b>
            <p>
              {r.role || ''} · {r.stage} · requested{' '}
              {new Date(r.requested * 1000).toLocaleDateString()}
            </p>
            <Button
              secondary
              disabled={busy}
              onClick={() => {
                if (confirm('Permanently erase the requested account and its private files?'))
                  act(
                    () => api('/ai/privacy/approve', 'POST', { id: r.id, confirm: true }),
                    'Account deletion completed.',
                  )
              }}
            >
              {r.stage === 'pending' ? 'Approve permanent deletion' : 'Retry deletion'}
            </Button>
          </article>
        ))
      ) : value?.request ? (
        <>
          <p>
            Requested {new Date(value.request.requested * 1000).toLocaleDateString()}. You can
            cancel before approval.
          </p>
          <Button
            secondary
            disabled={busy}
            onClick={() => act(() => api(path, 'DELETE'), 'Deletion request cancelled.')}
          >
            Cancel deletion request
          </Button>
        </>
      ) : (
        <>
          <p>
            The site owner reviews your request. Approval permanently removes your Studywell
            profile, study files, conversations, personal results and social connections. Other
            students keep their own class records. Studywell retains an audit reference for the
            closure. Your external sign-in account is separate.
          </p>
          <label>
            Type DELETE MY STUDYWELL ACCOUNT
            <input value={typed} onChange={(e) => edit(e.target.value)} />
          </label>
          <Button
            secondary
            disabled={busy || !value || typed !== 'DELETE MY STUDYWELL ACCOUNT'}
            onClick={() =>
              act(() => api(path, 'POST', { confirm: typed }), 'Request sent to the site owner.')
            }
          >
            Request deletion
          </Button>
        </>
      )}
      {manage && Array.isArray(value) && !value.length && <p>No pending deletion requests.</p>}
      <ErrorMsg error={error} />
      <p role="status">{notice}</p>
    </section>
  )
}
