import { useEffect, useState } from 'react'
import { supabase, type Material } from '../lib'

const KIND = { handout: '讲义', exercise: '习题', courseware: '课件' } as const

export default function Materials() {
  const [list, setList] = useState<Material[]>([])
  const [f, setF] = useState({ kind: '', grade: '', q: '' })
  const [form, setForm] = useState({ title: '', kind: 'handout' as Material['kind'], grade: '', tags: '' })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => { const { data } = await supabase.from('materials').select('*').order('created_at', { ascending: false }); setList((data ?? []) as Material[]) }
  useEffect(() => { load() }, [])

  const add = async () => {
    if (!form.title.trim()) return alert('请填写标题')
    setBusy(true)
    let file_path: string | null = null, file_name: string | null = null
    if (file) {
      const ext = file.name.includes('.') ? file.name.split('.').pop() : 'bin'
      file_path = `${crypto.randomUUID()}.${ext}`; file_name = file.name
      const up = await supabase.storage.from('materials').upload(file_path, file)
      if (up.error) { setBusy(false); return alert('上传失败:' + up.error.message) }
    }
    const { error } = await supabase.from('materials').insert({ ...form, file_path, file_name })
    setBusy(false)
    if (error) return alert(error.message)
    setForm({ ...form, title: '', tags: '' }); setFile(null); load()
  }
  const open = async (m: Material) => {
    const { data, error } = await supabase.storage.from('materials').createSignedUrl(m.file_path!, 600)
    if (error) return alert(error.message)
    window.open(data.signedUrl, '_blank')
  }
  const del = async (m: Material) => {
    if (!confirm(`删除「${m.title}」?`)) return
    if (m.file_path) await supabase.storage.from('materials').remove([m.file_path])
    await supabase.from('materials').delete().eq('id', m.id); load()
  }

  const shown = list.filter((m) => (!f.kind || m.kind === f.kind) && (!f.grade || m.grade.includes(f.grade)) &&
    (!f.q || (m.title + m.tags).toLowerCase().includes(f.q.toLowerCase())))

  return (
    <>
      <h1>讲义库 / 习题库</h1>
      <div className="card">
        <div className="row">
          <input placeholder="标题" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} style={{ flex: 1, minWidth: 200 }} />
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Material['kind'] })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input style={{ width: 110 }} placeholder="年级" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} />
          <input placeholder="标签(逗号分隔)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          <input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="primary" disabled={busy} onClick={add}>{busy ? '上传中…' : '添加'}</button>
        </div>
      </div>
      <div className="card row">
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="">全部类型</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input placeholder="年级筛选" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} />
        <input placeholder="搜索标题/标签" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>
      <div className="card">
        {shown.map((m) => (
          <div key={m.id} className="list-item" style={{ cursor: 'default' }}>
            <div><b>{m.title}</b> <span className="tag">{KIND[m.kind]}</span>{m.grade && <span className="tag">{m.grade}</span>}
              {m.tags.split(/[,,]/).filter(Boolean).map((t) => <span key={t} className="tag">{t.trim()}</span>)}
              <div className="muted">{m.file_name ?? '(无文件)'}</div></div>
            <div className="row">{m.file_path && <button onClick={() => open(m)}>打开 / 下载</button>}<button className="danger" onClick={() => del(m)}>删除</button></div>
          </div>))}
        {!shown.length && <p className="muted">没有资料</p>}
      </div>
    </>
  )
}
