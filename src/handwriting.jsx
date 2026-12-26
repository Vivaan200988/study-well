import React, { useState } from 'react'
import { api } from './data'
import { Button, ErrorMsg, Select } from './ui'
import { FormattedAnswer } from './answer-format'
export function Handwriting({ providers }) {
  const [image, preview] = useState(''),
    [rubric, setRubric] = useState(''),
    [task, select] = useState('Transcribe equations'),
    [marks, maximum] = useState(5),
    [language, lang] = useState('English'),
    [busy, b] = useState(false),
    [answer, setAnswer] = useState(null),
    [error, err] = useState(''),
    [shared, consent] = useState(false)
  async function choose(file) {
    preview('')
    setAnswer(null)
    err('')
    consent(false)
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 8 * 1024 ** 2) {
      err('Choose a JPEG or PNG up to 8 MB.')
      return
    }
    b(true)
    let bitmap
    try {
      bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas'),
        ratio = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      let encoded = canvas.toDataURL('image/jpeg', 0.78)
      if (encoded.length > 1000000) encoded = canvas.toDataURL('image/jpeg', 0.52)
      if (encoded.length > 1000000) throw Error('Crop the photo to one answer and try again.')
      preview(encoded)
    } catch (e) {
      err(e.message || 'Unable to read this photo.')
    } finally {
      bitmap?.close()
      b(false)
    }
  }
  async function read(e) {
    e.preventDefault()
    b(true)
    err('')
    setAnswer(null)
    try {
      const question =
        task === 'Transcribe equations'
          ? 'Transcribe the visible handwriting and equations using LaTeX. Label each uncertain symbol and identify missing or unreadable steps.'
          : 'Evaluate this handwritten practice answer against this supplied rubric only: ' +
            rubric +
            '. Show matched rubric criteria, corrections and an estimated score out of ' +
            marks +
            '. If there is insufficient evidence to assign marks, say so.'
      const r = await api('/ai/vision', 'POST', {
        mode: 'Tutor',
        engine: 'model',
        question,
        sources: [],
        providers,
        share: shared,
        image: image.slice(image.indexOf(',') + 1),
        language,
        save: false,
      })
      setAnswer(r.turn)
    } catch (e) {
      err(e.message)
    } finally {
      b(false)
    }
  }
  return (
    <details className="panel learn-card space-top">
      <summary>Handwriting and equation review</summary>
      {!providers.length ? (
        <p>A vision-capable model must be configured before photo review is available.</p>
      ) : (
        <form className="learn-form" onSubmit={read}>
          <label>
            Photo of your work
            <input
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>
          {image && (
            <img
              src={image}
              alt="Selected handwritten study page"
              style={{ maxWidth: '100%', maxHeight: 280, objectFit: 'contain' }}
            />
          )}
          <label>
            Review type
            <Select value={task} onChange={(e) => select(e.target.value)}>
              <option>Transcribe equations</option>
              <option>Evaluate practice answer</option>
            </Select>
          </label>
          {task === 'Evaluate practice answer' && (
            <>
              <label>
                Question and marking rubric
                <textarea
                  required
                  maxLength={1100}
                  value={rubric}
                  onChange={(e) => setRubric(e.target.value)}
                />
              </label>
              <label>
                Maximum marks
                <input
                  type="number"
                  required
                  min="1"
                  max="100"
                  value={marks}
                  onChange={(e) => maximum(+e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            Answer language
            <input
              required
              maxLength={45}
              value={language}
              onChange={(e) => lang(e.target.value)}
            />
          </label>
          <label className="ai-check">
            <input type="checkbox" checked={shared} onChange={(e) => consent(e.target.checked)} />
            Share this page and the entered question with {providers.join(', ')} for this review.
          </label>
          <Button busy={busy} disabled={!image || !shared}>
            Review page
          </Button>
        </form>
      )}
      <ErrorMsg error={error} />
      {answer && (
        <>
          <small>
            {answer.provider} · {answer.model} · practice feedback
          </small>
          <FormattedAnswer>{answer.answer}</FormattedAnswer>
        </>
      )}
    </details>
  )
}
