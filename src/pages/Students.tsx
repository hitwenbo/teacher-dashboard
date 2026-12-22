import { useEffect, useState } from 'react'
import { supabase, typeName, type Student, type Pkg, type CourseType, fmtDate, fmtTime, sessionHours, exportXlsx } from '../lib'

const ST: Record<string, string> = { present: '到课', leave: '请假', absent: '缺席' }
const WEEK = ['日', '一', '二', '三', '四', '五', '六']

/** 导出某学生已完成课节的上课记录(发给家长用,不含金额)。 */
async function exportStudentRecord(s: Student, bal: Record<CourseType, { total: number }>) {
  const { data, error } = await supabase.from('attendance')
    .select('status,sessions(start_at,end_at,status,content,homework,courses(name),session_nodes(knowledge_nodes(title)))')
    .eq('student_id', s.id)
  if (error) return alert(error.message)
  const rows = ((data ?? []) as any[]).map((a) => ({ ...a.sessions, att: a.status }))
    .filter((x) => x && x.status === 'done')
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
  if (!rows.length) return alert('该学生还没有已完成的上课记录')
  const body: (string | number)[][] = rows.map((x) => [
    fmtDate(x.start_at), '周' + WEEK[new Date(x.start_at).getDay()], fmtTime(x.start_at), fmtTime(x.end_at),
    sessionHours(x), x.courses?.name ?? '', ST[x.att] ?? '',
    (x.session_nodes ?? []).map((n: any) => n.knowledge_nodes?.title).filter(Boolean).join('、'),
    x.content ?? '', x.homework ?? '',
  ])
  body.push([], ['剩余课时', '', '', '', '', `班课 ${bal.class.total}`, `一对一 ${bal.one_on_one.total}`, '', '', ''])
  await exportXlsx(`${s.name}-上课记录-${fmtDate(new Date().toISOString())}.xlsx`, '上课记录',
    ['日期', '星期', '开始', '结束', '课时', '课程', '出勤', '知识点', '本节内容', '作业'], body,
    [12, 7, 8, 8, 7, 20, 12, 28, 36, 36])
}
import { loadBalances, emptyBalance, type Balances } from '../data'

const blank = { name: '', grade: '', school: '', parent_name: '', parent_contact: '' }

export default function Students() {
  const [list, setList] = useState<Student[]>([])
  const [balances, setBalances] = useState<Balances>({})
  const [pkgs, setPkgs] = useState<Pkg[]>([])
  const [form, setForm] = useState<any>(null)
  const [sel, setSel] = useState<Student | null>(null)

  const load = async () => {
    const { data } = await supabase.from('students').select('*').order('name')
    setList((data ?? []) as Student[])
    const r = await loadBalances()
    setBalances(r.balances); setPkgs(r.pkgs)
  }
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!form.name.trim()) return alert('请填写姓名')
    const { id, share_token, ...rest } = form
    const res = id ? await supabase.from('students').update(rest).eq('id', id) : await supabase.from('students').insert(rest)
    if (res.error) return alert(res.error.message)
    setForm(null); load()
  }
  const remove = async (s: Student) => {
    if (!confirm(`确定删除 ${s.name}?其打卡和课时包记录会一起删除,无法恢复。`)) return
    await supabase.from('students').delete().eq('id', s.id)
    setSel(null); load()
  }

  return (
    <>
      <div className="row between"><h1>学生</h1><button className="primary" onClick={() => setForm({ ...blank })}>+ 添加学生</button></div>
      {form && (
        <div className="card">
          <div className="row">
            {[['name', '姓名'], ['grade', '年级'], ['school', '学校'], ['parent_name', '家长姓名'], ['parent_contact', '家长电话/微信']].map(([k, label]) => (
              <input key={k} placeholder={label} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}><button className="primary" onClick={save}>保存</button><button onClick={() => setForm(null)}>取消</button></div>
        </div>
      )}
      <div className="card">
        {list.map((s) => {
          const b = balances[s.id] ?? emptyBalance
          const debt = b.class.debt > 0 || b.one_on_one.debt > 0
          return (
            <div key={s.id} className={'list-item ' + (debt ? 'debt' : '')} onClick={() => setSel(s)}>
              <div><b>{s.name}</b> <span className="muted">{s.grade} {s.school}</span></div>
              <div>
                {(['class', 'one_on_one'] as CourseType[]).map((t) => (
                  <span key={t} className={'tag ' + (b[t].total < 0 ? 'warn' : '')}>{typeName(t)}:{b[t].total < 0 ? `欠费 ${-b[t].total}` : b[t].total} 课时</span>
                ))}
              </div>
            </div>
          )
        })}
        {!list.length && <p className="muted">还没有学生</p>}
      </div>
      {sel && <Detail key={sel.id} s={sel} pkgs={pkgs.filter((p) => p.student_id === sel.id)} bal={balances[sel.id] ?? emptyBalance}
        onEdit={() => setForm(sel)} onDelete={() => remove(sel)} onChange={load} onClose={() => setSel(null)} />}
    </>
  )
}

function Detail({ s, pkgs, bal, onEdit, onDelete, onChange, onClose }: any) {
  const [p, setP] = useState({ type: 'class' as CourseType, hours: '', unit_price: '', amount: '', paid_on: fmtDate(new Date().toISOString()), expires_on: '', note: '' })
  const amountAuto = p.hours && p.unit_price ? String(Number(p.hours) * Number(p.unit_price)) : ''

  const addPkg = async () => {
    const hours = Number(p.hours)
    if (!(hours > 0)) return alert('请填写课时数')
    const unit = Number(p.unit_price || 0)
    const { error } = await supabase.from('packages').insert({
      student_id: s.id, type: p.type, hours, unit_price: unit, amount: Number(p.amount || amountAuto || 0),
      paid_on: p.paid_on, expires_on: p.expires_on || null, note: p.note,
    })
    if (error) return alert(error.message)
    setP({ ...p, hours: '', amount: '', note: '', expires_on: '' }); onChange()
  }
  const delPkg = async (id: string) => { if (confirm('删除这条缴费记录?')) { await supabase.from('packages').delete().eq('id', id); onChange() } }

  return (
    <div className="card">
      <div className="row between"><h2>{s.name}</h2><button onClick={onClose}>关闭</button></div>
      <p className="muted">{s.grade} {s.school} · 家长:{s.parent_name} {s.parent_contact}</p>
      <div className="row"><button onClick={onEdit}>编辑</button><button className="danger" onClick={onDelete}>删除</button></div>

      <h3>发给家长</h3>
      <div className="row"><button className="primary" onClick={() => exportStudentRecord(s, bal)}>⬇ 导出上课记录 Excel</button>
        <span className="muted">包含日期、时间、出勤、知识点、内容、作业和剩余课时,不含金额</span></div>

      <h3>课时包</h3>
      {(['class', 'one_on_one'] as CourseType[]).map((t) => (
        <p key={t}>{typeName(t)}:剩余 <b>{bal[t].total}</b> 课时
          {bal[t].batches.filter((x: any) => x.remaining > 0).map((x: any) => <span key={x.pkg.id} className="tag">{x.remaining} 课时{x.pkg.expires_on ? ` 到期 ${x.pkg.expires_on}` : ''}</span>)}</p>
      ))}
      <div className="row">
        <select value={p.type} onChange={(e) => setP({ ...p, type: e.target.value as CourseType })}><option value="class">班课</option><option value="one_on_one">一对一</option></select>
        <input style={{ width: 90 }} placeholder="课时数" value={p.hours} onChange={(e) => setP({ ...p, hours: e.target.value })} />
        <input style={{ width: 90 }} placeholder="单价" value={p.unit_price} onChange={(e) => setP({ ...p, unit_price: e.target.value })} />
        <input style={{ width: 110 }} placeholder={amountAuto ? `金额 ${amountAuto}` : '实收金额'} value={p.amount} onChange={(e) => setP({ ...p, amount: e.target.value })} />
        <label className="muted">缴费日<input type="date" value={p.paid_on} onChange={(e) => setP({ ...p, paid_on: e.target.value })} /></label>
        <label className="muted">到期日(可空)<input type="date" value={p.expires_on} onChange={(e) => setP({ ...p, expires_on: e.target.value })} /></label>
        <input placeholder="备注" value={p.note} onChange={(e) => setP({ ...p, note: e.target.value })} />
        <button className="primary" onClick={addPkg}>记录缴费</button>
      </div>
      <table>
        <thead><tr><th>日期</th><th>类型</th><th>课时</th><th>单价</th><th>金额</th><th>到期</th><th>备注</th><th /></tr></thead>
        <tbody>{[...pkgs].sort((a: Pkg, b: Pkg) => b.paid_on.localeCompare(a.paid_on)).map((x: Pkg) => (
          <tr key={x.id}><td>{x.paid_on}</td><td>{typeName(x.type)}</td><td>{x.hours}</td><td>{x.unit_price}</td><td>{x.amount}</td><td>{x.expires_on ?? '—'}</td><td>{x.note}</td>
            <td><button className="small danger" onClick={() => delPkg(x.id)}>删</button></td></tr>))}</tbody>
      </table>
    </div>
  )
}
