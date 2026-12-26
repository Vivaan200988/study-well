import {SiteControls} from './site-controls'
import {AccountPrivacy} from './privacy'
import React, { useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
export function Support({ community, refresh }) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  async function act(work) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="learn-form">
      <details>
        <summary>Contact us</summary>
        {community.settings?.contact && <p>{community.settings.contact}</p>}
        <form
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault()
            act(async () => {
              await api('/community/contact', 'POST', { message })
              setMessage('')
              await refresh()
              setNotice('Your request is in the support inbox.')
            })
          }}
        >
          <label>
            How can we help?
            <textarea
              required
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="For a missing syllabus, include the college, branch and semester."
            />
          </label>
          <Button busy={busy}>Send request</Button>
        </form>
        {community.tickets?.map((t) => (
          <p key={t.id}>
            <strong>{t.resolved ? 'Resolved' : t.reply ? 'In progress' : 'Open'}</strong> ·{' '}
            {t.message}
            {t.reply && (
              <>
                <br />
                Support reply · {t.reply}
              </>
            )}
          </p>
        ))}
      </details>
      <details><summary>Subscription plans</summary><SiteControls/></details>
      <details><summary>Account privacy</summary><AccountPrivacy/></details>
      <a className="text-link" href="/terms.html">
        Terms and conditions
      </a>
      <span role="status">{notice}</span>
      <ErrorMsg error={error} />
    </section>
  )
}
