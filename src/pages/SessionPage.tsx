import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase, fmtDT, sessionHours, typeName, buildTree, type TreeNode, type Session, type Student, type Attendance, type Material } from '../lib'

function flatten(tree: TreeNode[], depth = 0): { id: string; title: string; depth: number }[] {
  return tree.flatMap((t) => [{ id: t.id, title: t.title, depth }, ...flatten(t.children, depth + 1)])
}
const ST = { present: '到课', leave: '请假', absent: '缺席' } as const

export default function SessionPage() {
  const { id } = useParams()
  const [s, setS] = useState<Session | null>(null)
  const [course, setCourse] = useState<any>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [att, setAtt] = useState<Record<string, Attendance>>({})
  const [prev, setPrev] = useState<{ s: Session; att: Record<string, Attendance> } | null>(null)
  const [nodes, setNodes] = useState<{ id: string; title: string; depth: number }[]>([])
  const [mats, setMats] = useState<Material[]>([])
  const [selNodes, setSelNodes] = useState<string[]>([])
  const [selMats, setSelMats] = useState<string[]>([])
  const [content, setContent] = useState('')
  const [homework, setHomework] = useState('')

  const load = async () => {
    const { data: ss } = await supabase.from('sessions').select('*,courses(*)').eq('id', id).single()
    if (!ss) return
    setS(ss as Session); setCourse((ss as any).courses); setContent(ss.content); setHomework(ss.homework)
    const [m, a, n, sn, ma, sm, pv] = await Promise.all([
      supabase.from('course_students').select('students(*)').eq('course_id', ss.course_id),
      supabase.from('attendance').select('*').eq('session_id', id),
      supabase.from('knowledge_nodes').select('*'),
      supabase.from('session_nodes').select('node_id').eq('session_id', id),
      supabase.from('materials').select('*').order('title'),
      supabase.from('session_materials').select('material_id').eq('session_id', id),
      supabase.from('sessions').select('*').eq('course_id', ss.course_id).eq('status', 'done').neq('homework', '')
        .lt('start_at', ss.start_at).order('start_at', { ascending: false }).limit(1),
    ])
    setStudents((m.data ?? []).map((x: any) => x.students).filter(Boolean))
    setAtt(Object.fromEntries((a.data ?? []).map((x: any) => [x.student_id, x])))
    setNodes(flatten(buildTree((n.data ?? []) as any)))
    setSelNodes((sn.data ?? []).map((x: any) => x.node_id))
    setMats((ma.data ?? []) as Material[]); setSelMats((sm.data ?? []).map((x: any) => x.material_id))
    const p = (pv.data ?? [])[0] as Session | undefined
    if (p) {
      const { data: pa } = await supabase.from('attendance').select('*').eq('session_id', p.id)
      setPrev({ s: p, att: Object.fromEntries((pa ?? []).map((x: any) => [x.student_id, x])) })
    } else setPrev(null)
  }
  useEffect(() => { load() }, [id])
  if (!s) return <p>加载中…</p>

  const hours = sessionHours(s)
  const mark = async (sid: string, status: Attendance['status']) => {
    const row = { session_id: s.id, student_id: sid, status, hours: status === 'present' ? hours : 0, homework_status: att[sid]?.homework_status ?? '' }
    setAtt({ ...att, [sid]: row })
    const { error } = await supabase.from('attendance').upsert(row)
    if (error) { alert(error.message); load() }
  }
  const setHw = async (sid: string, status: string) => {
    if (!prev) return
    const old = prev.att[sid]
    const row = { session_id: prev.s.id, student_id: sid, status: old?.status ?? 'absent', hours: old?.hours ?? 0, homework_status: status }
    setPrev({ ...prev, att: { ...prev.att, [sid]: row as Attendance } })
    await supabase.from('attendance').upsert(row)
  }
  const finishHwCheck = async () => {
    if (!prev) return
    await supabase.from('sessions').update({ homework_checked: true }).eq('id', prev.s.id); load()
  }
  const toggle = (arr: string[], set: (a: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  const save = async (status: Session['status']) => {
    const { error } = await supabase.from('sessions').update({ content, homework, status, homework_checked: homework.trim() ? s.homework_checked && homework === s.homework : false }).eq('id', s.id)
    if (error) return alert(error.message)
    await supabase.from('session_nodes').delete().eq('session_id', s.id)
    if (selNodes.length) await supabase.from('session_nodes').insert(selNodes.map((node_id) => ({ session_id: s.id, node_id })))
    await supabase.from('session_materials').delete().eq('session_id', s.id)
    if (selMats.length) await supabase.from('session_materials').insert(selMats.map((material_id) => ({ session_id: s.id, material_id })))
    if (status === 'done') {
      // 以当前课时长度重算到课学生扣除的课时,未打卡的学生不处理
      await supabase.from('attendance').update({ hours }).eq('session_id', s.id).eq('status', 'present')
    }
    await load(); alert(status === 'done' ? '已保存,本节课标记为完成' : '已保存')
  }

  return (
    <>
      <Link to="/courses">← 返回课程</Link>
      <h1>{course?.name} <span className="tag">{typeName(course?.type)}</span></h1>
      <p className="muted">{fmtDT(s.start_at)} – {fmtDT(s.end_at).split(' ')[1]} · {hours} 课时 · {s.status === 'done' ? '已完成' : s.status === 'cancelled' ? '已停课' : '未完成'}</p>

      {prev && !prev.s.homework_checked && (
        <div className="card" style={{ background: '#fffbe6' }}>
          <h3>检查上次作业({fmtDT(prev.s.start_at)} 布置)</h3>
          <p>{prev.s.homework}</p>
          {students.map((st) => (
            <div key={st.id} className="row" style={{ margin: '6px 0' }}>
              <b style={{ width: 80 }}>{st.name}</b>
              {[['done', '完成'], ['partial', '部分'], ['undone', '未完成']].map(([k, label]) => (
                <button key={k} className={prev.att[st.id]?.homework_status === k ? 'primary' : ''} onClick={() => setHw(st.id, k)}>{label}</button>))}
            </div>))}
          <button onClick={finishHwCheck}>检查完毕</button>
        </div>
      )}

      <div className="card">
        <h3>学生打卡(到课才扣课时)</h3>
        {students.map((st) => {
          const cur = att[st.id]?.status
          return (
            <div key={st.id} style={{ margin: '10px 0' }}>
              <b style={{ fontSize: 20 }}>{st.name}</b>
              <div className="big-btns">{(Object.keys(ST) as (keyof typeof ST)[]).map((k) => (
                <button key={k} className={cur === k ? 'on-' + k : ''} onClick={() => mark(st.id, k)}>{ST[k]}</button>))}</div>
            </div>)
        })}
        {!students.length && <p className="muted">这门课还没有学生,请先到课程页添加。</p>}
      </div>

      <div className="card">
        <h3>本节课内容</h3>
        <textarea placeholder="讲了什么(家长可见)" value={content} onChange={(e) => setContent(e.target.value)} />
        <details><summary>关联知识点(已选 {selNodes.length})</summary>
          {nodes.map((n) => <label key={n.id} style={{ display: 'block', paddingLeft: n.depth * 18 }}>
            <input type="checkbox" checked={selNodes.includes(n.id)} onChange={() => toggle(selNodes, setSelNodes, n.id)} /> {n.title}</label>)}
          {!nodes.length && <p className="muted">还没有知识点,请先到“知识点”页导入大纲</p>}
        </details>
        <details><summary>关联讲义/习题(已选 {selMats.length})</summary>
          {mats.map((m) => <label key={m.id} style={{ display: 'block' }}>
            <input type="checkbox" checked={selMats.includes(m.id)} onChange={() => toggle(selMats, setSelMats, m.id)} /> {m.title} <span className="tag">{{ handout: '讲义', exercise: '习题', courseware: '课件' }[m.kind]}</span></label>)}
        </details>
        <h3>布置作业</h3>
        <textarea placeholder="作业内容(家长可见,下次课提醒你检查)" value={homework} onChange={(e) => setHomework(e.target.value)} />
        <div className="row">
          <button onClick={() => save(s.status)}>仅保存</button>
          <button className="primary" onClick={() => save('done')}>保存并标记本节课完成</button>
        </div>
      </div>
    </>
  )
}
