import assert from 'node:assert/strict'
import test from 'node:test'
import { nextStudyTask } from '../src/next-task.js'
import { studySchedule } from '../src/plan.js'

test('Home uses today’s open study slot and skips a slot that straddles another exam', () => {
  const now = new Date(2026, 11, 1, 12)
  const material = { id: 'm', title: 'Physics notes', subject: 'Physics' }
  const first = {
    id: 'e1',
    subject: 'Physics',
    title: 'Physics final',
    date: '2026-12-01',
    time: '14:00',
  }
  const later = { ...first, id: 'e2', date: '2026-12-05' }
  const slots = [
    { id: 'valid', weekday: 2, clock: '12:45', minutes: 20 },
    { id: 'clash', weekday: 2, clock: '13:50', minutes: 30 },
  ]
  const state = { material: [material], result: [], exam: [first, later] }
  const schedule = studySchedule(state, slots, now)
  assert.deepEqual(
    schedule.plan.map((p) => p.slot.id),
    ['valid'],
  )
  assert.equal(schedule.conflicts[0].exam.id, first.id)
  const step = nextStudyTask(state, [], now, slots)
  assert.equal(step.material.id, 'm')
  assert.match(step.reason, /12:45.*20 minutes/)
})

test('next study task uses the upcoming exam, pending checklist and associated source', () => {
  const now = new Date(2026, 11, 1, 12)
  const past = { title: 'Earlier', date: '2026-12-01', time: '09:00', subject: 'Art' }
  const exam = {
    title: 'Final',
    date: '2026-12-01',
    time: '16:00',
    subject: 'Physics',
    materialId: 'notes',
  }
  const state = {
    exam: [past, exam],
    result: [],
    material: [{ id: 'notes', title: 'My equations', subject: 'Other' }],
  }
  const task = { kind: 'Revision task', subject: ' physics ', title: 'Check units' }
  assert.equal(nextStudyTask(state, [task], now).title, 'Check units')
  assert.equal(nextStudyTask(state, [{ ...task, completed: true }], now).materialId, 'notes')
  assert.equal(nextStudyTask({ ...state, material: [] }, [], now).page, 'planner')
})

test('personal practice ignores sample history and selects the lowest evidenced accuracy with material', () => {
  const state = {
    exam: [],
    material: [
      { id: 'a', subject: 'Maths' },
      { id: 'b', subject: 'Biology' },
    ],
    result: [
      { subject: 'Maths', total: 3, correctCount: 3 },
      { subject: 'Biology', total: 8, correctCount: 3 },
      { subject: 'Maths', total: 100, correctCount: 0, sample: true },
    ],
  }
  const step = nextStudyTask(state)
  assert.equal(step.materialId, 'b')
  assert.match(step.reason, /3 of 8/)
  assert.equal(nextStudyTask({ exam: [], material: [], result: [] }).dialog, 'upload')
})
