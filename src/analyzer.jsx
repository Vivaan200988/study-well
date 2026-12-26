import {candidates,reviewedGroups,marksReport} from './paper-matches'
import React, { useState } from 'react'
import { api } from './data'
import { uploadMaterial, fileTitle } from './uploads'
import { Button, ErrorMsg } from './ui'
import { extractQuestions, paperReport } from './papers'
import spec from '../shared/content-spec.json'
export function Analyzer({ student = false }) {
  const [papers, set] = useState([]),
    [busy, b] = useState(''),
    [error, err] = useState(''),
    [notice, n] = useState('')
  const [pairs,setPairs]=useState([])
  const ready =
    papers.length >= 2 &&
    papers.every((p) => /^\d{4}$/.test(p.year) && p.questions.some((q) => q.trim()))
  function change(id, data) {
    set((rows) => rows.map((p) => (p.id === id ? { ...p, ...data } : p)))
    n('')
    setPairs([])
  }
  const original=ready?paperReport(papers):[]
  const rows=reviewedGroups(original,pairs),suggestions=candidates(original)
  return (
    <section className="learn-form">
      <h2>Previous paper analysis</h2>
      <p>
        Select two or more exam papers. Review the extracted questions and enter the exam year for
        each paper.
      </p>
      <label>
        Upload papers
        <input
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg"
          disabled={!!busy}
          onChange={async (e) => {
            const files = Array.from(e.target.files)
            e.target.value = ''
            err('')
            n('')
            try {
              for (const file of files) {
                b('Reading ' + file.name)
                const m = await uploadMaterial(
                  file,
                  {
                    title: fileTitle(file),
                    subject: 'Exam preparation',
                    purpose: 'Question paper',
                  },
                  b,
                )
                const record = await api('/materials/' + m.id)
                set((ps) => [
                  ...ps,
                  {
                    id: m.id,
                    title: fileTitle(file),
                    year: file.name.match(/\b(?:19|20)\d{2}\b/)?.[0] || '',
                    questions: extractQuestions(record.text),
                  },
                ])
              }
            } catch (e) {
              err(e.message)
            } finally {
              b('')
            }
          }}
        />
      </label>
      {papers.map((p) => (
        <fieldset key={p.id}>
          <legend>{p.title}</legend>
          <label>
            Exam year
            <input
              maxLength={4}
              value={p.year}
              onChange={(e) => change(p.id, { year: e.target.value })}
            />
          </label>
          <label>
            Reviewed questions, one per line
            <textarea
              rows={5}
              value={p.questions.join('\n')}
              onChange={(e) => change(p.id, { questions: e.target.value.split('\n') })}
            />
          </label>
          <Button secondary onClick={() => set((ps) => ps.filter((x) => x.id !== p.id))}>
            Remove from analysis
          </Button>
        </fieldset>
      ))}
      {ready && (
        <>
          <details><summary>Review possible paraphrases · {suggestions.length}</summary><p>Select a pair only if both questions assess the same concept. Each source paper counts once.</p>{suggestions.map(({a,b})=><label key={JSON.stringify([a,b])} className="ai-check"><input type="checkbox" checked={pairs.some(([x,y])=>x===a&&y===b)} onChange={e=>setPairs(old=>e.target.checked?[...old,[a,b]]:old.filter(([x,y])=>x!==a||y!==b))}/>{a} ↔ {b}</label>)}</details>
          <details><summary>Marks by source paper</summary>{papers.map(p=>{const m=marksReport(p);return <p key={p.id}>{p.title} ({p.year}) · {m.counts.map(([marks,n])=>n+' × '+marks+' marks').join(', ')} · {m.unknown} without explicit marks</p>})}</details>
          <h3>Questions by number of source papers</h3>
          <p>
            Counts include exact matches and paraphrases you approved. Priority uses the number of distinct selected papers:
            one is Low Priority, two IMP, three VIMP, and four or more VVIMP.
          </p>
          {rows.map((r, i) => (
            <details key={i}>
              <summary>
                {['Low Priority', 'IMP', 'VIMP', 'VVIMP'][Math.min(r.papers.length, 4) - 1]} ·{' '}
                {r.papers.length} papers · {r.question}
              </summary>
              {r.variants.map(q=><p key={q}>{q}</p>)}
              {r.papers.map((p) => (
                <p key={p.id}>
                  {p.title} ({p.year})
                </p>
              ))}
            </details>
          ))}
          {!student && (
            <Button
              disabled={!!busy}
              onClick={async () => {
                b('Saving draft')
                err('')
                try {
                  const body = rows
                    .map(
                      (r) =>
                        [r.question,...r.variants].join(' / ') +
                        '\nSources: ' +
                        r.papers.map((p) => p.title + ' (' + p.year + ')').join(', '),
                    )
                    .join('\n\n')
                  if (body.length > spec.limits.body)
                    throw Error('Select fewer questions for one report.')
                  await api('/community/save-content', 'POST', {
                    ...Object.fromEntries(Object.keys(spec.limits).map((k) => [k, ''])),
                    kind: 'Previous year question',
                    title: 'Frequency report · ' + papers[0].title.slice(0, 110),
                    body,
                    status: 'Draft',
                    position: 0,
                  })
                  n('Saved under Previous year question for publication review.')
                } catch (e) {
                  err(e.message)
                } finally {
                  b('')
                }
              }}
            >
              Save reviewed report as draft
            </Button>
          )}
        </>
      )}
      <p role="status">{busy || notice}</p>
      <ErrorMsg error={error} />
    </section>
  )
}
