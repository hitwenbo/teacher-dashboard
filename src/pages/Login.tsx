import { useState } from 'react'
import { supabase, toEmail, APP_TITLE } from '../lib'
import Mascot from '../Mascot'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) return setErr('请输入用户名和密码')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: toEmail(username), password })
    setBusy(false)
    if (error) setErr('用户名或密码不正确')
  }

  return (
    <div className="login-page">
      <div className="login-art">
        <Mascot />
        <h1>{APP_TITLE}</h1>
        <p>课程、课时、知识点和讲义,一个地方管好</p>
      </div>
      <form className="login-box" onSubmit={submit}>
        <h2>欢迎回来</h2>
        <p className="muted">请登录你的账号</p>
        <label>用户名
          <input autoFocus autoComplete="username" placeholder="请输入用户名" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>密码
          <input type="password" autoComplete="current-password" placeholder="请输入密码" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p className="err">{err}</p>}
        <button className="primary" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        <p className="muted" style={{ textAlign: 'center', margin: 0 }}>没有账号?请联系老师创建</p>
      </form>
    </div>
  )
}
