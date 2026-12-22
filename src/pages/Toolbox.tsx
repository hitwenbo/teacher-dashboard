import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Routes, Route, useNavigate, useParams, Link } from 'react-router-dom'
import { supabase, download, type Deck } from '../lib'

type Item = { front: string; back: string }
interface GameProps { items: Item[]; exit: () => void }

const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

function Screen({ exit, children, ctrl }: { exit: () => void; children: ReactNode; ctrl: ReactNode }) {
  return <div className="fs"><button className="exit" onClick={exit}>退出</button>{children}<div className="ctrl">{ctrl}</div></div>
}

function Flashcards({ items, exit }: GameProps) {
  const [order, setOrder] = useState(() => shuffle(items)); const [i, setI] = useState(0); const [show, setShow] = useState(false)
  const cur = order[i % order.length]
  const next = () => { setShow(false); if (i + 1 >= order.length) { setOrder(shuffle(items)); setI(0) } else setI(i + 1) }
  return <Screen exit={exit} ctrl={<><button onClick={() => setShow(!show)}>{show ? '隐藏答案' : '显示答案'}</button><button onClick={next}>下一个 ({i + 1}/{order.length})</button></>}>
    <p className="big">{cur.front}</p>{show && <p className="big" style={{ color: '#ffd24d' }}>{cur.back}</p>}</Screen>
}

function Countdown({ items, exit }: GameProps) {
  const [secs, setSecs] = useState(10); const [left, setLeft] = useState(10); const [running, setRunning] = useState(false)
  const [order, setOrder] = useState(() => shuffle(items)); const [i, setI] = useState(0); const [show, setShow] = useState(false)
  const t = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!running) return
    t.current = window.setInterval(() => setLeft((l) => { if (l <= 1) { setRunning(false); setShow(true); return 0 } return l - 1 }), 1000)
    return () => clearInterval(t.current)
  }, [running])
  const start = () => { setShow(false); setLeft(secs); setRunning(true) }
  const next = () => { setRunning(false); setShow(false); setLeft(secs); setI((i + 1) % order.length); if ((i + 1) % order.length === 0) setOrder(shuffle(items)) }
  const cur = order[i]
  return <Screen exit={exit} ctrl={<>
    <select value={secs} onChange={(e) => { setSecs(+e.target.value); setLeft(+e.target.value) }}>{[5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} 秒</option>)}</select>
    <button onClick={start}>开始计时</button><button onClick={() => { setRunning(false); setShow(true) }}>显示答案</button><button onClick={next}>下一题</button></>}>
    <p className="big" style={{ fontSize: 'min(10vw,100px)' }}>{cur.front}</p>
    <p className="big" style={{ color: left <= 3 && running ? '#ff6b6b' : '#fff' }}>{left}</p>
    {show && <p className="big" style={{ color: '#ffd24d', fontSize: 'min(10vw,100px)' }}>{cur.back}</p>}</Screen>
}

function RandomPick({ items, exit }: GameProps) {
  const [cur, setCur] = useState<Item | null>(null); const [spin, setSpin] = useState(false); const [left, setLeft] = useState<Item[]>(items)
  const draw = () => {
    if (spin) return
    const pool = left.length ? left : items
    setSpin(true); let n = 0
    const id = setInterval(() => {
      setCur(pool[Math.floor(Math.random() * pool.length)])
      if (++n >= 12) {
        clearInterval(id); const pick = pool[Math.floor(Math.random() * pool.length)]
        setCur(pick); setLeft(pool.filter((x) => x !== pick)); setSpin(false)
      }
    }, 80)
  }
  return <Screen exit={exit} ctrl={<><button onClick={draw}>抽取</button><button onClick={() => { setLeft(items); setCur(null) }}>重置({left.length} 个未抽)</button></>}>
    <p className="big">{cur ? cur.front : '点“抽取”'}</p>{cur && !spin && cur.back && <p style={{ fontSize: 40 }}>{cur.back}</p>}</Screen>
}

// 玩法注册表:以后新增玩法只需在这里添加一项
const GAMES: { id: string; name: string; desc: string; Comp: (p: GameProps) => ReactNode }[] = [
  { id: 'flash', name: '翻卡片', desc: '依次显示正面,点击显示答案', Comp: Flashcards },
  { id: 'count', name: '限时挑战', desc: '倒计时答题', Comp: Countdown },
  { id: 'pick', name: '随机点名/抽取', desc: '随机抽一项,不重复', Comp: RandomPick },
]

function Play() {
  const { game, deck } = useParams(); const nav = useNavigate()
  const [items, setItems] = useState<Item[] | null>(null)
  useEffect(() => {
    if (deck === 'students') supabase.from('students').select('name').then(({ data }) => setItems((data ?? []).map((s: any) => ({ front: s.name, back: '' }))))
    else supabase.from('decks').select('*').eq('id', deck).single().then(({ data }) => setItems((data as Deck | null)?.items ?? []))
  }, [deck])
  const G = GAMES.find((g) => g.id === game)
  if (!items || !G) return null
  if (!items.length) return <div className="fs"><p>这个题库是空的</p><button onClick={() => nav('/toolbox')}>返回</button></div>
  return <G.Comp items={items} exit={() => nav('/toolbox')} />
}

function parseDeck(text: string): Item[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.split(/\t|,|,/); return { front: m[0].trim(), back: m.slice(1).join(',').trim() }
  })
}

function Library() {
  const [decks, setDecks] = useState<Deck[]>([])
  const [game, setGame] = useState(GAMES[0].id)
  const [name, setName] = useState(''); const [text, setText] = useState('')
  const load = async () => { const { data } = await supabase.from('decks').select('*').order('created_at'); setDecks((data ?? []) as Deck[]) }
  useEffect(() => { load() }, [])
  const add = async () => {
    const items = parseDeck(text)
    if (!name.trim() || !items.length) return alert('请填写题库名称和内容')
    const { error } = await supabase.from('decks').insert({ name, items }); if (error) return alert(error.message)
    setName(''); setText(''); load()
  }
  const del = async (d: Deck) => { if (confirm(`删除「${d.name}」?`)) { await supabase.from('decks').delete().eq('id', d.id); load() } }
  const csv = (d: Deck) => d.items.map((i) => `${i.front},${i.back}`).join('\n')
  return (
    <>
      <h1>百宝箱</h1>
      <div className="card"><h3>选择玩法</h3>
        <div className="grid">{GAMES.map((g) => (
          <button key={g.id} className={game === g.id ? 'primary' : ''} onClick={() => setGame(g.id)}><b>{g.name}</b><div style={{ fontSize: 13 }}>{g.desc}</div></button>))}</div></div>
      <div className="card"><h3>题库 / 内容(点击“开始”投屏使用)</h3>
        <div className="list-item" style={{ cursor: 'default' }}><b>全体学生(点名用)</b><Link to={`/toolbox/play/${game}/students`}><button className="primary">开始</button></Link></div>
        {decks.map((d) => (
          <div key={d.id} className="list-item" style={{ cursor: 'default' }}>
            <span><b>{d.name}</b> <span className="muted">{d.items.length} 条</span></span>
            <span className="row"><Link to={`/toolbox/play/${game}/${d.id}`}><button className="primary">开始</button></Link>
              <button onClick={() => download(`${d.name}.csv`, csv(d), 'text/csv')}>导出</button><button className="danger" onClick={() => del(d)}>删除</button></span>
          </div>))}
      </div>
      <div className="card"><h3>导入新题库</h3>
        <p className="muted">每行一条,“正面,答案”用逗号或 Tab 分隔(没有答案可只写一列)。可直接粘贴,或选择 .csv/.txt 文件。</p>
        <input placeholder="题库名称,如 五年级英语单词" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText((await f.text()).replace(/^\ufeff/, '')); if (!name) setName(f.name.replace(/\.\w+$/, '')) } }} />
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={'apple,苹果\n平行四边形的定义,两组对边分别平行的四边形'} />
        <button className="primary" onClick={add}>保存题库</button></div>
    </>
  )
}

export default function Toolbox() {
  return <Routes><Route path="play/:game/:deck" element={<Play />} /><Route path="*" element={<Library />} /></Routes>
}

