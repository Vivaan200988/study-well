import React, { useState, useEffect } from 'react'
import { api } from './data'
import { Button, Select, ErrorMsg } from './ui'
const levels = [
  'University',
  'Course',
  'Branch',
  'Academic year',
  'Semester',
  'Subject',
  'Module',
  'Topic',
]
const empty = { name: '', status: 'Draft', position: 0, parent: '' }
export function Hierarchy() {
  const [rows, set] = useState([]),
    [form, edit] = useState(empty),
    [q, search] = useState(''),
    [error, err] = useState(''),
    [busy, b] = useState(false),
    [notice, n] = useState('')
  async function load() {
    set(await api('/community/tree', 'POST', {}))
  }
  useEffect(() => {
    load().catch((e) => err(e.message))
  }, [])
  async function save(action) {
    if (action === 'delete-node' && !confirm('Delete this archived category?')) return
    b(true)
    err('')
    n('')
    try {
      await api('/community/' + action, 'POST', form)
      await load()
      edit(empty)
      n('Catalog updated.')
    } catch (e) {
      err(e.message)
    } finally {
      b(false)
    }
  }
  const depth = form.id
    ? form.depth
    : form.parent
      ? (rows.find((r) => r.id === form.parent)?.depth ?? -1) + 1
      : 0
  return (
    <div className="learn-form">
      <h2>Academic hierarchy</h2>
      <label>
        Find a category
        <input value={q} onChange={(e) => search(e.target.value)} />
      </label>
      <div className="managed-list">
        {rows
          .filter((r) => r.path.toLowerCase().includes(q.toLowerCase()))
          .map((r) => (
            <button key={r.id} className="btn secondary" onClick={() => edit(r)}>
              {r.path} · {r.status}
            </button>
          ))}
      </div>
      <Button secondary onClick={() => edit(empty)}>
        New category
      </Button>
      <form
        className="learn-form"
        onSubmit={(e) => {
          e.preventDefault()
          save('save-node')
        }}
      >
        <label>
          Parent category
          <Select
            disabled={!!form.id}
            value={form.parent || ''}
            onChange={(e) => edit({ ...form, parent: e.target.value })}
          >
            <option value="">Top level</option>
            {rows
              .filter((r) => r.depth < 7)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.path}
                </option>
              ))}
          </Select>
        </label>
        <label>
          {levels[depth]} name
          <input
            required
            maxLength={150}
            value={form.name}
            onChange={(e) => edit({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          Order
          <input
            required
            type="number"
            min="0"
            max="9999"
            value={form.position}
            onChange={(e) => edit({ ...form, position: Number(e.target.value) })}
          />
        </label>
        <label>
          Status
          <Select value={form.status} onChange={(e) => edit({ ...form, status: e.target.value })}>
            {['Draft', 'Published', 'Archived'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </Select>
        </label>
        <Button busy={busy}>Save category</Button>
      </form>
      {form.id && form.status === 'Archived' && (
        <Button secondary disabled={busy} onClick={() => save('delete-node')}>
          Delete archived category
        </Button>
      )}
      <ErrorMsg error={error} />
      <p role="status">{notice}</p>
    </div>
  )
}
