import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'http://localhost',
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'missing',
)
export const configured = !!import.meta.env.VITE_SUPABASE_URL && !!import.meta.env.VITE_SUPABASE_ANON_KEY

export type CourseType = 'class' | 'one_on_one'
export const APP_TITLE = '企鹅老师工作台'
/** 用户名登录:Supabase 按邮箱认证,所以用户名在后台补成内部邮箱(不会真的发邮件)。已含 @ 的按邮箱处理,兼容老账号。 */
export const toEmail = (u: string) => { const s = u.trim(); return s.includes('@') ? s : `${s.toLowerCase()}@penguin.app` }
export const MASCOT_SRC = `${import.meta.env.BASE_URL}penguin.png`
export const typeName = (t: CourseType) => (t === 'class' ? '班课' : '一对一')

export interface Student { id: string; name: string; grade: string; school: string; parent_name: string; parent_contact: string; share_token: string }
export interface Course { id: string; name: string; type: CourseType; unit_price: number }
export interface Session { id: string; course_id: string; start_at: string; end_at: string; status: 'planned' | 'done' | 'cancelled'; content: string; homework: string; homework_checked: boolean }
export interface Attendance { session_id: string; student_id: string; status: 'present' | 'leave' | 'absent'; hours: number; homework_status: string }
export interface Pkg { id: string; student_id: string; type: CourseType; hours: number; unit_price: number; amount: number; paid_on: string; expires_on: string | null; note: string }
export interface Node { id: string; parent_id: string | null; title: string; sort: number }
export interface Material { id: string; title: string; kind: 'handout' | 'exercise' | 'courseware'; grade: string; tags: string; file_path: string | null; file_name: string | null }
export interface Deck { id: string; name: string; items: { front: string; back: string }[] }

export function sessionHours(s: { start_at: string; end_at: string }) {
  return Math.round(((+new Date(s.end_at) - +new Date(s.start_at)) / 3600000) * 100) / 100
}
export const fmtDT = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export const fmtTime = (iso: string) => fmtDT(iso).split(' ')[1]
export const fmtDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const round2 = (n: number) => Math.round(n * 100) / 100

export interface Batch { pkg: Pkg; remaining: number }
export interface Balance { total: number; batches: Batch[]; debt: number }

/** 先进先出:先过期的先扣,无到期日的按购买日期。consumed 为该类型已消耗课时总和。 */
export function computeBalance(pkgs: Pkg[], consumed: number): Balance {
  const sorted = [...pkgs].sort((a, b) => {
    const ea = a.expires_on ?? '9999-12-31', eb = b.expires_on ?? '9999-12-31'
    return ea === eb ? a.paid_on.localeCompare(b.paid_on) : ea.localeCompare(eb)
  })
  let left = consumed
  const batches = sorted.map((p) => {
    const used = Math.min(left, Number(p.hours))
    left -= used
    return { pkg: p, remaining: round2(Number(p.hours) - used) }
  })
  const total = round2(pkgs.reduce((s, p) => s + Number(p.hours), 0) - consumed)
  return { total, batches, debt: total < 0 ? -total : 0 }
}

/** Markdown 大纲 <-> 树。标题 # 的个数或列表缩进表示层级。 */
export interface TreeNode { id: string; title: string; children: TreeNode[] }
export function buildTree(nodes: Node[]): TreeNode[] {
  const map = new Map<string, TreeNode>()
  nodes.forEach((n) => map.set(n.id, { id: n.id, title: n.title, children: [] }))
  const roots: TreeNode[] = []
  ;[...nodes].sort((a, b) => a.sort - b.sort).forEach((n) => {
    const t = map.get(n.id)!
    const p = n.parent_id ? map.get(n.parent_id) : undefined
    ;(p ? p.children : roots).push(t)
  })
  return roots
}
export function treeToMarkdown(tree: TreeNode[], depth = 1): string {
  return tree.map((t) => `${'#'.repeat(Math.min(depth, 6))} ${t.title}\n${treeToMarkdown(t.children, depth + 1)}`).join('')
}
export interface ParsedNode { title: string; level: number }
export function parseMarkdown(text: string): ParsedNode[] {
  const out: ParsedNode[] = []
  let headingLevel = 0
  for (const raw of text.split(/\r?\n/)) {
    const h = raw.match(/^(#{1,6})\s+(.+?)\s*$/)
    if (h) { headingLevel = h[1].length; out.push({ level: headingLevel, title: h[2] }); continue }
    const l = raw.match(/^(\s*)[-*]\s+(.+?)\s*$/)
    if (l) out.push({ level: headingLevel + 1 + Math.floor(l[1].replace(/\t/g, '  ').length / 2), title: l[2] })
  }
  return out
}
/** 导出 .xlsx。header 为表头,rows 为数据行,widths 为各列宽度(字符数)。 */
export async function exportXlsx(fileName: string, sheet: string, header: string[], rows: (string | number)[][], widths: number[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const head = header.map((h) => ({ value: h, fontWeight: 'bold' as const, backgroundColor: '#e8efff' }))
  const body = rows.map((r) => r.map((v) => (typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String, wrap: true })))
  await writeXlsxFile([head, ...body] as any, { sheet, columns: widths.map((width) => ({ width })) }).toFile(fileName)
}

export function download(filename: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: mime + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

