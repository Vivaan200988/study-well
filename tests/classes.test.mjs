import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './edge-fixture.mjs'
import { readFileSync } from 'node:fs'
const post = (data) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
})
const profile = (handle, role) => ({
  handle,
  role,
  graduation: 2028,
  level: 'Undergraduate',
  course: 'Physics',
  institution: 'Example University',
})

test('hosted migrations are ordered and not future dated', () => {
  const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'))
  assert.deepEqual(
    journal.entries.map((entry) => entry.idx),
    journal.entries.map((_, index) => index),
  )
  assert.ok(journal.entries.every((entry) => entry.when <= Date.now()))
})

test('teacher classes require explicit student join and scope attendance', async (t) => {
  const world = fixture()
  t.after(() => world.db.close())
  const teacher = world.client('teacher'),
    student = world.client('student'),
    outsider = world.client('outsider')
  for (const client of [teacher, student, outsider]) await client('/api/start', post({}))
  await teacher('/api/community/profile', post(profile('teacher_one', 'teacher')))
  await student('/api/community/profile', post(profile('student_one', 'student')))
  await outsider('/api/community/profile', post(profile('student_two', 'student')))
  assert.equal(
    (await student('/api/classes/create', post({ name: 'A', subject: 'Physics' }))).status,
    403,
  )
  await teacher('/api/classes/create', post({ name: 'Physics 12', subject: 'Physics' }))
  const room = (await (await teacher('/api/classes')).json()).teaching[0]
  await student('/api/classes/join', post({ code: room.join_code }))
  const joined = await (await student('/api/classes')).json()
  assert.equal(joined.joined[0].name, 'Physics 12')
  assert.equal(joined.members.length, 1)
  assert.equal(
    (
      await outsider(
        '/api/classes/attendance',
        post({
          classId: room.id,
          studentCode: joined.members[0]?.code || 'x',
          day: '2026-11-26',
          status: 'present',
        }),
      )
    ).status,
    403,
  )
  const code = (await (await teacher('/api/classes')).json()).members[0].code
  assert.equal(
    (
      await teacher(
        '/api/classes/attendance',
        post({ classId: room.id, studentCode: code, day: '2026-11-26', status: 'present' }),
      )
    ).status,
    200,
  )
  const entry = { classId: room.id, day: '2026-11-26', studentCode: code }
  assert.equal(
    (await teacher('/api/classes/attendance', post({ ...entry, status: 'bunked' }))).status,
    200,
  )
  assert.equal((await teacher('/api/classes/bulk', post(entry))).status, 200)
  assert.equal(
    (await student('/api/classes/reason', post({ ...entry, note: 'Missed bus' }))).status,
    200,
  )
  const grade = { ...entry, semester: 3, score: 38, total: 100, kt: 'Live' }
  assert.equal((await outsider('/api/classes/grade', post(grade))).status, 403)
  assert.equal((await teacher('/api/classes/grade', post(grade))).status, 200)
  const own = await (await student('/api/classes')).json()
  assert.equal(own.attendance[0].status, 'bunked')
  assert.equal(own.grades[0].kt, 'Live')
  assert.equal(own.notes[0].note, 'Missed bus')
})

test('activity follows classroom access and records corrections, uploads and read state', async (t) => {
  const world = fixture()
  t.after(() => world.db.close())
  const [teacher, student, other] = ['t', 's', 'o'].map((n) => world.client(n))
  for (const [client, name, role] of [
    [teacher, 'faculty', 'teacher'],
    [student, 'learner', 'student'],
    [other, 'outsider', 'student'],
  ]) {
    await client('/api/start', post({}))
    await client('/api/community/profile', post(profile(name, role)))
  }
  await teacher('/api/classes/create', post({ name: 'Mechanics A', subject: 'Mechanics' }))
  const room = (await (await teacher('/api/classes')).json()).teaching[0]
  await student('/api/classes/join', post({ code: room.join_code }))
  const code = (await (await student('/api/community')).json()).profile.code
  for (const status of ['present', 'absent'])
    await teacher(
      '/api/classes/attendance',
      post({ classId: room.id, studentCode: code, status, day: '2026-11-26' }),
    )
  const file = await (
    await teacher('/api/materials?title=Forces&subject=Mechanics', {
      method: 'POST',
      body: readFileSync('shared/pdfs/sample-0.pdf'),
    })
  ).json()
  const share = await teacher('/api/classes/publish', post({ classId: room.id, material: file.id }))
  assert.equal(share.status, 200)
  const feed = async (client) => await (await client('/api/community/activity')).json()
  const notices = await feed(student)
  assert.equal(notices.unread, 3)
  assert.ok(notices.items.some((e) => e.detail === 'Forces'))
  assert.ok(notices.items.some((e) => e.detail.includes('absent')))
  assert.equal((await feed(other)).unread, 0)
  await student('/api/community/seen', post({ through: notices.items[0].id, single: true }))
  assert.equal((await feed(student)).unread, 2)
  await student('/api/community/seen', post({ through: notices.items[0].id }))
  assert.equal((await feed(student)).unread, 0)
})
