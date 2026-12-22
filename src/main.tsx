import React from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import type { Session as AuthSession } from '@supabase/supabase-js'
import { supabase, configured, APP_TITLE } from './lib'
import Home from './pages/Home'
import Students from './pages/Students'
import Courses from './pages/Courses'
import SessionPage from './pages/SessionPage'
import Knowledge from './pages/Knowledge'
import Materials from './pages/Materials'
import Toolbox from './pages/Toolbox'
import Login from './pages/Login'
import Accounts from './pages/Accounts'
import ParentPortal from './pages/Parent'
import './styles.css'

function Shell({ children }: { children: React.ReactNode }) {
  const loc = useLocation()
  const fullscreen = loc.pathname.startsWith('/toolbox/play')
  if (fullscreen) return <>{children}</>
  const items: [string, string, string][] = [
    ['/', '🏠', '首页'], ['/students', '🧑‍🎓', '学生'], ['/courses', '📅', '课程'],
    ['/knowledge', '🌳', '知识点'], ['/materials', '📚', '讲义库'], ['/toolbox', '🎮', '百宝箱'],
    ['/accounts', '🔑', '账号'],
  ]
  return (
    <div className="layout">
      <aside className="side">
        <div className="brand"><i>🐧</i><span>{APP_TITLE}</span></div>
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
  // undefined: 查询中; null: 没有角色(账号未授权); 否则为角色
  const [role, setRole] = React.useState<'admin' | 'parent' | null | undefined>(undefined)
  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setAuth(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s))
    return () => data.subscription.unsubscribe()
  }, [])
  React.useEffect(() => {
    if (!auth) { setRole(undefined); return }
    setRole(undefined)
    supabase.from('profiles').select('role').eq('user_id', auth.user.id).maybeSingle()
      .then(({ data }) => setRole((data?.role as 'admin' | 'parent' | undefined) ?? null))
  }, [auth?.user.id])

  return (
    <HashRouter>
      <Routes>
        <Route
          path="*"
          element={
            !configured ? (
              <div className="card login"><h2>尚未配置</h2><p>请按说明创建 .env 文件,填入 Supabase 的地址和密钥。</p></div>
            ) : !ready ? null : !auth ? (
              <Login />
            ) : role === undefined ? (
              <p className="muted" style={{ textAlign: 'center', marginTop: 80 }}>加载中…</p>
            ) : role === null ? (
              <div className="card login"><h2>账号未授权</h2><p className="muted">这个账号没有可用的角色,请联系老师。</p>
                <button onClick={() => supabase.auth.signOut()}>退出登录</button></div>
            ) : role === 'parent' ? (
              <ParentPortal />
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
                  <Route path="/accounts" element={<Accounts selfId={auth.user.id} />} />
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

