import { useEffect, useMemo, useState } from 'react'
import { supabase, buildTree, treeToMarkdown, parseMarkdown, download, fmtDate, type Node, type TreeNode, type Material, type Course, type Student } from '../lib'

export default function Knowledge() {
  const [nodes, setNodes] = useState<Node[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [scope, setScope] = useState('') // '' | c:<id> | s:<id>
  const [courses, setCourses] = useState<Course[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [usage, setUsage] = useState<any[]>([])
  const [linked, setLinked] = useState<Material[]>([])
  const [allMats, setAllMats] = useState<Material[]>([])
  const [paste, setPaste] = useState('')
  const [showImport, setShowImport] = useState(false)

  const load = async () => {
    const [n, c, s, u, m] = await Promise.all([
      supabase.from('knowledge_nodes').select('*'),
      supabase.from('courses').select('*'),
      supabase.from('students').select('*').order('name'),
      supabase.from('session_nodes').select('node_id,sessions(id,start_at,status,course_id,content,courses(name),attendance(student_id,status))'),
      supabase.from('materials').select('*').order('title'),
    ])
    setNodes((n.data ?? []) as Node[]); setCourses((c.data ?? []) as Course[]); setStudents((s.data ?? []) as Student[])
    setUsage(u.data ?? []); setAllMats((m.data ?? []) as Material[])
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!sel) return setLinked([])
    supabase.from('material_nodes').select('materials(*)').eq('node_id', sel).then(({ data }) => setLinked((data ?? []).map((x: any) => x.materials)))
  }, [sel])

  const tree = useMemo(() => buildTree(nodes), [nodes])
  // 在当前范围(全部/某班/某学生)内被讲过的知识点:node_id -> 日期列表
  const taught = useMemo(() => {
    const map = new Map<string, { date: string; course: string }[]>()
    for (const r of usage) {
      const ss = r.sessions
      if (!ss || ss.status !== 'done') continue
      if (scope.startsWith('c:') && ss.course_id !== scope.slice(2)) continue
      if (scope.startsWith('s:') && !ss.attendance?.some((a: any) => a.student_id === scope.slice(2) && a.status === 'present')) continue
      const arr = map.get(r.node_id) ?? []
      arr.push({ date: fmtDate(ss.start_at), course: ss.courses?.name ?? '' })
      map.set(r.node_id, arr)
    }
    return map
  }, [usage, scope])

  const addNode = async (parent: string | null) => {
    const title = prompt(parent ? '子知识点名称' : '顶层名称(如 四年级高思数学)'); if (!title) return
    const sort = Math.max(0, ...nodes.filter((n) => n.parent_id === parent).map((n) => n.sort)) + 1
    await supabase.from('knowledge_nodes').insert({ title, parent_id: parent, sort }); load()
  }
  const rename = async (id: string, old: string) => {
    const title = prompt('新名称', old); if (!title) return
    await supabase.from('knowledge_nodes').update({ title }).eq('id', id); load()
  }
  const del = async (id: string) => {
    if (!confirm('删除该知识点及其所有子知识点?')) return
    await supabase.from('knowledge_nodes').delete().eq('id', id); setSel(null); load()
  }

  const doImport = async (text: string, replace: boolean) => {
    const parsed = parseMarkdown(text)
    if (!parsed.length) return alert('没有识别到标题。请用 # 标题或 - 列表表示层级。')
    if (replace && !confirm('将删除现有全部知识点后再导入(讲课记录里的关联会丢失),确定?')) return
    if (replace) { const { error } = await supabase.from('knowledge_nodes').delete().not('id', 'is', null); if (error) return alert(error.message) }
    const stack: { id: string; level: number }[] = []
    const base = replace ? 0 : nodes.length
    const rows = parsed.map((p, i) => {
      while (stack.length && stack[stack.length - 1].level >= p.level) stack.pop()
      const row = { id: crypto.randomUUID(), title: p.title, parent_id: stack.length ? stack[stack.length - 1].id : null, sort: base + i }
      stack.push({ id: row.id, level: p.level })
      return row
    })
    const { error } = await supabase.from('knowledge_nodes').insert(rows)
    if (error) return alert(error.message)
    setPaste(''); setShowImport(false); load(); alert(`已导入 ${rows.length} 个知识点`)
  }
  const onFile = async (f: File | undefined, replace: boolean) => { if (f) doImport(await f.text(), replace) }

  const link = async (mid: string) => {
    if (!sel || !mid) return
    await supabase.from('material_nodes').upsert({ material_id: mid, node_id: sel })
    setSel(sel); const { data } = await supabase.from('material_nodes').select('materials(*)').eq('node_id', sel); setLinked((data ?? []).map((x: any) => x.materials))
  }
  const unlink = async (mid: string) => {
    await supabase.from('material_nodes').delete().eq('material_id', mid).eq('node_id', sel!)
    setLinked(linked.filter((m) => m.id !== mid))
  }

  const renderTree = (list: TreeNode[]) => (
    <ul>{list.map((t) => (
      <li key={t.id}>
        <span className={'node ' + (sel === t.id ? 'sel ' : '') + (taught.has(t.id) ? 'taught' : '')} onClick={() => setSel(t.id)}>{t.title}</span>
        {renderTree(t.children)}
      </li>))}</ul>
  )
  const selNode = nodes.find((n) => n.id === sel)

  return (
    <>
      <div className="row between"><h1>知识点大纲</h1>
        <div className="row">
          <button onClick={() => addNode(null)}>+ 顶层</button>
          <button onClick={() => setShowImport(!showImport)}>导入</button>
          <button onClick={() => download('知识点大纲.md', treeToMarkdown(tree), 'text/markdown')}>导出 Markdown</button>
        </div></div>
      {showImport && (
        <div className="card">
          <p className="muted">格式:# 一级、## 二级、### 三级……(也可用缩进的 - 列表)。可选择 .md 文件,或直接粘贴文本。</p>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'# 四年级高思数学\n## 第1讲 加减法巧算\n### 凑整法'} />
          <div className="row">
            <button className="primary" onClick={() => doImport(paste, false)}>追加导入</button>
            <button className="danger" onClick={() => doImport(paste, true)}>替换全部后导入</button>
            <label>文件追加:<input type="file" accept=".md,.txt" onChange={(e) => onFile(e.target.files?.[0], false)} /></label>
          </div>
        </div>)}
      <div className="card row">
        <span>讲课进度显示:</span>
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">全部(任意班/学生讲过即标记)</option>
          <optgroup label="按班级/课程">{courses.map((c) => <option key={c.id} value={'c:' + c.id}>{c.name}</option>)}</optgroup>
          <optgroup label="按学生(到课的课)">{students.map((s) => <option key={s.id} value={'s:' + s.id}>{s.name}</option>)}</optgroup>
        </select>
        <span className="muted">带 ✔ 的是已讲</span>
      </div>
      <div className="card tree">{tree.length ? renderTree(tree) : <p className="muted">大纲为空,点“导入”或“+ 顶层”开始</p>}</div>
      {selNode && (
        <div className="card">
          <h3>{selNode.title}</h3>
          <div className="row"><button onClick={() => addNode(selNode.id)}>+ 子知识点</button><button onClick={() => rename(selNode.id, selNode.title)}>改名</button><button className="danger" onClick={() => del(selNode.id)}>删除</button></div>
          <h4>讲课记录</h4>
          {(taught.get(selNode.id) ?? []).map((t, i) => <div key={i}>{t.date} · {t.course}</div>)}
          {!taught.get(selNode.id) && <p className="muted">当前范围内还没讲过</p>}
          <h4>关联讲义/习题</h4>
          {linked.map((m) => <div key={m.id} className="row"><span>{m.title}</span><button className="small" onClick={() => unlink(m.id)}>取消关联</button></div>)}
          <select value="" onChange={(e) => link(e.target.value)}><option value="">+ 关联一份资料…</option>{allMats.filter((m) => !linked.some((l) => l.id === m.id)).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select>
        </div>)}
    </>
  )
}
