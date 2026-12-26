import test from 'node:test'
import assert from 'node:assert/strict'
import { localTutor } from '../src/local-tutor.js'

test('local tutor creates an exam-friendly answer from selected material without a provider', () => {
  const result = localTutor('What is the cell membrane?', [
    { id: 'm1', title: 'Biology notes', text: 'The cell membrane controls movement of substances into and out of the cell. It is selectively permeable.' },
  ])
  assert.match(result.answer, /Exam-ready explanation/)
  assert.match(result.answer, /cell membrane/i)
  assert.equal(result.sources[0].id, 'm1')
})

test('local tutor asks for readable source text when a scan has no text', () => {
  assert.match(localTutor('Explain this', [{ id: 'm1', title: 'Scan', text: '' }]).answer, /OCR/i)
})
