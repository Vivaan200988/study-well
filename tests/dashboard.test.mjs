import test from 'node:test'
import assert from 'node:assert/strict'
import { avg, before, dateKey, daysUntil, trends } from '../src/data.js'
test('empty dashboard has meaningful zero values', () => {
  assert.deepEqual(trends({ material: [], result: [] }), {
    streak: 0,
    best: 0,
    score: 0,
    gain: null,
    quizzes: 0,
    materials: 0,
  })
})
test('multiple attempts on one date count as one study day', () => {
  const result = [0, 0, 1, 2, 5].map((n, i) => ({ created: before(n), score: 60 + i * 10 }))
  const stats = trends({ material: [{ created: before(1) }, { created: before(8) }], result })
  assert.equal(stats.streak, 3)
  assert.equal(stats.best, 3)
  assert.equal(stats.materials, 1)
  assert.equal(stats.score, 80)
})
test('a streak continues through yesterday and expires after an inactive day', () => {
  const state = { material: [], result: [{ created: before(1), score: 75 }] }
  assert.equal(trends(state).streak, 1)
  state.result[0].created = before(2)
  assert.equal(trends(state).streak, 0)
})
test('dates and exam countdowns use calendar days', () => {
  assert.equal(daysUntil(dateKey()), 0)
  assert.equal(daysUntil(before(1)), -1)
  assert.equal(avg([]), 0)
})
