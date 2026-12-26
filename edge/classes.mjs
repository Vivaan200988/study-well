import register from '../shared/register.json' with { type: 'json' }
const clean = (data, key, max, fail) => {
  const value = data[key]
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    fail(422, 'Check ' + key + '.')
  return value.trim()
}
const rows = async (stmt) => (await stmt.all()).results

export async function classes({ owner, sql, method, action, data, fail, required }) {
  const profile = await sql('SELECT role FROM learners WHERE owner=?', owner).first()
  if (!profile) fail(409, 'Complete your profile first.')
  if (method === 'GET') {
    const teaching = await rows(
      sql(
        'SELECT id,name,subject,join_code,created FROM classrooms WHERE teacher=? ORDER BY created DESC',
        owner,
      ),
    )
    const joined = await rows(
      sql(
        'SELECT c.id,c.name,c.subject,coalesce(l.handle,c.name) AS teacher,cm.joined FROM class_members cm JOIN classrooms c ON c.id=cm.class_id LEFT JOIN learners l ON l.owner=c.teacher WHERE cm.student=? ORDER BY cm.joined DESC',
        owner,
      ),
    )
    const allowed = [...teaching.map((x) => x.id), ...joined.map((x) => x.id)]
    if (!allowed.length) return { teaching, joined, members: [], attendance: [], resources: [] }
    const placeholders = allowed.map(() => '?').join(',')
    const members = await rows(
      sql(
        `SELECT cm.class_id,l.handle,l.code,cm.joined FROM class_members cm JOIN learners l ON l.owner=cm.student WHERE cm.class_id IN (${placeholders}) AND (cm.student=? OR EXISTS(SELECT 1 FROM classrooms c WHERE c.id=cm.class_id AND c.teacher=?)) ORDER BY l.handle`,
        ...allowed,
        owner,
        owner,
      ),
    )
    const attendance = await rows(
      sql(
        `SELECT a.class_id,l.handle,l.code,a.day,a.status,a.marked FROM attendance a JOIN learners l ON l.owner=a.student WHERE a.class_id IN (${placeholders}) AND (a.student=? OR EXISTS(SELECT 1 FROM classrooms c WHERE c.id=a.class_id AND c.teacher=?)) ORDER BY a.day DESC LIMIT 500`,
        ...allowed,
        owner,
        owner,
      ),
    )
    const resources = await rows(
      sql(
        `SELECT cm.id,cm.class_id,cm.material,json_extract(e.value,'$.title') AS title,json_extract(e.value,'$.purpose') AS purpose FROM class_materials cm JOIN entries e ON e.owner=cm.teacher AND e.kind='material' AND e.id=cm.material WHERE cm.class_id IN (${placeholders}) ORDER BY cm.added DESC`,
        ...allowed,
      ),
    )
    return {
      teaching,
      joined,
      members,
      attendance,
      resources,
      grades: await rows(sql(register.grades, owner, owner)),
      notes: await rows(sql(register.notes, owner, owner)),
    }
  }
  if (method !== 'POST') fail(405, 'Method not allowed.')
  const uid = () => crypto.randomUUID()
  if (action === 'create') {
    if (profile.role !== 'teacher') fail(403, 'Switch your profile to Teacher to create a class.')
    const code = uid().replaceAll('-', '').slice(0, 8).toUpperCase()
    await sql(
      'INSERT INTO classrooms VALUES(?,?,?,?,?,unixepoch())',
      uid(),
      owner,
      clean(data, 'name', 80, fail),
      clean(data, 'subject', 80, fail),
      code,
    ).run()
    return { ok: true }
  }
  if (action === 'join') {
    if (profile.role !== 'student') fail(403, 'Only student profiles can join a class.')
    const result = await sql(
      'INSERT OR IGNORE INTO class_members(class_id,student,joined) SELECT id,?,unixepoch() FROM classrooms WHERE join_code=? AND length(join_code)=8',
      owner,
      clean(data, 'code', 16, fail).toUpperCase(),
    ).run()
    if (!result.meta.changes) fail(409, 'Check the class code or your current membership.')
    return { ok: true }
  }
  const classId = clean(data, 'classId', 64, fail)
  const owned = await sql(
    'SELECT 1 FROM classrooms WHERE id=? AND teacher=?',
    classId,
    owner,
  ).first()
  if (['bulk', 'reason', 'grade'].includes(action)) {
    if (action !== 'reason' && !owned) fail(403, 'Only the class teacher can edit the register.')
    let statement
    if (action === 'grade') {
      const { score, total, semester, kt } = data
      if (
        !Number.isInteger(semester) ||
        semester < 1 ||
        semester > 20 ||
        !Number.isFinite(score) ||
        !Number.isFinite(total) ||
        total <= 0 ||
        score < 0 ||
        score > total ||
        !['None', 'Live', 'Dead'].includes(kt)
      )
        fail(422, 'Check semester, marks and KT status.')
      statement = sql(
        register.grade,
        semester,
        score,
        total,
        kt,
        owner,
        classId,
        clean(data, 'studentCode', 16, fail),
      )
    } else {
      const day = clean(data, 'day', 10, fail)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail(422, 'Choose a date.')
      statement =
        action === 'bulk'
          ? sql(register.bulk, day, owner, classId)
          : sql(register.reason, clean(data, 'note', 300, fail), classId, owner, day)
    }
    const result = await statement.run()
    if (action !== 'bulk' && !result.meta.changes) fail(404, 'Class record unavailable.')
    return { ok: true }
  }
  if (action === 'attendance') {
    if (!owned) fail(403, 'Only this class teacher can mark attendance.')
    const status = clean(data, 'status', 12, fail),
      day = clean(data, 'day', 10, fail),
      code = clean(data, 'studentCode', 16, fail)
    if (
      !['present', 'absent', 'bunked', 'late', 'excused'].includes(status) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day)
    )
      fail(422, 'Check the attendance entry.')
    const result = await sql(
      'INSERT INTO attendance(class_id,student,day,status,teacher,marked) SELECT ?,l.owner,?,?,?,unixepoch() FROM learners l JOIN class_members m ON m.student=l.owner AND m.class_id=? WHERE l.code=? ON CONFLICT(class_id,student,day) DO UPDATE SET status=excluded.status,marked=excluded.marked',
      classId,
      day,
      status,
      owner,
      classId,
      code,
    ).run()
    if (!result.meta.changes) fail(404, 'Student is not in this class.')
    return { ok: true }
  }
  if (action === 'publish') {
    if (!owned) fail(403, 'Only this class teacher can publish resources.')
    const material = await required('material', clean(data, 'material', 64, fail))
    await sql(
      'INSERT OR IGNORE INTO class_materials VALUES(?,?,?,?,unixepoch())',
      uid(),
      classId,
      material.id,
      owner,
    ).run()
    return { ok: true }
  }
  if (action === 'leave') {
    await sql('DELETE FROM attendance WHERE class_id=? AND student=?', classId, owner).run()
    const result = await sql(
      'DELETE FROM class_members WHERE class_id=? AND student=?',
      classId,
      owner,
    ).run()
    if (!result.meta.changes) fail(404, 'Class membership not found.')
    return { ok: true }
  }
  if (action === 'delete') {
    if (!owned) fail(403, 'Only this class teacher can delete the class.')
    await sql('DELETE FROM attendance WHERE class_id=?', classId).run()
    await sql('DELETE FROM class_materials WHERE class_id=?', classId).run()
    await sql('DELETE FROM class_members WHERE class_id=?', classId).run()
    await sql('DELETE FROM classrooms WHERE id=? AND teacher=?', classId, owner).run()
    return { ok: true }
  }
  fail(404, 'Unknown class action.')
}
