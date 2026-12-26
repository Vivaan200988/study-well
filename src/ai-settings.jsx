import React, { useEffect, useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg } from './ui'
export function AISettings() {
  const [report, set] = useState(null),
    [error, err] = useState(''),
    [busy, b] = useState(false),
    [notice, n] = useState('')
  const load = () => api('/ai/admin').then(set)
  useEffect(() => {
    load().catch((e) => err(e.message))
  }, [])
  const change = (key, value) => {
    set((r) => ({ ...r, settings: { ...r.settings, [key]: value } }))
    n('')
  }
  const s = report?.settings
  return (
    <section>
      <h2>Studywell AI settings</h2>
      <ErrorMsg error={error} />
      {!s ? (
        !error && <p>Loading configuration…</p>
      ) : (
        <>
          <form
            className="learn-form"
            onSubmit={async (e) => {
              e.preventDefault()
              b(true)
              err('')
              n('')
              try {
                await api('/ai/admin', 'POST', s)
                await load()
                n('AI settings saved.')
              } catch (e) {
                err(e.message)
              } finally {
                b(false)
              }
            }}
          >
            <label className="ai-check">
              <input
                type="checkbox"
                checked={s.enabled}
                onChange={(e) => change('enabled', e.target.checked)}
              />
              Enable model chat
            </label>
            <p>
              Configured providers:{' '}
              {report.available.join(', ') ||
                'None. Set a model and credentials in the server environment.'}
            </p>
            <details className="ai-details">
              <summary>Connect a model provider</summary>
              <p>
                In your hosting environment, set the provider key as a secret and its model ID as a
                server variable. For OpenAI use AI_OPENAI_KEY and AI_OPENAI_MODEL. For Gemini,
                Anthropic or Groq replace OPENAI with GEMINI, ANTHROPIC or GROQ. Deploy again to
                apply a Sites environment change.
              </p>
              <p>
                For a compatible inference server, set AI_OLLAMA_URL and AI_OLLAMA_MODEL. Store an
                access token in AI_OLLAMA_KEY if required.
              </p>
            </details>
            {['free', 'premium'].map((t) => (
              <label key={t}>
                Daily {t} model requests
                <input
                  type="number"
                  min="0"
                  max="10000"
                  required
                  value={s[t]}
                  onChange={(e) => change(t, Number(e.target.value))}
                />
              </label>
            ))}
            <details className="ai-details"><summary>Study plan features</summary>{Object.entries(s.plans).map(([tier,limits])=><fieldset key={tier}><legend>{tier}</legend>{Object.entries({uploadMB:['Maximum megabytes per file',24],sources:['Sources per question',10],mockQuestions:['Maximum mock questions',40]}).map(([key,[label,max]])=><label key={key}>{label}<input type="number" min="1" max={max} required value={limits[key]} onChange={e=>change('plans',{...s.plans,[tier]:{...limits,[key]:+e.target.value}})}/></label>)}<label className="ai-check"><input type="checkbox" checked={limits.advanced} onChange={e=>change('plans',{...s.plans,[tier]:{...limits,advanced:e.target.checked}})}/>Use advanced models for complex tasks</label></fieldset>)}</details>
            <label>
              Additional tutor guidance
              <textarea
                maxLength={1200}
                value={s.instructions}
                onChange={(e) => change('instructions', e.target.value)}
              />
            </label>
            <label className="ai-check">
              <input
                type="checkbox"
                checked={s.assessedWork}
                onChange={(e) => change('assessedWork', e.target.checked)}
              />
              Prefer hints first for graded assignments
            </label>
            <details className="ai-details">
              <summary>Cost estimates</summary>
              <p>
                Enter your provider’s USD price per million tokens. Estimates begin with the next
                recorded request.
              </p>
              {s.pricing.map((row, i) => (
                <fieldset key={i}>
                  <label>
                    Provider
                    <select
                      value={row.provider}
                      onChange={(e) =>
                        change(
                          'pricing',
                          s.pricing.map((r, j) =>
                            j === i ? { ...r, provider: e.target.value } : r,
                          ),
                        )
                      }
                    >
                      {s.order.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  {['model', 'input', 'output'].map((k) => (
                    <label key={k}>
                      {k === 'model' ? 'Model ID' : k + ' USD per million'}
                      <input
                        required
                        type={k === 'model' ? 'text' : 'number'}
                        step="any"
                        min="0"
                        value={row[k]}
                        onChange={(e) =>
                          change(
                            'pricing',
                            s.pricing.map((r, j) =>
                              j === i
                                ? {
                                    ...r,
                                    [k]: k === 'model' ? e.target.value : Number(e.target.value),
                                  }
                                : r,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                  <Button
                    type="button"
                    secondary
                    onClick={() =>
                      change(
                        'pricing',
                        s.pricing.filter((_, j) => i !== j),
                      )
                    }
                  >
                    Remove price
                  </Button>
                </fieldset>
              ))}
              <Button
                type="button"
                secondary
                onClick={() =>
                  change('pricing', [
                    ...s.pricing,
                    { provider: s.order[0], model: '', input: 0, output: 0 },
                  ])
                }
              >
                Add model price
              </Button>
            </details>
            <h3>Provider fallback order</h3>
            {s.order.map((p, i) => (
              <details key={p} className="ai-details">
                <summary>
                  {i + 1}. {p} ·{' '}
                  {report.available.includes(p) ? 'Configured' : 'Requires configuration'}
                </summary>
                {['standard', 'advanced'].map((t) => (
                  <label key={t}>
                    {t} model override
                    <input
                      maxLength={120}
                      value={s.models[p]?.[t] || ''}
                      placeholder="Server default"
                      onChange={(e) =>
                        change('models', {
                          ...s.models,
                          [p]: { ...s.models[p], [t]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
                <Button
                  type="button"
                  secondary
                  disabled={!i}
                  onClick={() => {
                    const a = [...s.order]
                    ;[a[i - 1], a[i]] = [a[i], a[i - 1]]
                    change('order', a)
                  }}
                >
                  Move up
                </Button>
              </details>
            ))}
            <Button busy={busy}>Save AI settings</Button>
            {notice && <p role="status">{notice}</p>}
          </form>
          <h3>Model usage · last 30 days</h3>
          {report.usage.length ? (
            <div className="owner-table">
              <table>
                <thead>
                  <tr>
                    {[
                      'Model',
                      'Status',
                      'Requests',
                      'Mean latency',
                      'Input tokens',
                      'Output tokens',
                      'Estimated USD',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.usage.map((r, i) => (
                    <tr key={i}>
                      <td>
                        {r.provider} · {r.model}
                      </td>
                      <td>{r.status}</td>
                      <td>{r.requests}</td>
                      <td>{r.latency} ms</td>
                      <td>{r.input ?? 'Unavailable'}</td>
                      <td>{r.output ?? 'Unavailable'}</td>
                      <td>
                        {r.priced_requests
                          ? Number(r.priced_cost).toFixed(5) + ' (' + r.priced_requests + ' priced)'
                          : 'Unpriced'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No model requests have been recorded.</p>
          )}
        </>
      )}
    </section>
  )
}
