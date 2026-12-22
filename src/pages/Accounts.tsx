import { useEffect, useState } from 'react'
import { supabase, type Student } from '../lib'

interface Account { user_id: string; username: string; role: 'admin' | 'parent'; student_ids: string[] }

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    // 服务端返回的错误信息在 response 里
    let msg = error.message
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error } catch { /* 忽略 */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export default function Accounts({ selfId }: { selfId: string }) {
  const [list, setList] = useState<Account[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [err, setErr] = useState('')
  const [form, setForm] = useState({ username: '', password: '', role: 'parent' as 'admin' | 'parent', student_ids: [] as string[] })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setErr('')
    try { setList((await call({ action: 'list' })).accounts) }
    catch (e: any) { setErr('加载账号失败:' + e.message + '(如果提示函数不存在,请先部署 admin-users 函数)') }
    const { data } = await supabase.from('students').select('*').order('name')
    setStudents((data ?? []) as Student[])
  }
  useEffect(() => { load() }, [])

  const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? '(已删除)'
  const run = async (body: Record<string, unknown>, done?: () => void) => {
    setBusy(true)
    try { await call(body); done?.(); await load() } catch (e: any) { alert(e.message) } finally { setBusy(false) }
  }

  const create = () => {
    if (!form.username.trim() || !form.password) return alert('请填写用户名和密码')
    run({ action: 'create', ...form }, () => setForm({ ...form, username: '', password: '', student_ids: [] }))
  }
  const resetPw = (a: Account) => {
    const pw = prompt(`为 ${a.username} 设置新密码(至少 6 位)`)
    if (pw) run({ action: 'reset_password', user_id: a.user_id, password: pw }, () => alert('密码已修改'))
  }
  const del = (a: Account) => { if (confirm(`删除账号 ${a.username}?该账号将无法再登录。`)) run({ action: 'delete', user_id: a.user_id }) }
  const toggleStudent = (a: Account, sid: string) => {
    const ids = a.student_ids.includes(sid) ? a.student_ids.filter((x) => x !== sid) : [...a.student_ids, sid]
    if (!ids.length) return alert('家长账号至少要关联一个学生')
    run({ action: 'set_students', user_id: a.user_id, student_ids: ids })
  }

  return (
    <>
      <h1>账号管理</h1>
      <p className="muted">管理员拥有全部权限。家长账号只能查看自己关联孩子的上课记录、课程进度、课时余额和缴费记录(不含金额)。</p>
      {err && <div className="card"><p className="err">{err}</p></div>}

      <div className="card">
        <h3>新建账号</h3>
        <div className="row">
          <input placeholder="用户名(字母数字,3位以上)" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <input placeholder="初始密码(6位以上)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'parent' })}>
            <option value="parent">家长(只读)</option><option value="admin">管理员(全部权限)</option>
          </select>
        </div>
        {form.role === 'parent' && (
          <div style={{ marginTop: 10 }}>
            <span className="muted">关联的学生(可多选,比如兄弟姐妹):</span>
            <div className="row" style={{ marginTop: 6 }}>
              {students.map((s) => (
                <button key={s.id} className={form.student_ids.includes(s.id) ? 'primary' : ''}
                  onClick={() => setForm({ ...form, student_ids: form.student_ids.includes(s.id) ? form.student_ids.filter((x) => x !== s.id) : [...form.student_ids, s.id] })}>{s.name}</button>))}
              {!students.length && <span className="muted">请先在“学生”页添加学生</span>}
            </div>
          </div>)}
        <div style={{ marginTop: 12 }}><button className="primary" disabled={busy} onClick={create}>创建账号</button></div>
      </div>

      <div className="card">
        <h3>已有账号</h3>
        {list.map((a) => (
          <div key={a.user_id} className="list-item" style={{ cursor: 'default', alignItems: 'flex-start' }}>
            <div>
              <b>{a.username}</b> <span className={'tag ' + (a.role === 'admin' ? 'ok' : '')}>{a.role === 'admin' ? '管理员' : '家长'}</span>
              {a.user_id === selfId && <span className="tag">当前登录</span>}
              {a.role === 'parent' && (
                <div className="row" style={{ marginTop: 6 }}>
                  {students.map((s) => (
                    <button key={s.id} className={'small ' + (a.student_ids.includes(s.id) ? 'primary' : '')} onClick={() => toggleStudent(a, s.id)}>{s.name}</button>))}
                </div>)}
              {a.role === 'parent' && <div className="muted">关联:{a.student_ids.map(nameOf).join('、') || '无'}</div>}
            </div>
            <div className="row">
              <button className="small" onClick={() => resetPw(a)}>改密码</button>
              {a.user_id !== selfId && <button className="small danger" onClick={() => del(a)}>删除</button>}
            </div>
          </div>))}
        {!list.length && !err && <p className="muted">加载中…</p>}
      </div>
    </>
  )
}
