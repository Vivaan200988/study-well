import {RevisionKit} from './revision-kit'
import {SourceTools} from './source-tools'
import {Analyzer} from './analyzer'
import {Assistant} from './assistant'
import {downloadSheet} from './practice'
import React, { useEffect, useRef, useState } from 'react'
import { BookOpen, Sparkles, Upload } from 'lucide-react'
import { api } from './data'
import { Button, Empty, ErrorMsg, PageHead, Select } from './ui'
const ignore = new Set(
  'what why when where who how explain for and the are is does can that this with from tell about understand give practical theory example show me'.split(
    ' ',
  ),
)
const words = (s) => (s.toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter((x) => !ignore.has(x))
export function retrieve(text, query) {
  const terms = [...new Set(words(query))]
  const sentences = text
    .replace(/-\n/g, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 12)
  const chunks = sentences.slice(0, 1200).map((s, i) => ({ s, i, terms: new Set(words(s)) }))
  const weights = new Map(
    terms.map((w) => [
      w,
      Math.log(2 + chunks.length / (1 + chunks.filter((c) => c.terms.has(w)).length)),
    ]),
  )
  return chunks
    .map((c) => ({
      ...c,
      score: terms.reduce((total, w) => total + (c.terms.has(w) ? weights.get(w) : 0), 0),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map((c) => c.s)
}
export function studyGuide(material) {
  const topics = material.keywords.slice(0, 6)
  return {
    qa: topics
      .map((topic) => ({ topic, answer: retrieve(material.text, topic)[0] }))
      .filter((x) => x.answer),
    chain: topics.slice(0, 5),
  }
}
function Circuit() {
  const [resistance, setR] = useState(1000)
  return (
    <section className="diagram">
      <h3>Try Ohm’s law</h3>
      <svg
        role="img"
        aria-label="A closed circuit containing a five volt battery and an adjustable resistor"
        viewBox="0 0 400 130"
      >
        <g fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M60 60V30H155l8 -9 12 18 12 -18 12 18 12 -18 10 9h110v70H60V74M42 61h36M50 72h20" />
        </g>
        <text x="150" y="74" fill="currentColor">
          R = {resistance} Ω
        </text>
        <text x="8" y="92" fill="currentColor">
          5 V
        </text>
      </svg>
      <label>
        Resistance
        <input
          type="range"
          min="100"
          max="2000"
          step="100"
          value={resistance}
          onChange={(e) => setR(Number(e.target.value))}
        />
      </label>
      <b>I = V ÷ R = {(5000 / resistance).toFixed(1)} mA</b>
      <p>Double the resistance at fixed voltage and the current halves.</p>
    </section>
  )
}
function PageImage({ material }) {
  const [page, setPage] = useState(1),
    [error, setError] = useState(''),
    [blob, setBlob] = useState(null),
    [loading, setLoading] = useState(true)
  const target = useRef()
  useEffect(() => {
    let active = true
    setBlob(null)
    setPage(1)
    setError('')
    setLoading(true)
    fetch('/api/materials/' + material.id + '/file')
      .then((r) => {
        if (!r.ok) throw Error('Source page unavailable.')
        return r.blob()
      })
      .then((b) => active && setBlob(b))
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [material.id])
  useEffect(() => {
    let active = true
    if (!blob) return
    setLoading(true)
    const path = '/ocr/recognize.mjs',
      canvas = document.createElement('canvas')
    import(path)
      .then((m) => m.previewPage(blob, page, canvas))
      .then(() => {
        if (active) {
          target.current.replaceChildren(canvas)
          setLoading(false)
        }
      })
      .catch(() => active && setError('Unable to render the page. You can download the original.'))
    return () => {
      active = false
    }
  }, [page, blob])
  return (
    <section className="panel learn-card">
      <h2>Source image</h2>
      {material.unreadablePages?.length>0&&<p>Text could not be read on pages {material.unreadablePages.join(', ')}. Check those pages in the viewer.</p>}
      <p>Read diagrams and formulas in the original context.</p>
      <div className="study-row">
        <Button secondary disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <span>
          Page {page} of {material.pages}
        </span>
        <Button secondary disabled={page >= material.pages} onClick={() => setPage(page + 1)}>
          Next
        </Button>
      </div>
      <ErrorMsg error={error} />
      {loading && !error && <small>Rendering page…</small>}
      <div className="source-image" ref={target} />
      <a className="text-link" href={'/api/materials/' + material.id + '/file'} download>
        Download original PDF
      </a>
    </section>
  )
}
export function Tutor({ state, open, community, refresh }) {
  const [mid, setMid] = useState(state.material[0]?.id || ''),
    [m, setM] = useState(null),
    [error, setError] = useState(''),
    [query, setQ] = useState(''),
    [answer, setAnswer] = useState(null)
  useEffect(() => {
    let active = true
    setM(null)
    setAnswer(null)
    setError('')
    if (mid)
      api('/materials/' + mid)
        .then((x) => active && setM(x))
        .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [mid])
  const electronics = m && /ohm|resistor|resistance|current.{0,20}voltage/i.test(m.text)
  const guide = m && studyGuide(m)
  return (
    <>
      <PageHead
        title="Studywell AI"
        description="Study the theory, inspect the original page, and practice with your own material."
      />
      <Assistant state={state} open={open} catalog={community?.published||[]}/>
      <details className="panel learn-card"><summary>Compare previous-year papers</summary><Analyzer student/></details>
      <ErrorMsg error={error} />
      {!state.material.length ? (
        <section className="panel learn-card">
          <Empty icon={BookOpen} title="Add your first source">
            Upload a syllabus, notes or a question paper to start.
          </Empty>
          <Button icon={Upload} onClick={() => open('upload')}>
            Upload files
          </Button>
        </section>
      ) : (
        <>
          <div className="panel learn-card">
            <label className="learn-label">
              Study source
              <Select value={mid} onChange={(e) => setMid(e.target.value)}>
                {state.material.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {m && (
            <div className="study-grid space-top">
              <section className="panel learn-card">
                <h2>Theory</h2>
                <p>{m.summary}</p>
                <div className="chips">
                  {m.keywords.map((k) => (
                    <button
                      key={k}
                      onClick={() => {
                        setQ(k)
                        setAnswer(retrieve(m.text, k))
                      }}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <form
                  className="learn-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    setAnswer(retrieve(m.text, query))
                  }}
                >
                  <label>
                    Ask about this source
                    <input
                      required
                      value={query}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="What does the source say about…?"
                    />
                  </label>
                  <Button icon={Sparkles}>Find an explanation</Button>
                </form>
                {answer &&
                  (answer.length ? (
                    <div className="evidence">
                      <h3>From {m.title}</h3>
                      {answer.map((s, i) => (
                        <p key={i}>{s}</p>
                      ))}
                    </div>
                  ) : (
                    <p>No matching passage was found. Try a term from the page.</p>
                  ))}
                <h3 className="space-top">Practical study</h3>
                {electronics ? (
                  <Circuit />
                ) : (
                  <p>
                    Pick {m.keywords[0] || 'one concept'} from the page. Draw a worked example,
                    label its parts, then explain how changing one part changes the outcome. Check
                    each step against the source.
                  </p>
                )}
                <h3 className="space-top">Generated questions and answers</h3>
                <Button secondary onClick={()=>downloadSheet([m.title,'Revision notes',m.summary,'Original exam practice',...guide.qa.flatMap(({topic,answer},i)=>[(i+1)+'. Explain '+topic+' using the source.',answer])].join('\n\n'),m.title+' study guide').catch(e=>setError(e.message))}>Download notes and answers PDF</Button>
                <p className="muted">
                  Original practice created from this source—not a past exam paper.
                </p>
                {guide.qa.slice(0, 4).map((item, i) => (
                  <details className="qa" key={item.topic}>
                    <summary>
                      {i + 1}. What does the source explain about {item.topic}?
                    </summary>
                    <p>{item.answer}</p>
                    <small>Source: {m.title}</small>
                  </details>
                ))}
                <h3 className="space-top">Memory shortcut</h3>
                {guide.chain.length ? (
                  <>
                    <div className="recall-chain">
                      {guide.chain.map((x, i) => (
                        <React.Fragment key={x}>
                          <b>{x}</b>
                          {i < guide.chain.length - 1 && <span>→</span>}
                        </React.Fragment>
                      ))}
                    </div>
                    <p>
                      Cover the terms, rebuild the chain from memory, then explain one link using
                      the source.
                    </p>
                  </>
                ) : (
                  <p>Add a text-rich source to build a recall chain.</p>
                )}
                <Button
                  secondary
                  disabled={m.imageOnly}
                  icon={Sparkles}
                  onClick={() => open('quiz', { materialId: mid })}
                >
                  Generate practice questions
                </Button>
              </section>
              <div><PageImage key={mid} material={m} /><SourceTools material={m}/><RevisionKit key={m.id} material={m} refresh={refresh}/></div>
            </div>
          )}
        </>
      )}
    </>
  )
}
