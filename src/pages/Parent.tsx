import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase, fmtTime, fmtDate, sessionHours, exportXlsx } from '../lib'
import Mascot from '../Mascot'

const ST: Record<string, string> = { present: '到课', leave: '请假', absent: '缺席' }
const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export default function Parent() {
  const { token } = useParams()
  const [d, setD] = useState<any>(undefined)
  useEffect(() => { supabase.rpc('parent_view', { p_token: token }).then(({ data }) => setD(data ?? null)) }, [token])
  if (d === undefined) return <div className="pv"><p className="muted" style={{ textAlign: 'center', marginTop: 80 }}>加载中…</p></div>
  if (d === null) return <div className="pv"><div className="card" style={{ textAlign: 'center', marginTop: 60 }}><h2>链接无效或已失效</h2><p className="muted">请联系老师获取新的链接。</p></div></div>

  const sessions: any[] = d.sessions
  const attended = sessions.filter((s) => s.status === 'present')
  const totalHours = attended.reduce((n, s) => n + sessionHours(s), 0)

  const exportExcel = () =>
    exportXlsx(`${d.name}-上课记录.xlsx`, '上课记录',
      ['日期', '星期', '开始', '结束', '课时', '课程', '出勤', '知识点', '本节内容', '作业'],
      [...sessions].reverse().map((s) => [fmtDate(s.start_at), '周' + WEEK[new Date(s.start_at).getDay()], fmtTime(s.start_at), fmtTime(s.end_at),
        sessionHours(s), s.course, ST[s.status], (s.topics ?? []).join('、'), s.content ?? '', s.homework ?? '']),
      [12, 7, 8, 8, 7, 20, 7, 28, 36, 36])

  const bal = (v: number) => v < 0 ? <span className="neg">欠 {-v}</span> : <>{v}</>

  return (
    <div className="pv">
      <div className="pv-hero">
        <div><div className="pv-sub">学习记录</div><h1>{d.name}</h1></div>
        <Mascot />
      </div>

      <div className="pv-stats">
        <div className="pv-stat"><span>班课剩余课时</span><b>{bal(d.balance.class)}</b></div>
        <div className="pv-stat"><span>一对一剩余课时</span><b>{bal(d.balance.one_on_one)}</b></div>
        <div className="pv-stat"><span>累计到课</span><b>{attended.length}<small> 次 / {Math.round(totalHours * 100) / 100} 课时</small></b></div>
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
