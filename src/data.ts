import { supabase, computeBalance, type Balance, type CourseType, type Pkg } from './lib'

export type Balances = Record<string, Record<CourseType, Balance>>

/** 计算所有学生两类课时包的余额(先进先出)。 */
export async function loadBalances(): Promise<{ balances: Balances; pkgs: Pkg[] }> {
  const [p, a] = await Promise.all([
    supabase.from('packages').select('*'),
    supabase.from('attendance').select('student_id,hours,sessions(courses(type))'),
  ])
  const pkgs = (p.data ?? []) as Pkg[]
  const consumed: Record<string, Record<CourseType, number>> = {}
  for (const r of (a.data ?? []) as any[]) {
    const t: CourseType | undefined = r.sessions?.courses?.type
    if (!t) continue
    consumed[r.student_id] ??= { class: 0, one_on_one: 0 }
    consumed[r.student_id][t] += Number(r.hours)
  }
  const ids = new Set<string>([...pkgs.map((x) => x.student_id), ...Object.keys(consumed)])
  const balances: Balances = {}
  ids.forEach((id) => {
    const c = consumed[id] ?? { class: 0, one_on_one: 0 }
    balances[id] = {
      class: computeBalance(pkgs.filter((x) => x.student_id === id && x.type === 'class'), c.class),
      one_on_one: computeBalance(pkgs.filter((x) => x.student_id === id && x.type === 'one_on_one'), c.one_on_one),
    }
  })
  return { balances, pkgs }
}

export const emptyBalance: Record<CourseType, Balance> = {
  class: { total: 0, batches: [], debt: 0 },
  one_on_one: { total: 0, batches: [], debt: 0 },
}
