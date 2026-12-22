import { useEffect, useState } from 'react'
import { supabase, fmtTime, fmtDate, fmtDT, sessionHours, exportXlsx, typeName, APP_TITLE } from '../lib'
import Mascot from '../Mascot'

const ST: Record<string, string> = { present: '到课', leave: '请假', absent: '缺席' }
const WEEK = ['日', '一', '二', '三', '四', '五', '六']

/** 家长端:只读。数据来自数据库函数 parent_overview(),只包含自己孩子的信息,没有金额和单价。 */
export default function ParentPortal() {
  const [list, setList] = useState<any[] | null>(null)
  const [err, setErr] = useState('')
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    supabase.rpc('parent_overview').then(({ data, error }) => {
      if (error) setErr(error.message); else setList(data ?? [])
    })
  }, [])

  const bar = (
    <div className="pv-top">
      <b>{APP_TITLE}</b>
      <button onClick={() => supabase.auth.signOut()}>退出登录</button>
    </div>
  )
  if (err) return <div className="pv">{bar}<div className="card"><p className="err">加载失败:{err}</p></div></div>
  if (!list) return <div className="pv">{bar}<p className="muted" style={{ textAlign: 'center', marginTop: 60 }}>加载中…</p></div>
  if (!list.length) return <div className="pv">{bar}<div className="card"><h3>还没有关联的学生</h3><p className="muted">请联系老师为你的账号关联孩子。</p></div></div>

  const d = list[Math.min(idx, list.length - 1)]
  const sessions: any[] = d.sessions
  const attended = sessions.filter((s) => s.status === 'present')
  const totalHours = Math.round(attended.reduce((n, s) => n + sessionHours(s), 0) * 100) / 100
  const bal = (v: number) => (v < 0 ? <span className="neg">欠 {-v}</span> : <>{v}</>)

  const exportExcel = () =>
    exportXlsx(`${d.name}-上课记录.xlsx`, '上课记录',
      ['日期', '星期', '开始', '结束', '课时', '课程', '出勤', '知识点', '本节内容', '作业'],
      [...sessions].reverse().map((s) => [fmtDate(s.start_at), '周' + WEEK[new Date(s.start_at).getDay()], fmtTime(s.start_at), fmtTime(s.end_at),
        sessionHours(s), s.course, ST[s.status], (s.topics ?? []).join('、'), s.content ?? '', s.homework ?? '']),
      [12, 7, 8, 8, 7, 20, 7, 28, 36, 36])

  return (
    <div className="pv">
      {bar}
      <div className="pv-hero">
        <div><div className="pv-sub">学习记录</div><h1>{d.name}</h1>{d.grade && <div className="pv-sub">{d.grade}</div>}</div>
        <Mascot />
      </div>
      {list.length > 1 && (
        <div className="row" style={{ marginTop: 12 }}>
          {list.map((s, i) => <button key={s.student_id} className={i === idx ? 'primary' : ''} onClick={() => setIdx(i)}>{s.name}</button>)}
        </div>
      )}

      <div className="pv-stats">
        <div className="pv-stat"><span>班课剩余课时</span><b>{bal(d.balance.class)}</b></div>
        <div className="pv-stat"><span>一对一剩余课时</span><b>{bal(d.balance.one_on_one)}</b></div>
        <div className="pv-stat"><span>累计到课</span><b>{attended.length}<small> 次 / {totalHours} 课时</small></b></div>
      </div>

      <h3 style={{ margin: '22px 4px 8px' }}>课程进度</h3>
      <div className="rings">
        {d.courses.map((c: any, i: number) => {
          const pct = c.total ? Math.round((c.done / c.total) * 100) : 0
          return (
            <div key={i} className="ringcard">
              <div><b>{c.name}</b> <span className="tag">{typeName(c.type)}</span>
                <div className="muted">已上 {c.done} / 共 {c.total} 节</div>
                {c.upcoming?.length > 0 && <div className="muted">下次课:{fmtDT(c.upcoming[0].start_at)}</div>}</div>
              <div className="ring" style={{ ['--p' as any]: pct }}>{pct}%</div>
            </div>)
        })}
        {!d.courses.length && <p className="muted">暂无课程</p>}
      </div>

      <h3 style={{ margin: '22px 4px 8px' }}>缴费记录</h3>
      <div className="card" style={{ margin: 0 }}>
        <table>
          <thead><tr><th>缴费日期</th><th>类型</th><th>课时</th><th>有效期至</th></tr></thead>
          <tbody>
            {d.packages.map((p: any, i: number) => (
              <tr key={i}><td>{p.paid_on}</td><td>{typeName(p.type)}</td><td>{p.hours}</td><td>{p.expires_on ?? '长期有效'}</td></tr>))}
          </tbody>
        </table>
        {!d.packages.length && <p className="muted">暂无缴费记录</p>}
      </div>

      <div className="row between" style={{ margin: '22px 4px 8px' }}>
        <h3 style={{ margin: 0 }}>上课记录</h3>
        <button className="primary" onClick={exportExcel} disabled={!sessions.length}>⬇ 导出 Excel</button>
      </div>
      {sessions.map((s, i) => {
        const dt = new Date(s.start_at)
        return (
          <div className="pv-lesson" key={i}>
            <div className="pv-date"><b>{dt.getDate()}</b><span>{dt.getMonth() + 1}月 周{WEEK[dt.getDay()]}</span></div>
            <div className="pv-body">
              <div className="row between">
                <b>{s.course}</b>
                <span className={'tag ' + (s.status === 'present' ? 'ok' : s.status === 'leave' ? '' : 'warn')}>{ST[s.status]}</span>
              </div>
              <div className="muted">{fmtTime(s.start_at)}–{fmtTime(s.end_at)} · {sessionHours(s)} 课时</div>
              {s.topics?.length > 0 && <div className="pv-line"><i>知识点</i>{s.topics.map((t: string) => <span key={t} className="tag">{t}</span>)}</div>}
              {s.content && <div className="pv-line"><i>内容</i><span>{s.content}</span></div>}
              {s.homework && <div className="pv-line hw"><i>作业</i><span>{s.homework}</span></div>}
            </div>
          </div>
        )
      })}
      {!sessions.length && <p className="muted" style={{ textAlign: 'center' }}>暂无上课记录</p>}
    </div>
  )
}
