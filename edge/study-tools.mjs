const fail = (status, message) => {
  throw Object.assign(Error(message), { aiStatus: status })
}
const text = (s, n) => {
  if (typeof s !== 'string' || !s.trim() || s.length > n)
    fail(422, 'Check your entry and try again.')
  return s.trim()
}
const all = async (q) => (await q.all()).results
const defaults = {
  monthly: 99,
  yearly: 999,
  maintenance: 0,
  message: 'Studywell is undergoing maintenance. Please check back shortly.',
  version: 0,
}
export function meetingLink(input) {
  const raw = text(input, 1800)
  let url
  try {
    url = new URL(raw)
  } catch {
    fail(422, 'Enter a Google Meet or Microsoft Teams meeting link.')
  }
  const supported =
    (url.hostname === 'meet.google.com' &&
      /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(url.pathname)) ||
    (['teams.microsoft.com', 'teams.live.com'].includes(url.hostname) &&
      /^\/(?:l\/meetup-join\/[^/]+\/\d+|meet\/[\w-]+)\/?$/.test(url.pathname))
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !supported)
    fail(422, 'Use an HTTPS meeting link from Google Meet or Microsoft Teams.')
  return url.href
}
export async function studyTools({
  owner,
  admin,
  method,
  action,
  data,
  sql,
  batch,
  table,
  required,
}) {
  const post = method === 'POST',
    get = method === 'GET'
  if (action === 'plans') {
    if (get) {
      const v =
        (await sql(
          'SELECT monthly,yearly,maintenance,message,version FROM study_operations WHERE id=1',
        ).first()) || defaults
      return {
        ...v,
        plus: !!(await sql(
          "SELECT 1 FROM premium_access WHERE owner=? AND expires>=date('now')",
          owner,
        ).first()),
      }
    }
    if (!admin) fail(403, 'Site owner access required.')
    if (
      !post ||
      typeof data.maintenance !== 'boolean' ||
      ![data.monthly, data.yearly].every((x) => Number.isSafeInteger(x) && x >= 1 && x <= 100000) ||
      !Number.isInteger(data.version)
    )
      fail(422, 'Enter valid prices and site status.')
    const message = text(data.message, 220)
    const query = sql(
      'INSERT INTO study_operations SELECT 1,?,?,?,?,1,? WHERE ?=0 OR EXISTS(SELECT 1 FROM study_operations WHERE id=1 AND version=?) ON CONFLICT(id) DO UPDATE SET monthly=excluded.monthly,yearly=excluded.yearly,maintenance=excluded.maintenance,message=excluded.message,version=study_operations.version+1,editor=excluded.editor WHERE study_operations.version=?',
      data.monthly,
      data.yearly,
      Number(data.maintenance),
      message,
      owner,
      data.version,
      data.version,
      data.version,
    )
    const [updated] = await batch([
      query,
      sql(
        "INSERT INTO owner_audit(actor,action,target) SELECT ?,'Updated pricing and site availability','platform' WHERE changes()>0",
        owner,
      ),
    ])
    if (!updated.meta.changes) fail(409, 'Settings changed. Refresh before saving.')
    return { ok: true }
  }
  if (action === 'mistakes' && get) {
    const rows = await all(
      sql(
        'SELECT value FROM ' +
          table +
          " WHERE owner=? AND kind='mistake' ORDER BY json_extract(value,'$.due')",
        owner,
      ),
    )
    return rows.map((r) => JSON.parse(r.value))
  }
  if (action === 'mistake' && post) {
    const rid = text(data.result, 100),
      result = await required('result', rid),
      index = data.index
    const q = Number.isInteger(index) && result.review?.[index]
    if (!q || (result.mock ? q.outcome === true : q.selected === q.correct))
      fail(422, 'Choose a missed answer.')
    const id = rid + ':' + index,
      expected = result.mock ? q.expected : q.options[q.correct]
    const item = {
      id,
      subject: result.subject,
      prompt: q.prompt,
      expected: String(expected),
      explanation: q.explanation,
      note: text(data.note, 500),
      due: Date.now() + 2 * 86400000,
      corrected: false,
    }
    await sql(
      'INSERT INTO ' +
        table +
        "(owner,kind,id,value) VALUES(?,'mistake',?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=json_set(" +
        table +
        ".value,'$.note',json_extract(excluded.value,'$.note'))",
      owner,
      id,
      JSON.stringify(item),
    ).run()
    return { ok: true }
  }
  if (action === 'retry' && post) {
    const id = text(data.id, 130),
      item = await required('mistake', id)
    const norm = (x) => x.trim().normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ')
    const correct = norm(item.expected) === norm(text(data.answer, 1200))
    await sql(
      'UPDATE ' +
        table +
        " SET value=json_set(value,'$.corrected',json(?),'$.due',?) WHERE owner=? AND kind='mistake' AND id=?",
      correct ? 'true' : 'false',
      Date.now() + (correct ? 7 : 1) * 86400000,
      owner,
      id,
    ).run()
    return { correct }
  }
  if (action === 'curriculum' && post) {
    const institution = text(data.institution, 150),
      course = text(data.course, 120)
    return all(
      sql(
        'SELECT id,scheme,period_type,periods,period,source,outline,published FROM curriculum_editions WHERE institution=? COLLATE NOCASE AND course=? COLLATE NOCASE ORDER BY published DESC,rowid DESC',
        institution,
        course,
      ),
    )
  }
  if (action === 'publish-curriculum' && post) {
    if (!admin) fail(403, 'Only the owner can publish a curriculum.')
    const { period, periods } = data
    if (
      !['Semester', 'Year'].includes(data.type) ||
      ![period, periods].every((x) => Number.isInteger(x) && x >= 1 && x <= 24) ||
      period > periods
    )
      fail(422, 'Check the academic period and programme duration.')
    const source = text(data.source, 800)
    try {
      const u = new URL(source)
      if (u.protocol !== 'https:' || u.username || u.password) throw Error()
    } catch {
      fail(422, 'Enter the official HTTPS source URL.')
    }
    const id = crypto.randomUUID(),
      outline = text(data.outline, 8000)
    if (!/^subject:\s*\S/im.test(outline)) fail(422, 'Add at least one Subject: heading.')
    await batch([
      sql(
        'INSERT INTO curriculum_editions(id,institution,course,scheme,period_type,periods,period,source,outline,editor) VALUES(?,?,?,?,?,?,?,?,?,?)',
        id,
        text(data.institution, 150),
        text(data.course, 120),
        text(data.scheme, 100),
        data.type,
        periods,
        period,
        source,
        outline,
        owner,
      ),
      sql(
        "INSERT INTO owner_audit(actor,action,target) VALUES(?,'Published curriculum edition',?)",
        owner,
        id,
      ),
    ])
    return { id }
  }
  if (action === 'offline') {
    if (post) {
      if (
        data.format !== 'studywell-offline-1' ||
        !Array.isArray(data.materials) ||
        data.materials.length > 30
      )
        fail(422, 'Choose a Studywell progress file.')
      const ids = [...new Set(data.materials)]
      for (const id of ids) await required('material', text(id, 100))
      if (ids.length)
        await batch(
          ids.map((id) =>
            sql(
              'INSERT OR IGNORE INTO ' + table + "(owner,kind,id,value) VALUES(?,'offline',?,?)",
              owner,
              id,
              JSON.stringify({ id, completed: Date.now() }),
            ),
          ),
        )
    } else if (!get) fail(405, 'Unsupported action.')
    return (
      await all(
        sql(
          'SELECT o.id FROM ' +
            table +
            ' o JOIN ' +
            table +
            " m ON m.id=o.id AND m.owner=o.owner AND m.kind='material' WHERE o.owner=? AND o.kind='offline'",
          owner,
        ),
      )
    ).map((r) => r.id)
  }
  if (action === 'scheme') {
    const profile = await sql(
      'SELECT institution,university,course FROM learners WHERE owner=?',
      owner,
    ).first()
    if (!profile) fail(409, 'Complete your profile first.')
    const id = JSON.stringify([profile.institution, profile.university, profile.course])
    if (post) {
      if (typeof data.scheme !== 'string' || data.scheme.length > 100)
        fail(422, 'Choose a curriculum scheme.')
      await sql(
        'INSERT INTO ' +
          table +
          "(owner,kind,id,value) VALUES(?,'curriculum-choice',?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value",
        owner,
        id,
        JSON.stringify({ scheme: data.scheme }),
      ).run()
    }
    const row = await sql(
      'SELECT value FROM ' + table + " WHERE owner=? AND kind='curriculum-choice' AND id=?",
      owner,
      id,
    ).first()
    return row ? JSON.parse(row.value) : { scheme: '' }
  }
  const access =
    '(c.teacher=? OR EXISTS(SELECT 1 FROM class_members m WHERE m.class_id=c.id AND m.student=?))'
  const visible =
    "(s.kind='Lecture' OR s.host=? OR c.teacher=? OR EXISTS(SELECT 1 FROM session_invites i WHERE i.session=s.id AND i.student=?))"
  if (action === 'sessions' && get)
    return all(
      sql(
        'SELECT s.id,s.class_id,s.title,s.starts,s.minutes,s.kind,s.url,s.resource,(s.host=? OR c.teacher=?) AS manageable FROM live_sessions s JOIN classrooms c ON c.id=s.class_id WHERE ' +
          access +
          ' AND ' +
          visible +
          ' AND s.starts+s.minutes*60>unixepoch() ORDER BY s.starts LIMIT 200',
        owner,
        owner,
        owner,
        owner,
        owner,
        owner,
        owner,
      ),
    )
  if (action === 'threads' && get)
    return all(
      sql(
        'SELECT q.id,q.class_id,q.topic,q.body,q.reply,q.pinned FROM class_questions q JOIN classrooms c ON c.id=q.class_id WHERE ' +
          access +
          ' ORDER BY q.pinned DESC,q.created DESC LIMIT 300',
        owner,
        owner,
      ),
    )
  if (!post) fail(405, 'Unsupported study action.')
  const room = await sql(
    'SELECT c.id,c.name,c.teacher FROM classrooms c WHERE c.id=? AND ' + access,
    text(data.room, 100),
    owner,
    owner,
  ).first()
  if (!room) fail(403, 'Join this class to continue.')
  const teaching = room.teacher === owner
  if (action === 'thread') {
    await sql(
      'INSERT INTO class_questions(id,class_id,author,topic,body) VALUES(?,?,?,?,?)',
      crypto.randomUUID(),
      room.id,
      owner,
      text(data.topic, 100),
      text(data.body, 1200),
    ).run()
    return { ok: true }
  }
  if (action === 'reply') {
    if (!teaching) fail(403, 'Only the class teacher can answer.')
    const r = await sql(
      'UPDATE class_questions SET reply=?,pinned=? WHERE id=? AND class_id=?',
      text(data.reply, 1600),
      Number(data.pinned === true),
      text(data.id, 100),
      room.id,
    ).run()
    if (!r.meta.changes) fail(404, 'Question unavailable.')
    return { ok: true }
  }
  if (action === 'cancel') {
    const id = text(data.id, 100)
    const session = await sql(
      'SELECT host FROM live_sessions WHERE id=? AND class_id=?',
      id,
      room.id,
    ).first()
    if (!session || (!teaching && session.host !== owner))
      fail(403, 'Only the host or teacher can cancel.')
    await batch([
      sql(
        "INSERT INTO activity(recipient,kind,title,detail,destination) SELECT m.student,'Live session',s.title,'Session cancelled','classes' FROM live_sessions s JOIN class_members m ON m.class_id=s.class_id WHERE s.id=? AND (s.kind='Lecture' OR m.student=s.host OR EXISTS(SELECT 1 FROM session_invites i WHERE i.session=s.id AND i.student=m.student))",
        id,
      ),
      sql('DELETE FROM live_sessions WHERE id=? AND class_id=?', id, room.id),
    ])
    return { ok: true }
  }
  if (action !== 'schedule') fail(404, 'Unknown study action.')
  const title = text(data.title, 100),
    url = meetingLink(data.url),
    now = Math.floor(Date.now() / 1000),
    { starts, minutes, kind } = data
  if (
    !Number.isSafeInteger(starts) ||
    starts < now - 60 ||
    starts > now + 366 * 86400 ||
    !Number.isInteger(minutes) ||
    minutes < 5 ||
    minutes > 480
  )
    fail(422, 'Choose a future start and a duration of 5 to 480 minutes.')
  if (kind !== 'Group study' && kind !== 'Lecture') fail(422, 'Choose a session type.')
  if (kind === 'Lecture' && !teaching) fail(403, 'Only the class teacher can schedule a lecture.')
  const resource = data.resource || ''
  if (
    resource &&
    !(await sql(
      'SELECT 1 FROM class_materials WHERE class_id=? AND material=?',
      room.id,
      text(resource, 100),
    ).first())
  )
    fail(422, 'Choose a resource shared with this class.')
  const invites = []
  if (kind === 'Group study') {
    if (!Array.isArray(data.handles) || !data.handles.length || data.handles.length > 15)
      fail(422, 'Invite 1 to 15 classmates by username.')
    for (const name of new Set(data.handles)) {
      const learner = await sql(
        'SELECT l.owner FROM learners l JOIN class_members m ON m.student=l.owner WHERE m.class_id=? AND l.handle=? COLLATE NOCASE AND l.owner<>?',
        room.id,
        text(name, 50),
        owner,
      ).first()
      if (!learner) fail(422, 'Each invitee must be another student in this class.')
      if (!invites.includes(learner.owner)) invites.push(learner.owner)
    }
  }
  const id = crypto.randomUUID(),
    writes = [
      sql(
        'INSERT INTO live_sessions(id,class_id,host,kind,title,starts,minutes,url,resource) VALUES(?,?,?,?,?,?,?,?,?)',
        id,
        room.id,
        owner,
        kind,
        title,
        starts,
        minutes,
        url,
        resource,
      ),
    ]
  for (const student of invites)
    writes.push(sql('INSERT INTO session_invites VALUES(?,?)', id, student))
  writes.push(
    sql(
      "INSERT INTO activity(recipient,kind,title,detail,destination) SELECT student,'Live session',?,?, 'classes' FROM class_members WHERE class_id=? AND (?='Lecture' OR student IN(SELECT student FROM session_invites WHERE session=?))",
      title,
      room.name + ' · ' + new Date(starts * 1000).toISOString(),
      room.id,
      kind,
      id,
    ),
  )
  await batch(writes)
  return { id }
}
