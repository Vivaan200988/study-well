import reference from './somaiya-computer-engineering.json' with { type: 'json' }

const key = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/[.]/g, '').replace(/\s+/g, ' ') : ''
const names = values => new Set(values.map(key))
const campuses = names([reference.institution, ...reference.collegeAliases])
const universities = names(reference.awardingInstitutions)
const courses = names([reference.course, ...reference.courseAliases])

export function campusCurriculum(profile) {
  if (key(profile.level).split(' · ')[0] !== 'undergraduate' ||
      !campuses.has(key(profile.institution)) || !courses.has(key(profile.course)) ||
      (key(profile.university) && !universities.has(key(profile.university)))) return null
  return reference
}
