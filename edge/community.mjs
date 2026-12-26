import { annualProgramme } from '../shared/annual-programme.js'
import { campusCurriculum } from '../shared/campus-curriculum.js'
import contentSpec from '../shared/content-spec.json' with { type: 'json' }
import queries from '../shared/community.json' with { type: 'json' }
export async function community({ owner, sql, env, admin, method, action, data, required, fail }) {
  const statement = (key, ...args) => sql(queries[key].replaceAll('SOURCE', 'entries'), ...args)
  const list = async (key, ...args) => (await statement(key, ...args).all()).results
  const profile = await statement('profile', owner).first()
  const scope = profile && [
    owner,
    profile.institution,
    profile.university,
    profile.level,
    profile.course,
  ]
  if (method === 'POST' && action === 'subjects' && scope) {
    if (
      !Array.isArray(data.subjects) ||
      data.subjects.length > 40 ||
      data.subjects.some((n) => typeof n !== 'string' || !n.trim() || n.length > 100)
    )
      fail(422, 'Enter up to 40 subject names.')
    await statement(
      'set_subjects',
      ...scope,
      JSON.stringify([...new Set(data.subjects.map((n) => n.trim()))]),
    ).run()
    return { ok: true }
  }
  if (method === 'GET' && !action) {
    const [settings, hierarchy, published, premium, banner, subjects, tickets, slots, friends, received, leaders, hidden] = await Promise.all([
      statement('settings').first(), profile ? list('tree_student', owner) : [],
      profile ? list('published', owner) : [], statement('premium', owner).first(),
      statement('active_banner', owner).first(), scope ? statement('subjects', ...scope).first() : null,
      list('mine', owner), list('slots', owner), list('friends', owner, owner, owner, owner),
      list('received', owner), list('leaders', owner), list('hidden_cards', owner),
    ])
    return { profile, settings, hierarchy, published, admin, premium, banner: banner || null,
      subjects: JSON.parse(subjects?.subjects || '[]'), tickets, slots, friends, received, leaders,
      hiddenCards: hidden.map(row => row.id) }
  }
  if (method === 'POST' && action === 'practice-card') {
    if (typeof data.hidden !== 'boolean' || typeof data.id !== 'string' || data.id.length > 128)
      fail(422, 'Choose a practice material.')
    await required('material', data.id)
    await statement(data.hidden ? 'hide_card' : 'show_card', owner, data.id).run()
    return { ok: true }
  }
  if (['premium', 'save-banner'].includes(action)) {
    if (!admin) fail(403, 'Owner access required.')
    if (method !== 'POST') fail(405, 'Use POST.')
    if (action === 'premium') {
      if (
        typeof data.account_id !== 'string' ||
        typeof data.expires !== 'string' ||
        (data.expires && !/^\d{4}-\d{2}-\d{2}$/.test(data.expires))
      )
        fail(422, 'Check expiry and account.')
      if (
        !(await statement('grant_premium', data.expires, owner, data.account_id).run()).meta.changes
      )
        fail(404, 'Account unavailable.')
    } else {
      if (
        typeof data.enabled !== 'boolean' ||
        typeof data.title !== 'string' ||
        !data.title.trim() ||
        data.title.length > 120 ||
        typeof data.url !== 'string' ||
        !/^https:\/\/[^\s]+$/.test(data.url) ||
        data.url.length > 500 ||
        !['overview', 'materials'].includes(data.page)
      )
        fail(422, 'Check banner details.')
      await statement(
        'save_banner',
        Number(data.enabled),
        data.title.trim(),
        data.url,
        data.page,
        owner,
      ).run()
    }
    return { ok: true }
  }
  if (['tree', 'save-node', 'delete-node'].includes(action)) {
    if (!admin) fail(403, 'Owner access required.')
    if (method !== 'POST') fail(405, 'Use POST.')
    if (action === 'tree') return list('tree_admin')
    const { id, version, name, status, position, parent } = data
    let result
    if (action === 'delete-node')
      result = await statement('tree_remove', String(id), Number(version)).run()
    else {
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 150 ||
        !['Draft', 'Published', 'Archived'].includes(status) ||
        !Number.isInteger(position) ||
        position < 0 ||
        position > 9999
      )
        fail(422, 'Check category details.')
      try {
        result = id
          ? await statement('tree_edit', name.trim(), status, position, owner, id, version).run()
          : await statement(
              'tree_create',
              crypto.randomUUID(),
              parent,
              parent,
              parent,
              name.trim(),
              status,
              position,
              owner,
              parent,
              parent,
            ).run()
      } catch (e) {
        if (String(e).includes('UNIQUE')) fail(409, 'This category already exists.')
        throw e
      }
    }
    if (!result.meta.changes)
      fail(409, 'Refresh your selection. Only archived categories without children can be deleted.')
    return { ok: true }
  }
  if (action === 'visit' && method === 'POST') {
    if (
      ![
        'overview',
        'materials',
        'studio',
        'performance',
        'planner',
        'students',
        'tutor',
        'syllabuses',
        'circle',
        'leaderboard',
        'classes',
        'profile',
      ].includes(data.page)
    )
      fail(422, 'Unknown page.')
    await statement('visit', owner, data.page).run()
    return { ok: true }
  }
  if (action === 'revision' && method === 'POST') {
    if (typeof data.done !== 'boolean' || typeof data.id !== 'string') fail(422, 'Invalid task.')
    if (data.done) {
      if (!(await statement('complete_revision', owner, owner, data.id).run()).meta.changes)
        fail(404, 'Revision task unavailable.')
    } else await statement('undo_revision', owner, data.id).run()
    return { ok: true }
  }
  if (action === 'activity' && method === 'GET') {
    return {
      items: await list('activity', owner),
      unread: (await statement('unread', owner).first()).n,
    }
  }
  if (action === 'seen' && method === 'POST') {
    if (!Number.isSafeInteger(data.through)) fail(422, 'Choose a valid notification.')
    await statement(data.single === true ? 'seen_one' : 'seen', owner, data.through).run()
    return { ok: true }
  }
  if (
    [
      'save-settings',
      'reply',
      'snapshots',
      'snapshot',
      'restore-snapshot',
      'download-snapshot',
    ].includes(action)
  ) {
    if (!admin) fail(403, 'Owner access required.')
    if (method !== 'POST') fail(405, 'Use POST.')
    if (action === 'snapshots') return list('snapshots')
    if (action === 'snapshot') {
      await statement('snapshot', crypto.randomUUID(), owner).run()
      return { ok: true }
    }
    if (action === 'restore-snapshot') {
      if (typeof data.id !== 'string' || !(await statement('download_snapshot', data.id).first()))
        fail(404, 'Snapshot unavailable.')
      return { records: (await statement('restore_snapshot', owner, data.id).run()).meta.changes }
    }
    if (action === 'download-snapshot') {
      const row = await statement('download_snapshot', String(data.id)).first()
      if (!row) fail(404, 'Snapshot unavailable.')
      return JSON.parse(row.payload)
    }
    if (action === 'reply') {
      if (
        typeof data.reply !== 'string' ||
        !data.reply.trim() ||
        data.reply.length > 1500 ||
        !['Normal', 'High', 'Urgent'].includes(data.priority)
      )
        fail(422, 'Check reply and priority.')
      if (
        !(await statement('reply', data.reply.trim(), data.priority, owner, String(data.id)).run())
          .meta.changes
      )
        fail(404, 'Ticket unavailable.')
    } else {
      if (
        typeof data.welcome !== 'string' ||
        data.welcome.length > 250 ||
        typeof data.contact !== 'string' ||
        data.contact.length > 150
      )
        fail(422, 'Check website settings.')
      await statement('save_settings', data.welcome.trim(), data.contact.trim(), owner).run()
    }
    return { ok: true }
  }
  if (['content', 'save-content', 'submit-content', 'control', 'audit'].includes(action)) {
    if (action === 'submit-content') {
      if (
        profile?.role !== 'teacher' ||
        data.id ||
        data.status !== 'Pending' ||
        !['Study material', 'Practice question', 'Previous year question'].includes(data.kind)
      )
        fail(403, 'Invalid teacher submission.')
    } else if (!admin) fail(403, 'Owner access required.')
    if (method !== 'POST') fail(405, 'Use POST.')
    if (action === 'content') return list('manage_list')
    if (action === 'audit') return list('audit')
    if (action === 'control') {
      if (typeof data.suspended !== 'boolean' || typeof data.account_id !== 'string')
        fail(422, 'Invalid account status.')
      if (
        !(await statement('control', Number(data.suspended), owner, data.account_id, owner).run())
          .meta.changes
      )
        fail(409, 'Account unavailable.')
      return { ok: true }
    }
    if (
      !contentSpec.kinds.includes(data.kind) ||
      !contentSpec.statuses.includes(data.status) ||
      !Number.isInteger(data.position) ||
      data.position < 0 ||
      data.position > 9999
    )
      fail(422, 'Check content type, order and status.')
    const values = Object.entries(contentSpec.limits).map(([key, max]) => {
      if (typeof data[key] !== 'string' || data[key].length > max) fail(422, 'Check ' + key + '.')
      return data[key].trim()
    })
    if (
      !values[0] ||
      (data.status === 'Published' && !data.body.trim()) ||
      (data.source && !/^https:\/\/[^\s]+$/i.test(data.source))
    )
      fail(422, 'Enter a title, published content and a valid HTTPS source if supplied.')
    const args = [data.kind, ...values, data.status, data.position, owner]
    if (!data.id) await statement('create_content', crypto.randomUUID(), ...args).run()
    else if (!(await statement('edit_content', ...args, data.id, data.version).run()).meta.changes)
      fail(409, 'This record changed. Refresh before editing.')
    return { ok: true }
  }
  if (['report', 'announce', 'accounts'].includes(action)) {
    if (!admin) fail(403, 'Owner access required.')
    if (method !== 'POST') fail(405, 'Method not allowed.')
    if (action === 'accounts') {
      const { role, query } = data
      if (!['student', 'teacher'].includes(role) || typeof query !== 'string' || query.length > 150)
        fail(422, 'Check the directory search.')
      return list('accounts', role, query.trim(), query.trim())
    }
    if (action === 'announce') {
      const message = typeof data.message === 'string' ? data.message.trim() : ''
      if (
        typeof message !== 'string' ||
        !message ||
        message.length > 500 ||
        !['student', 'teacher', 'everyone'].includes(data.audience)
      )
        fail(422, 'Check your announcement.')
      const filters = ['institution', 'course', 'level', 'handle'].flatMap((k) => {
        const v = data[k] ?? ''
        if (typeof v !== 'string' || v.length > 150) fail(422, 'Invalid audience.')
        return [v.trim(), v.trim()]
      })
      return {
        recipients: (
          await statement('announce', message, data.audience, data.audience, ...filters).run()
        ).meta.changes,
      }
    }
    if (![1, 7, 30, 90, 365].includes(data.days)) fail(422, 'Choose a valid report period.')
    const period = '-' + (data.days - 1) + ' days'
    return {
      settings: await statement('settings').first(),
      banner: await statement('banner').first(),
      overview: await statement('overview').first(),
      performance: await list('performance', period),
      traffic: await list('traffic', period),
      popular_pages: await list('popular_pages', period),
      attendance: await list('attendance_report', period),
      courses: await list('enrollments'),
      classes: await list('classrooms'),
      tickets: await list('inbox'),
    }
  }
  if (action === 'inbox' || action === 'resolve') {
    if (!admin) fail(403, 'Administrator access required.')
    if (method === 'GET' && action === 'inbox') return await list('inbox')
    if (method === 'POST' && action === 'resolve') {
      await statement('resolve', String(data.id)).run()
      return { ok: true }
    }
  }
  if (method !== 'POST') fail(405, 'Method not allowed.')
  const string = (key, n) => {
    const v = data[key]
    if (typeof v !== 'string' || !v.trim() || v.length > n) fail(422, 'Check ' + key + '.')
    return v.trim()
  }
  const number = (key, min, max) => {
    const v = data[key]
    if (!Number.isInteger(v) || v < min || v > max) fail(422, 'Check ' + key + '.')
    return v
  }
  const uid = () => crypto.randomUUID()
  if (action === 'contact') {
    await statement('ticket', uid(), owner, string('message', 2000)).run()
    return { ok: true }
  }
  if (action === 'profile') {
    const handle = string('handle', 24)
    if (!/^[a-zA-Z][a-zA-Z0-9_]{2,23}$/.test(handle))
      fail(422, 'Choose a username with 3–24 letters, numbers or underscores.')
    const term=String(data.level||'').match(/· (Semester|Year) (\d+)$/)
    if(term){
      const config=await sql('SELECT periods,period_type FROM curriculum_editions WHERE institution=? COLLATE NOCASE AND course=? COLLATE NOCASE ORDER BY published DESC,rowid DESC LIMIT 1',data.university||data.institution||'',data.course||'').first()
      const pharmacy=/somaiya|mumbai/i.test([data.university,data.institution].join(' '))&&/\bb\.?\s*pharm(?:acy)?\b|bachelor of pharmacy/i.test(data.course)
      const annual = annualProgramme(data)
      if (!config && annual && (term[1] !== 'Year' || +term[2] > annual.periods))
        fail(422, 'Choose a year offered by this programme.')
      const campus = campusCurriculum(data)
      if (!config && campus && (term[1] !== "Semester" || +term[2] > campus.periods))
        fail(422, "Choose a semester offered by this programme.")
      if(config && (config.period_type!==term[1]||+term[2]>config.periods) || !config && pharmacy && (term[1]!=='Semester'||+term[2]>8)||+term[2]<1)fail(422,'Choose a period offered by this programme.')
    }
    const args = [
      owner,
      handle,
      uid().replaceAll('-', '').slice(0, 16),
      string('level', 60),
      string('course', 120),
      string('institution', 150),
      number('graduation', 1950, 2100),
      Number(data.ranked === true),
      Number(data.hours_visible === true),
      data.role || profile?.role || 'student',
      ...['first_name', 'surname'].map((k) => (data[k] ? string(k, 80) : profile?.[k] || '')),
      data.university ? string('university', 150) : '',
    ]
    try {
      if (!['student', 'teacher'].includes(args[9])) fail(422, 'Invalid account type.')
      const gender = data.gender ?? profile?.gender ?? ''
      const accent = data.accent ?? profile?.accent ?? 'auto'
      if (!['', 'female', 'male', 'other'].includes(gender) || !['auto', 'rose', 'classic'].includes(accent))
        fail(422, 'Choose a valid profile preference.')
      const [saved] = await env.DB.batch([
        statement('save', ...args), statement('appearance', gender, accent, owner, args[9]),
      ])
      if (!saved.meta.changes)
        fail(409, 'Account type is fixed after setup.')
    } catch (e) {
      if (String(e).includes('UNIQUE')) fail(409, 'This username is taken.')
      throw e
    }
    return { ok: true }
  }
  if (!profile) fail(409, 'Complete your learner profile first.')
  let result
  if (['invite', 'accept', 'unlink', 'share'].includes(action)) {
    const code = string('code', 16)
    if (action === 'invite') result = await statement('invite', owner, code, owner, owner).run()
    if (action === 'accept') result = await statement('accept', code, owner).run()
    if (action === 'unlink') {
      await env.DB.batch(
        ['unsharePair', 'unlink'].map((k) => statement(k, owner, code, owner, code)),
      )
      return { ok: true }
    }
    if (action === 'share') {
      const m = await required('material', string('material', 64))
      result = await statement('share', uid(), owner, m.id, owner, owner, code).run()
    }
  } else if (action === 'slot') {
    const weekday = number('weekday', 0, 6),
      clock = string('clock', 5),
      minutes = number('minutes', 5, 480)
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) fail(422, 'Check the start time.')
    const start = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
    if (start + minutes > 1440) fail(422, 'Choose a slot ending before midnight.')
    result = await statement(
      'slot',
      uid(),
      owner,
      weekday,
      clock,
      minutes,
      owner,
      weekday,
      start + minutes,
      start,
    ).run()
  } else if (action === 'drop') result = await statement('drop', owner, string('id', 64)).run()
  else if (['start', 'heartbeat', 'stop'].includes(action))
    result = await statement(action, owner).run()
  else fail(404, 'Unknown action.')
  if (!result.meta.changes)
    fail(
      409,
      'Check the friend code, overlapping time slot, or whether this action is already complete.',
    )
  return { ok: true }
}
