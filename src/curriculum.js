import { campusCurriculum } from '../shared/campus-curriculum.js'
export const isBPharm = (course = '') =>
  /\bb\.?\s*pharm(?:acy)?\b|bachelor of pharmacy/i.test(course)
export function termCount(profile) {
  const campus = campusCurriculum(profile)
  if (campus) return campus.periods
  const institution = [profile.institution, profile.university].join(' ')
  if (isBPharm(profile.course) && /somaiya|mumbai/i.test(institution)) return 8
  if (/University of Mumbai/i.test(institution) && /engineering|^extc$/i.test(profile.course))
    return 8
  return null
}
// Match standalone academic headings. Dates such as "Academic Year 2024-25" are metadata.
const romanPeriods = ['', 'I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII']
const ordinals = ['first','second','third','fourth','fifth','sixth','seventh','eighth']

function outlinePeriod(line) {
  const suffix = line.match(/^(?:academic\s+)?(year|semester|sem\.?)\s*[:–-]?\s*(\d{1,2}|[ivx]+)\s*[:.]?$/i)
  if (suffix) {
    const number = Number(suffix[2]) || romanPeriods.indexOf(suffix[2].toUpperCase())
    return {type: /^year$/i.test(suffix[1]) ? 'Year' : 'Semester', number}
  }
  const prefix = line.match(/^(first|second|third|fourth|fifth|sixth|seventh|eighth|\d{1,2}(?:st|nd|rd|th))[-\s]+(year|semester)\s*[:.]?$/i)
  if (!prefix) return null
  return {
    type: /^year$/i.test(prefix[2]) ? 'Year' : 'Semester',
    number: parseInt(prefix[1], 10) || ordinals.indexOf(prefix[1].toLowerCase()) + 1,
  }
}

export function parseOutline(source, period = 0, type = 'Semester') {
  let year = null, semester = null, subject = null, unit = null
  const subjects = []
  const lines = source.split(/[\n\f]+/).map(line => line.trim()).filter(Boolean)
  const headings = lines.map(outlinePeriod)
  const scoped = headings.some(Boolean)
  for (const [index, line] of lines.entries()) {
    const head = headings[index]
    if (head) {
      if (head.type === 'Year') {
        year = head.number
        semester = null
      } else {
        semester = head.number
      }
      subject = null
      unit = null
      continue
    }
    if (period && scoped && (type === 'Year' ? year : semester) !== period) continue
    const title = line.match(
      /^(?:subject|course title|paper title|subject name)\s*[:–-]\s*(.{2,130})$/i,
    )
    if (title) {
      subject = { name: title[1], units: [] }
      subjects.push(subject)
      unit = null
      continue
    }
    if (!subject) continue
    if (/^(?:unit|module|chapter)\s+[0-9ivx]+\b/i.test(line)) {
      unit = { label: line.slice(0, 220), topics: [] }
      subject.units.push(unit)
    } else if (unit && unit.topics.length < 40) unit.topics.push(line.slice(0, 700))
  }
  return {subjects, scoped}
}

export function readOutline(source, period, type) {
  return parseOutline(source, period, type).subjects
}
