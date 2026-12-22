import React from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import type { Session as AuthSession } from '@supabase/supabase-js'
import { supabase, configured } from './lib'
import Home from './pages/Home'
import Students from './pages/Students'
import Courses from './pages/Courses'
import SessionPage from './pages/SessionPage'
import Knowledge from './pages/Knowledge'
import Materials from './pages/Materials'
import Toolbox from './pages/Toolbox'
import Parent from './pages/Parent'
import './styles.css'

function Login() {
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [err, setErr] = React.useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setErr('登录失败:邮箱或密码不正确')
  }
  return (
    <form className="card login" onSubmit={submit}>
      <h2>教师工作台</h2>
      <input placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input placeholder="密码" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {err && <p className="err">{err}</p>}
      <button className="primary">登录</button>
    </form>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const loc = useLocation()
  const fullscreen = loc.pathname.startsWith('/toolbox/play')
  if (fullscreen) return <>{children}</>
  const items: [string, string, string][] = [
    ['/', '🏠', '首页'], ['/students', '🧑‍🎓', '学生'], ['/courses', '📅', '课程'],
    ['/knowledge', '🌳', '知识点'], ['/materials', '📚', '讲义库'], ['/toolbox', '🎮', '百宝箱'],
  ]
  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><i>📘</i><span>教师工作台</span></div>
        {items.map(([to, ic, tx]) => (
          <NavLink key={to} to={to} end={to === '/'}><span className="ic">{ic}</span><span className="tx">{tx}</span></NavLink>
        ))}
        <div className="spacer" />
        <button className="logout" onClick={() => supabase.auth.signOut()}><span className="ic">🚪</span><span className="tx">退出</span></button>
      </aside>
      <div className="content">{children}</div>
    </div>
  )
}

function App() {
  const [auth, setAuth] = React.useState<AuthSession | null>(null)
  const [ready, setReady] = React.useState(false)
  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setAuth(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <HashRouter>
      <Routes>
        <Route path="/p/:token" element={<Parent />} />
        <Route
          path="*"
          element={
            !configured ? (
              <div className="card login"><h2>尚未配置</h2><p>请按说明创建 .env 文件,填入 Supabase 的地址和密钥。</p></div>
            ) : !ready ? null : !auth ? (
              <Login />
            ) : (
              <Shell>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/students" element={<Students />} />
                  <Route path="/courses" element={<Courses />} />
                  <Route path="/session/:id" element={<SessionPage />} />
                  <Route path="/knowledge" element={<Knowledge />} />
                  <Route path="/materials" element={<Materials />} />
                  <Route path="/toolbox/*" element={<Toolbox />} />
                  <Route path="*" element={<Navigate to="/" />} />
                </Routes>
              </Shell>
            )
          }
        />
      </Routes>
    </HashRouter>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
