import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, typeName, fmtDT, fmtDate, sessionHours, type Course, type Student, type Session, type CourseType } from '../lib'

const toISO = (date: string, time: string, addDays = 0) => {
  const d = new Date(`${date}T${time}:00`)
  d.setDate(d.getDate() + addDays)
  return d.toISOString()
}

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([])
  const [sel, setSel] = useState<Course | null>(null)
  const [form, setForm] = useState({ name: '', type: 'class' as CourseType, unit_price: '' })

  const load = async () => {
    const { data } = await supabase.from('courses').select('*').order('created_at')
    setCourses((data ?? []) as Course[])
  }
  useEffect(() => { load() }, [])
  const add = async () => {
    if (!form.name.trim()) return alert('请填写课程名称')
    const { error } = await supabase.from('courses').insert({ name: form.name, type: form.type, unit_price: Number(form.unit_price || 0) })
    if (error) return alert(error.message)
    setForm({ ...form, name: '', unit_price: '' }); load()
  }

  return (
    <>
      <h1>课程</h1>
      <div className="card row">
        <input placeholder="课程名称,如 五年级高思周六班" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ flex: 1, minWidth: 220 }} />
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CourseType })}><option value="class">班课</option><option value="one_on_one">一对一</option></select>
        <input style={{ width: 120 }} placeholder="每课时单价" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
        <button className="primary" onClick={add}>+ 新建课程</button>
      </div>
      <div className="card">
        {courses.map((c) => (
          <div key={c.id} className="list-item" onClick={() => setSel(c)}>
            <b>{c.name}</b><span><span className="tag">{typeName(c.type)}</span><span className="tag">¥{c.unit_price}/课时</span></span>
          </div>
        ))}
        {!courses.length && <p className="muted">还没有课程</p>}
      </div>
      {sel && <CourseDetail key={sel.id} course={sel} onClose={() => setSel(null)} onDeleted={() => { setSel(null); load() }} onChanged={load} />}
    </>
  )
}

function CourseDetail({ course, onClose, onDeleted, onChanged }: { course: Course; onClose: () => void; onDeleted: () => void; onChanged: () => void }) {
  const [students, setStudents] = useState<Student[]>([])
  const [members, setMembers] = useState<string[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [price, setPrice] = useState(String(course.unit_price))
  const today = fmtDate(new Date().toISOString())
  const [sch, setSch] = useState({ date: today, start: '09:00', end: '11:00', weeks: '1' })

  const load = async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('students').select('*').order('name'),
      supabase.from('course_students').select('student_id').eq('course_id', course.id),
      supabase.from('sessions').select('*').eq('course_id', course.id).order('start_at'),
    ])
    setStudents((a.data ?? []) as Student[]); setMembers((b.data ?? []).map((x: any) => x.student_id)); setSessions((c.data ?? []) as Session[])
  }
  useEffect(() => { load() }, [])

  const toggle = async (sid: string) => {
    if (members.includes(sid)) await supabase.from('course_students').delete().eq('course_id', course.id).eq('student_id', sid)
    else await supabase.from('course_students').insert({ course_id: course.id, student_id: sid })
    load()
  }
  const generate = async () => {
    const n = Math.max(1, Math.min(60, Number(sch.weeks) || 1))
    if (sch.end <= sch.start) return alert('结束时间必须晚于开始时间')
    const rows = Array.from({ length: n }, (_, i) => ({ course_id: course.id, start_at: toISO(sch.date, sch.start, i * 7), end_at: toISO(sch.date, sch.end, i * 7) }))
    const { error } = await supabase.from('sessions').insert(rows)
    if (error) return alert(error.message)
    load()
  }
  const setStatus = async (s: Session, status: string) => { await supabase.from('sessions').update({ status }).eq('id', s.id); load() }
  const delSession = async (s: Session) => { if (confirm('删除这节课及其打卡记录?已扣课时会退回。')) { await supabase.from('sessions').delete().eq('id', s.id); load() } }
  const reschedule = async (s: Session) => {
    const d = prompt('新的日期 (YYYY-MM-DD)', fmtDate(s.start_at)); if (!d) return
    const st = prompt('开始时间 (HH:MM)', fmtDT(s.start_at).split(' ')[1]); if (!st) return
    const en = prompt('结束时间 (HH:MM)', fmtDT(s.end_at).split(' ')[1]); if (!en) return
    if (en <= st) return alert('结束时间必须晚于开始时间')
    const { error } = await supabase.from('sessions').update({ start_at: toISO(d, st), end_at: toISO(d, en) }).eq('id', s.id)
    if (error) return alert('日期或时间格式不对')
    const h = sessionHours({ start_at: toISO(d, st), end_at: toISO(d, en) })
    await supabase.from('attendance').update({ hours: h }).eq('session_id', s.id).eq('status', 'present')
    load()
  }
  const savePrice = async () => { await supabase.from('courses').update({ unit_price: Number(price || 0) }).eq('id', course.id); onChanged() }
  const delCourse = async () => { if (confirm('删除课程会同时删除所有课节与打卡记录,确定?')) { await supabase.from('courses').delete().eq('id', course.id); onDeleted() } }

  return (
    <div className="card">
      <div className="row between"><h2>{course.name} <span className="tag">{typeName(course.type)}</span></h2><button onClick={onClose}>关闭</button></div>
      <div className="row"><label>每课时单价 <input style={{ width: 100 }} value={price} onChange={(e) => setPrice(e.target.value)} /></label><button onClick={savePrice}>保存单价</button><button className="danger" onClick={delCourse}>删除课程</button></div>

      <h3>学生</h3>
      <div className="row">{students.map((s) => (
        <button key={s.id} className={members.includes(s.id) ? 'primary' : ''} onClick={() => toggle(s.id)}>{s.name}</button>))}
        {!students.length && <span className="muted">请先在“学生”页添加学生</span>}</div>

      <h3>排课</h3>
      <div className="row">
        <label className="muted">第一节日期<input type="date" value={sch.date} onChange={(e) => setSch({ ...sch, date: e.target.value })} /></label>
        <label className="muted">开始<input type="time" value={sch.start} onChange={(e) => setSch({ ...sch, start: e.target.value })} /></label>
        <label className="muted">结束<input type="time" value={sch.end} onChange={(e) => setSch({ ...sch, end: e.target.value })} /></label>
        <label className="muted">每周重复几次<input style={{ width: 70 }} value={sch.weeks} onChange={(e) => setSch({ ...sch, weeks: e.target.value })} /></label>
        <button className="primary" onClick={generate}>生成课程</button>
      </div>
      <p className="muted">填 1 次就是单独加一节临时课或补课;填多次会每周同一时间重复生成。个别周可在下面改时间或停课。</p>

      <table>
        <tbody>{sessions.map((s) => (
          <tr key={s.id} style={{ opacity: s.status === 'cancelled' ? 0.5 : 1 }}>
            <td>{fmtDT(s.start_at)}–{fmtDT(s.end_at).split(' ')[1]}</td><td>{sessionHours(s)} 课时</td>
            <td><span className={'tag ' + (s.status === 'done' ? 'ok' : '')}>{{ planned: '未上', done: '已完成', cancelled: '已停课' }[s.status]}</span></td>
            <td className="row">
              <Link to={`/session/${s.id}`}><button className="small">打卡/记录</button></Link>
              <button className="small" onClick={() => reschedule(s)}>改时间</button>
              {s.status === 'cancelled' ? <button className="small" onClick={() => setStatus(s, 'planned')}>恢复</button> : s.status === 'planned' && <button className="small" onClick={() => setStatus(s, 'cancelled')}>停课</button>}
              <button className="small danger" onClick={() => delSession(s)}>删</button>
            </td></tr>))}</tbody>
      </table>
    </div>
  )
}
