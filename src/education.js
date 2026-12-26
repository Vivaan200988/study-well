export const educationLevels = [
  'Standard 11',
  'Standard 12',
  'Secondary school',
  'Diploma',
  'Undergraduate',
  'Postgraduate',
  'Doctorate',
  'Professional qualification',
  'Other',
]

export function educationLevel(value = '') {
  const canonical = value.split(' · ')[0].trim()
  if (educationLevels.includes(canonical)) return canonical
  const level = value.toLowerCase()
  if (/class xi(?!i)|standard 11|year 11/.test(level)) return 'Standard 11'
  if (/class xii|standard 12|year 12/.test(level)) return 'Standard 12'
  if (/undergraduate|b\.e\.|bachelor|introductory/.test(level)) return 'Undergraduate'
  if (/postgraduate|master|graduate/.test(level)) return 'Postgraduate'
  if (/doctor|ph\.?d/.test(level)) return 'Doctorate'
  if (/diploma|polytechnic/.test(level)) return 'Diploma'
  if (/professional/.test(level)) return 'Professional qualification'
  if (/gcse|gce|advanced placement|grades? 10|secondary|o level|a level/.test(level))
    return 'Secondary school'
  return educationLevels.includes(value) ? value : 'Other'
}

const seniorSchool = [
  'Science · PCM',
  'Science · PCB',
  'Science · PCMB',
  'Commerce',
  'Arts and Humanities',
  'Vocational studies',
  'Physics',
  'Chemistry',
  'Biology',
  'Mathematics',
  'Computer Science',
  'Economics',
  'Accountancy',
  'Business Studies',
  'History',
  'Geography',
  'Political Science',
  'Psychology',
  'Sociology',
]

export const coursesByLevel = {
  'Standard 11': seniorSchool,
  'Standard 12': seniorSchool,
  'Secondary school': [
    'General secondary education',
    'Science',
    'Mathematics',
    'English and languages',
    'Social sciences',
    'Computer Science',
    'Business and commerce',
    'Technical and vocational studies',
    'GCSE',
    'IGCSE',
    'GCE O Level',
    'AS & A Level',
    'Advanced Placement',
    'International Baccalaureate',
  ],
  Diploma: [
    'Computer Engineering',
    'Information Technology',
    'Electronics and Telecommunication Engineering',
    'Electrical Engineering',
    'Mechanical Engineering',
    'Civil Engineering',
    'Chemical Engineering',
    'Automobile Engineering',
    'Pharmacy',
    'Nursing',
    'Business Administration',
    'Design',
    'Hospitality Management',
  ],
  Undergraduate: [
    'Computer Science and Engineering',
    'Computer Engineering',
    'Information Technology',
    'Artificial Intelligence and Data Science',
    'Electronics and Communication Engineering',
    'Electronics and Telecommunication Engineering',
    'Electrical Engineering',
    'Mechanical Engineering',
    'Civil Engineering',
    'Chemical Engineering',
    'Aerospace Engineering',
    'Automobile Engineering',
    'Biomedical Engineering',
    'Biotechnology',
    'BSc · Computer Science',
    'BSc · Mathematics',
    'BSc · Physics',
    'BSc · Chemistry',
    'BSc · Biology',
    'BSc · Psychology',
    'Bachelor of Commerce',
    'Bachelor of Business Administration',
    'Bachelor of Arts',
    'Economics',
    'Law · LLB',
    'Medicine · MBBS',
    'Dentistry · BDS',
    'Pharmacy · BPharm',
    'Nursing',
    'Architecture',
    'Design',
    'Agriculture',
    'Journalism and Mass Communication',
    'Hotel and Hospitality Management',
  ],
  Postgraduate: [
    'MTech · Computer Science',
    'MTech · Electronics and Communication',
    'MTech · Electrical Engineering',
    'MTech · Mechanical Engineering',
    'MTech · Civil Engineering',
    'MSc · Computer Science',
    'MSc · Data Science',
    'MSc · Mathematics',
    'MSc · Physics',
    'MSc · Chemistry',
    'MSc · Biology',
    'Master of Business Administration',
    'Master of Commerce',
    'Master of Arts',
    'Law · LLM',
    'Medicine · MD/MS',
    'Pharmacy · MPharm',
    'Public Health',
    'Architecture and Planning',
  ],
  Doctorate: [
    'Engineering and Technology',
    'Computer Science',
    'Natural Sciences',
    'Medicine and Health Sciences',
    'Business and Management',
    'Economics',
    'Law',
    'Arts and Humanities',
    'Social Sciences',
    'Education',
  ],
  'Professional qualification': [
    'Chartered Accountancy',
    'Company Secretary',
    'Cost and Management Accountancy',
    'CFA',
    'ACCA',
    'Actuarial Science',
    'Teacher Education',
    'Civil Services',
    'Medical entrance preparation',
    'Engineering entrance preparation',
    'Law entrance preparation',
  ],
  Other: ['Independent study', 'Entrance examination', 'Language learning', 'Other course'],
}

const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
export function semesterOf(level) {
  const value = level.match(/semester\s*([ivx]+|\d+)\b/i)?.[1]
  return value ? Number(value) || roman.indexOf(value.toUpperCase()) + 1 : 0
}
export function yearOfLevel(level) {
  return Number(level.match(/(?:^|·)\s*Year\s+(\d{1,2})(?=\s*(?:·|$))/i)?.[1]) || 0
}
export const usesSemester = (level) =>
  ['Diploma', 'Undergraduate', 'Postgraduate'].includes(educationLevel(level))
const streams = {
  'Science · PCM': ['Physics', 'Chemistry', 'Mathematics'],
  'Science · PCB': ['Physics', 'Chemistry', 'Biology'],
  'Science · PCMB': ['Physics', 'Chemistry', 'Mathematics', 'Biology'],
  Commerce: ['Economics', 'Business Studies', 'Accountancy'],
  'Arts and Humanities': ['History', 'Geography', 'Psychology', 'Sociology', 'Economics'],
}
export function profileSubjects(rows, profile) {
  const level = educationLevel(profile.level)
  const sem = semesterOf(profile.level)
  const year = yearOfLevel(profile.level)
  const branch = profile.course.trim().toLowerCase()
  return rows.filter((c) => {
    if (
      c.institution.toLowerCase() !==
        (profile.university || profile.institution).trim().toLowerCase() ||
      educationLevel(c.level) !== level
    )
      return false
    if (usesSemester(level)) {
      if (year ? yearOfLevel(c.level) !== year : !sem || semesterOf(c.level) !== sem) return false
    }
    if (c.branch)
      return (
        c.branch.toLowerCase() === branch ||
        (branch === 'extc' && c.branch === 'Electronics and Telecommunication Engineering')
      )
    if (c.course.startsWith('EXTC ·'))
      return (
        branch === 'extc' ||
        branch.startsWith('extc ·') ||
        branch === 'electronics and telecommunication engineering'
      )
    return c.course.toLowerCase() === branch || streams[profile.course]?.includes(c.course)
  })
}

export function discoveryRecord(institute, profile) {
  if (!institute) return null
  const sem = semesterOf(profile.level)
  const level = educationLevel(profile.level)
  const year = yearOfLevel(profile.level)
  if (usesSemester(level) && !sem && !year) return null
  const period = year ? 'Year '+year : sem ? 'Semester ' + sem : level.startsWith('Standard ') ? level : ''
  return {
    id: institute.id,
    institution: institute.name,
    course: profile.course,
    period,
    title: [institute.host, period, profile.course].filter(Boolean).join(' · ') + ' syllabus',
    url: 'https://' + institute.host + '/',
  }
}
