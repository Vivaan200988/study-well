import defaults from '../shared/ai-plans.json' with { type: 'json' }
export function validPlans(input) {
  if (!input) return defaults
  for (const plan of ['free', 'premium']) {
    const t = input[plan]
    if (
      !t ||
      typeof t.advanced !== 'boolean' ||
      ![
        [t.uploadMB, 1, 24],
        [t.sources, 1, 10],
        [t.mockQuestions, 1, 40],
      ].every(([x, min, max]) => Number.isInteger(x) && x >= min && x <= max)
    )
      throw Object.assign(Error('Check the limits for each study plan.'), { aiStatus: 422 })
  }
  return Object.fromEntries(
    ['free', 'premium'].map((k) => [
      k,
      Object.fromEntries(Object.keys(defaults[k]).map((s) => [s, input[k][s]])),
    ]),
  )
}
export async function accountPlan(sql, owner, settings) {
  const paid = !!(await sql(
    "SELECT 1 AS active FROM premium_access WHERE owner=? AND expires>=date('now')",
    owner,
  ).first())
  if (!settings)
    settings = JSON.parse(
      (await sql('SELECT settings FROM ai_settings WHERE id=1').first())?.settings || '{}',
    )
  const tier = paid ? 'premium' : 'free'
  return { tier, ...(settings.plans || defaults)[tier] }
}
