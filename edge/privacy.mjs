const fail = (status, message) => {
  throw Object.assign(Error(message), { aiStatus: status })
}
export async function privacy({ owner, admin, sql, batch, table, env, action, method, data }) {
  if (action === 'privacy/request') {
    const existing = () =>
      sql('SELECT id,requested,stage FROM account_erasure WHERE owner=?', owner).first()
    if (method === 'GET') return { request: (await existing()) || null }
    if (method === 'DELETE') {
      const result = await sql(
        "DELETE FROM account_erasure WHERE owner=? AND stage='pending'",
        owner,
      ).run()
      if (!result.meta.changes) fail(409, 'This request can no longer be cancelled.')
      return { ok: true }
    }
    if (method !== 'POST' || data.confirm !== 'DELETE MY STUDYWELL ACCOUNT')
      fail(422, 'Type the account deletion confirmation.')
    if (admin) fail(409, 'Transfer site ownership before closing the owner account.')
    await sql(
      "INSERT OR IGNORE INTO account_erasure(id,owner,stage) VALUES(?,?,'pending')",
      crypto.randomUUID(),
      owner,
    ).run()
    return { request: await existing() }
  }
  if (!admin) fail(403, 'Site owner access required.')
  if (action === 'privacy/queue' && method === 'GET')
    return (
      await sql(
        "SELECT a.id,a.stage,a.requested,l.handle,l.role FROM account_erasure a LEFT JOIN learners l ON l.owner=a.owner WHERE stage!='closed' ORDER BY requested",
      ).all()
    ).results
  if (
    action !== 'privacy/approve' ||
    method !== 'POST' ||
    data.confirm !== true ||
    typeof data.id !== 'string'
  )
    fail(422, 'Confirm an existing deletion request.')
  const request = await sql('SELECT * FROM account_erasure WHERE id=?', data.id).first()
  if (!request) fail(404, 'Deletion request unavailable.')
  const user = request.owner,
    id = request.id
  if (user === owner) fail(403, 'Owner account cannot be removed here.')
  if (request.stage === 'closed') return { ok: true }
  if (request.stage === 'pending') {
    const claim = await sql(
      "UPDATE account_erasure SET stage='processing' WHERE id=? AND stage='pending'",
      id,
    ).run()
    if (!claim.meta.changes) fail(409, 'The deletion request changed. Refresh the queue.')
  }
  if (request.stage === 'pending' || request.stage === 'processing') {
    const statements = []
    const add = (q, ...values) => statements.push(sql(q, ...values))
    if (table === 'entries')
      add(
        "INSERT OR IGNORE INTO erasure_files SELECT ?,owner||'/'||id FROM entries WHERE owner=? AND kind='material'",
        id,
        user,
      )
    add(
      'DELETE FROM support_responses WHERE ticket IN (SELECT id FROM support_requests WHERE owner=?)',
      user,
    )
    for (const name of [
      'ai_memory',
      'ai_chats',
      'ai_vectors',
      'ai_usage',
      'support_requests',
      'availability',
      'page_activity',
      'revision_completion',
      'semester_subjects',
      'premium_access',
      table,
    ])
      add('DELETE FROM ' + name + ' WHERE owner=?', user)
    add('DELETE FROM connections WHERE sender=? OR recipient=?', user, user)
    add('DELETE FROM gifts WHERE sender=? OR recipient=?', user, user)
    add('DELETE FROM activity WHERE recipient=?', user)
    add('DELETE FROM attendance WHERE student=?', user)
    add('DELETE FROM class_members WHERE student=?', user)
    add('DELETE FROM class_materials WHERE teacher=?', user)
    // Keep other students' grade and attendance history available in retired classes.
    add(
      "UPDATE classrooms SET teacher=?,join_code='retired-'||id WHERE teacher=?",
      'retired-' + id,
      user,
    )
    add('UPDATE attendance SET teacher=? WHERE teacher=?', 'retired-' + id, user)
    add('DELETE FROM session_invites WHERE student=?',user)
    add('DELETE FROM live_sessions WHERE host=? OR class_id IN (SELECT id FROM classrooms WHERE teacher=?)',user,'retired-'+id)
    add('DELETE FROM class_questions WHERE author=? OR class_id IN (SELECT id FROM classrooms WHERE teacher=?)',user,'retired-'+id)
    add('DELETE FROM learners WHERE owner=?', user)
    if (table === 'entries') add('DELETE FROM profiles WHERE owner=?', user)
    else add('DELETE FROM users WHERE id=?', user)
    add(
      "INSERT INTO owner_audit(actor,action,target) SELECT ?,'Approved account erasure',id FROM account_erasure WHERE id=? AND stage='processing'",
      owner,
      id,
    )
    add("UPDATE account_erasure SET stage='files' WHERE id=? AND stage='processing'", id)
    await batch(statements)
  }
  if (table === 'entries') {
    const keys = (await sql('SELECT object_key FROM erasure_files WHERE request=?', id).all())
      .results
    try {
      for (let i = 0; i < keys.length; i += 8)
        await Promise.all(keys.slice(i, i + 8).map((k) => env.BUCKET.delete(k.object_key)))
    } catch {
      fail(503, 'Records were removed. Retry to finish deleting stored files.')
    }
  }
  await batch([
    sql('DELETE FROM erasure_files WHERE request=?', id),
    sql("UPDATE account_erasure SET stage='closed' WHERE id=? AND stage='files'", id),
  ])
  return { ok: true }
}
