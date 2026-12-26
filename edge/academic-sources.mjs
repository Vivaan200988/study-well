import queries from '../shared/community.json' with { type: 'json' }
export async function studySource(id, { owner, sql, required }) {
  if (!id.startsWith('course:')) return required('material', id)
  const item = await sql(
    'SELECT * FROM (' + queries.published + ') WHERE id=?',
    owner,
    id.slice(7),
  ).first()
  if (!item)
    throw Object.assign(Error('Course resource is unavailable for this profile.'), {
      aiStatus: 404,
    })
  return {
    id,
    title: item.title,
    text: [item.body, item.answer].filter(Boolean).join('\n'),
    pages: 0,
    course: true,
  }
}
