import modules from '../shared/mumbai-first-year-modules.json' with { type: 'json' }

export function catalogOutline(record) {
  return (record.moduleGuides || []).map(({ code, pages }) => {
    const subject = modules[code]
    return {
      code,
      name: subject.name,
      units: subject.modules.map(([name, ...topics], index) => ({
        label: 'Module ' + (index + 1) + ' · ' + name,
        topics,
        page: pages[index],
      })),
    }
  })
}

export function catalogMatches(record, query) {
  const term = query.trim().toLowerCase()
  if (!term) return true
  const fields = [record.region, record.institution, record.branch, record.level, record.course, ...record.topics]
  for (const subject of catalogOutline(record)) {
    fields.push(subject.code, subject.name)
    for (const unit of subject.units) fields.push(unit.label, ...unit.topics)
  }
  return fields.join(' ').toLowerCase().includes(term)
}
