import programmes from './annual-programmes.json' with { type: 'json' }
const key = value => typeof value === 'string' ? value.trim().toLowerCase() : ''

export function annualCourses(profile) {
  if (key(profile.level).split(' · ')[0] !== 'undergraduate') return []
  const issuer = key(profile.university) || key(profile.institution)
  return programmes.filter(row => [key(row.institution), key(row.institutionAlias)].includes(issuer))
}

export function annualProgramme(profile) {
  return annualCourses(profile).find(row => [key(row.code), key(row.name)].includes(key(profile.course)))
}
