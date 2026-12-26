import { StudyDiagram } from './study-diagram'
import React, { useState } from 'react'
import { Button, ErrorMsg } from './ui'
import { api } from './data'
import { downloadSheet } from './practice'
import { revisionCards } from './source-tools'
function MapView({ material, cards }) {
  const [chosen, set] = useState(0),
    card = cards[chosen]
  return (
    <div className="concept-map">
      <p>
        <strong>{material.title}</strong>
      </p>
      {cards.length > 0 && (
        <StudyDiagram
          data={{
            title: 'Topics in ' + material.title,
            nodes: [
              { id: 'source', label: material.title.slice(0, 64) },
              ...cards.map((c, i) => ({ id: 'topic' + i, label: c.back })),
            ],
            edges: cards.map((c, i) => ['source', 'topic' + i]),
          }}
        />
      )}
      <div className="chips">
        {cards.map((c, i) => (
          <button aria-pressed={chosen === i} onClick={() => set(i)} key={c.back}>
            {c.back}
          </button>
        ))}
      </div>
      {card && <blockquote>{card.explanation}</blockquote>}
    </div>
  )
}
export function RevisionKit({ material, refresh }) {
  const [kind, select] = useState('Revision notes'),
    [draft, edit] = useState(null),
    [issue, err] = useState(''),
    [busy, b] = useState(false),
    [saved, setSaved] = useState(null)
  const cards = revisionCards(material)
  const content = {
    'Revision notes': [
      material.title,
      material.summary,
      ...cards.map((c) => c.back + '\n' + c.explanation),
    ],
    'Practice paper': [
      material.title,
      ...cards.map((c, i) => i + 1 + '. ' + c.front),
      'Answer key',
      ...cards.map((c, i) => i + 1 + '. ' + c.back + ' · ' + c.explanation),
    ],
    'Revision checklist': cards.map(
      (c) => '☐ Explain ' + c.back + ' in your own words and compare with the reading.',
    ),
    'Formula sheet': material.text
      .split(/[\n\f]|(?<=[.!?])\s+/)
      .filter((s) => /[=≈∑∫√∝]/u.test(s))
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 35),
  }
  const text = draft ?? content[kind]?.join('\n\n') ?? ''
  const fingerprint = kind + '\n' + text
  async function exportSheet(save) {
    err('')
    b(true)
    try {
      const title = (material.title + ' · ' + kind).slice(0, 120)
      if (save) {
        const path = '/ocr/documents.mjs'
        const body = await (await import(path)).readingCopy([text], true)
        await api(
          '/materials?' +
            new URLSearchParams({ title, subject: material.subject, purpose: 'Notes' }),
          'POST',
          body,
        )
        setSaved(fingerprint)
        await refresh()
      } else await downloadSheet(text, title)
    } catch (error) {
      err(error.message || 'The study sheet could not be exported.')
    } finally {
      b(false)
    }
  }
  const download = () => {
    const u = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = u
    a.download = kind + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(u), 1000)
  }
  return (
    <section className="panel learn-card space-top">
      <h2>Revision kit</h2>
      <p>Make an editable study sheet from {material.title}.</p>
      <label>
        Format
        <select
          value={kind}
          onChange={(e) => {
            select(e.target.value)
            edit(null)
          }}
        >
          {[...Object.keys(content), 'Concept map'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {kind === 'Concept map' ? (
        <MapView material={material} cards={cards} />
      ) : content[kind]?.length ? (
        <>
          <label className="learn-form">
            Study sheet
            <textarea rows="8" value={text} onChange={(e) => edit(e.target.value)} />
          </label>
          <Button secondary disabled={!text.trim()} onClick={download}>
            Download text
          </Button>
          <Button secondary disabled={busy || !text.trim()} onClick={() => exportSheet(false)}>
            Download PDF
          </Button>
          <Button
            disabled={busy || !text.trim() || saved === fingerprint}
            onClick={() => exportSheet(true)}
          >
            {saved === fingerprint ? 'Saved to study materials' : 'Save to study materials'}
          </Button>
        </>
      ) : (
        <p>No formulas were recognized in this reading copy. Check the original page.</p>
      )}
      {cards.length > 0 && (
        <Button
          secondary
          busy={busy}
          onClick={async () => {
            err('')
            b(true)
            try {
              const path = '/assets/presentation.mjs'
              await (await import(path)).presentation(material.title, cards)
            } catch {
              err('The revision slides could not be exported.')
            } finally {
              b(false)
            }
          }}
        >
          Download recall slides
        </Button>
      )}
      <ErrorMsg error={issue} />
    </section>
  )
}
