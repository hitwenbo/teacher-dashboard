import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, fmtTime, fmtDate, typeName, sessionHours } from '../lib'
import { loadBalances } from '../data'
import Mascot from '../Mascot'

export default function Home() {
  const [sessions, setSessions] = useState<any[]>([])
  const [expiring, setExpiring] = useState<{ student: string; type: string; remaining: number; date: string }[]>([])
  const [hw, setHw] = useState<any[]>([])
  const [progress, setProgress] = useState<{ id: string; name: string; done: number; total: number; students: number }[]>([])
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [monthDays, setMonthDays] = useState<Set<string>>(new Set())

  useEffect(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const end = new Date(start); end.setDate(end.getDate() + 2)
    supabase.from('sessions').select('*,courses(name,type,course_students(students(name)))')
      .gte('start_at', start.toISOString()).lt('start_at', end.toISOString()).neq('status', 'cancelled').order('start_at')
      .then(({ data }) => setSessions(data ?? []))
    supabase.from('sessions').select('*,courses(name)').eq('status', 'done').eq('homework_checked', false).neq('homework', '').order('start_at')
      .then(({ data }) => setHw(data ?? []))
    supabase.from('courses').select('id,name,course_students(student_id),sessions(status)').order('created_at').then(({ data }) =>
      setProgress((data ?? []).map((c: any) => {
        const ss = (c.sessions ?? []).filter((x: any) => x.status !== 'cancelled')
        return { id: c.id, name: c.name, done: ss.filter((x: any) => x.status === 'done').length, total: ss.length, students: c.course_students?.length ?? 0 }
      })))
    ;(async () => {
      const [{ balances }, st] = await Promise.all([loadBalances(), supabase.from('students').select('id,name')])
      const names = new Map((st.data ?? []).map((s: any) => [s.id, s.name]))
      const limit = new Date(); limit.setDate(limit.getDate() + 14)
      const lim = fmtDate(limit.toISOString())
      const out: typeof expiring = []
      Object.entries(balances).forEach(([sid, b]) =>
        (['class', 'one_on_one'] as const).forEach((t) =>
          b[t].batches.forEach((x) => {
            if (x.pkg.expires_on && x.remaining > 0 && x.pkg.expires_on <= lim)
              out.push({ student: names.get(sid) ?? '', type: typeName(t), remaining: x.remaining, date: x.pkg.expires_on })
          })))
      setExpiring(out.sort((a, b) => a.date.localeCompare(b.date)))
    })()
  }, [])

  useEffect(() => {
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1)
    supabase.from('sessions').select('start_at').gte('start_at', month.toISOString()).lt('start_at', next.toISOString()).neq('status', 'cancelled')
      .then(({ data }) => setMonthDays(new Set((data ?? []).map((s: any) => fmtDate(s.start_at)))))
  }, [month])

  const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return fmtDate(d.toISOString()) }
  const todayStr = day(0)

  const renderDay = (label: string, date: string) => (
    <>
      <h3>{label} <span className="muted">{date}</span></h3>
      {sessions.filter((s) => fmtDate(s.start_at) === date).map((s) => (
        <Link key={s.id} to={`/session/${s.id}`} className="lesson">
          <span className="t">{fmtTime(s.start_at)}–{fmtTime(s.end_at)}</span>
          <div>
            <b>{s.courses?.name}</b> <span className="tag">{typeName(s.courses?.type)}</span>
            <div className="muted">{(s.courses?.course_students ?? []).map((c: any) => c.students?.name).join('、') || '(暂无学生)'} · {sessionHours(s)} 课时</div>
          </div>
          <span className={'go ' + (s.status === 'done' ? 'done' : '')}>{s.status === 'done' ? '已完成 ✓' : '去打卡'}</span>
        </Link>
      ))}
      {!sessions.some((s) => fmtDate(s.start_at) === date) && <p className="muted">没有课程</p>}
    </>
  )

  // 日历
  const first = month.getDay() === 0 ? 6 : month.getDay() - 1
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)]
  const key = (d: number) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const todoCount = hw.length + expiring.length
  const hour = new Date().getHours()

  return (
    <div className="dash">
      <div>
        <div className="banner">
          <div>
            <h2>{hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'},老师!</h2>
            <p>今天有 {sessions.filter((s) => fmtDate(s.start_at) === todayStr).length} 节课,{todoCount ? `还有 ${todoCount} 项待办提醒。` : '没有待办提醒。'}</p>
          </div>
          <Mascot />
        </div>
        <div className="card">{renderDay('今天', day(0))}{renderDay('明天', day(1))}</div>
        <div className="card">
          <h3>课程进度 <span className="muted">已完成课次 / 总课次</span></h3>
          <div className="rings">
            {progress.map((p) => (
              <div key={p.id} className="ringcard">
                <div><b>{p.name}</b><div className="muted">{p.students} 位学生 · {p.done}/{p.total} 节</div></div>
                <div className="ring" style={{ ['--p' as any]: p.total ? Math.round((p.done / p.total) * 100) : 0 }}>{p.total ? Math.round((p.done / p.total) * 100) : 0}%</div>
              </div>))}
            {!progress.length && <p className="muted">还没有课程</p>}
          </div>
        </div>
      </div>

      <div>
        <div className="card">
          <div className="cal-head">
            <b>{month.getFullYear()}年{month.getMonth() + 1}月</b>
            <span><button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>{' '}
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button></span>
          </div>
          <div className="cal">
            {['一', '二', '三', '四', '五', '六', '日'].map((w) => <div key={w} className="w">{w}</div>)}
            {cells.map((d, i) => d === null ? <div key={i} /> :
              <div key={i} className={'d ' + (key(d) === todayStr ? 'today' : monthDays.has(key(d)) ? 'has' : '')}>{d}</div>)}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>蓝色底的日子有课</p>
        </div>
        <div className="card">
          <h3>待办提醒</h3>
          {hw.map((s) => (
            <Link key={s.id} to={`/session/${s.id}`} className="todo">
              <span className="ic">📝</span><span>检查作业:{s.courses?.name}<div className="muted">{fmtDate(s.start_at)} 布置:{s.homework.slice(0, 24)}</div></span>
            </Link>))}
          {expiring.map((e, i) => (
            <div key={i} className="todo">
              <span className="ic">⏰</span><span>{e.student} 的{e.type}课时包将到期<div className="muted">还剩 {e.remaining} 课时 · {e.date} 到期</div></span>
            </div>))}
          {!todoCount && <p className="muted">暂无待办</p>}
        </div>
      </div>
    </div>
  )
}
