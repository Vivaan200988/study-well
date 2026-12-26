// Original worked examples. Each is selected by a subject in the semester syllabus.
const lessons = [
  [
    /mathematics|calculus|algebra/i,
    'Differentiation',
    'A derivative gives the local rate of change. For s(t) = 3t² + 2t metres, find the velocity at 4 seconds.',
    'Differentiate each term: v(t) = 6t + 2. At 4 seconds the velocity is 26 m/s.',
    'Check the units: distance divided by time gives speed.',
  ],
  [
    /physics|mechanics/i,
    'Force and motion',
    'A 2 kg cart accelerates at 3 m/s² along a level track. What net horizontal force acts on it?',
    'Net force equals mass times acceleration: 2 × 3 = 6 N in the direction of acceleration.',
    'Use the net force, including friction if it is given.',
  ],
  [
    /electrical|electronic|circuit/i,
    'Series circuits',
    'Two resistors of 100 and 200 ohms are connected in series to a 6 V supply. Find the current and both voltage drops.',
    'Total resistance is 300 ohms. I = 6/300 = 0.02 A. The drops are 2 V and 4 V.',
    'The two voltage drops must add up to the supply voltage.',
  ],
  [
    /chemistry/i,
    'Solution concentrations',
    'How much solute, in moles, is in 250 mL of a 0.20 mol/L solution?',
    'Convert 250 mL to 0.250 L, then multiply by 0.20 mol/L. The solution contains 0.050 mol.',
    'Convert volume to litres before multiplying.',
  ],
  [
    /python|c programming|computer science|data structure/i,
    'Tracing a loop',
    'A program starts with total = 0 and adds each value in [2, 4, 7]. What are the intermediate totals?',
    'After the first addition the total is 2, then 6, then 13. The final value is 13.',
    'Make one row per iteration and record the state after the update.',
  ],
  [
    /engineering graphics/i,
    'Drawing to scale',
    'A drawing shows a 3 m wall at a scale of 1:50. How long should the wall appear on the page?',
    'Convert 3 m to 3000 mm and divide by 50. Draw a 60 mm line.',
    'Put both lengths in the same unit before applying the ratio.',
  ],
  [
    /economics|commerce|accountancy|business/i,
    'Break-even analysis',
    'A workshop has fixed costs of 6000, charges 80 per item, and spends 50 per item. How many items cover its costs?',
    'Each item contributes 30 toward fixed costs. Selling 6000/30 = 200 items covers the fixed costs.',
    'At break-even, total revenue equals total cost.',
  ],
  [
    /biology/i,
    'Experimental controls',
    'You compare seed germination under two temperatures. Which variables should you control?',
    'Use the same seed variety, sample size, water, light and observation time. Repeat each condition and compare germination proportions.',
    'Change one independent variable at a time.',
  ],
]
export function practiceText(record) {
  const subjects = record.topics || []
  const found = lessons.filter(([pattern]) => pattern.test([record.course, ...subjects].join(' ')))
  return [
    record.institution,
    record.branch || record.course,
    record.level,
    'Semester revision sheet',
    'Syllabus topics',
    ...subjects,
    'Original practice paper',
    ...found.flatMap(([, topic, q], i) => [i + 1 + '. ' + topic, q]),
    ...(subjects.length
      ? ['Recall: list three syllabus topics from memory, then check the topic list.']
      : []),
    'Worked answers',
    ...found.flatMap(([, topic, , answer, tip]) => [topic, answer, tip]),
    'Syllabus source',
    record.url,
  ].join('\n\n')
}
export async function downloadSheet(text, title) {
  const path = '/ocr/documents.mjs'
  const { notesPdf, readingCopy } = await import(path)
  const pdf = /[^\x00-\x7f]/.test(text) ? await readingCopy([text]) : await notesPdf(text)
  const url = URL.createObjectURL(pdf),
    link = document.createElement('a')
  link.href = url
  link.download = title.replace(/[^\p{L}\p{N} -]+/gu, ' ').slice(0, 95) + '.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
