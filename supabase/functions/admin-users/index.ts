// 账号管理(服务端函数):只有管理员能调用。
// service_role 密钥由 Supabase 自动注入,只存在于服务端,不会进入网页或 exe。
import { createClient } from 'npm:@supabase/supabase-js@2'

const DOMAIN = 'penguin.app' // 用户名 -> 内部邮箱,和前端 lib.ts 的 toEmail 保持一致
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    })

    // 验证调用者:必须是已登录的管理员
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(token)
    if (ue || !u.user) return reply({ error: '未登录' }, 401)
    const { data: me } = await admin.from('profiles').select('role').eq('user_id', u.user.id).maybeSingle()
    if (me?.role !== 'admin') return reply({ error: '没有权限' }, 403)

    const body = await req.json()

    if (body.action === 'list') {
      const { data, error } = await admin.from('profiles')
        .select('user_id, username, role, created_at, parent_students(student_id)').order('created_at')
      if (error) return reply({ error: error.message }, 400)
      return reply({
        accounts: (data ?? []).map((p: any) => ({
          user_id: p.user_id, username: p.username, role: p.role, created_at: p.created_at,
          student_ids: (p.parent_students ?? []).map((x: any) => x.student_id),
        })),
      })
    }

    if (body.action === 'create') {
      const username = String(body.username ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      const role = body.role
      const studentIds: string[] = Array.isArray(body.student_ids) ? body.student_ids : []
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) return reply({ error: '用户名只能用 3~32 位的字母、数字、点、下划线、横线' }, 400)
      if (password.length < 6) return reply({ error: '密码至少 6 位' }, 400)
      if (role !== 'admin' && role !== 'parent') return reply({ error: '角色不正确' }, 400)
      if (role === 'parent' && !studentIds.length) return reply({ error: '家长账号必须选择至少一个学生' }, 400)

      const { data: created, error: ce } = await admin.auth.admin.createUser({
        email: `${username}@${DOMAIN}`, password, email_confirm: true,
      })
      if (ce || !created.user) return reply({ error: ce?.message.includes('already') ? '用户名已存在' : (ce?.message ?? '创建失败') }, 400)
      const uid = created.user.id

      const { error: pe } = await admin.from('profiles').insert({ user_id: uid, username, role })
      if (pe) { await admin.auth.admin.deleteUser(uid); return reply({ error: pe.message.includes('duplicate') ? '用户名已存在' : pe.message }, 400) }
      if (role === 'parent') {
        const { error: se } = await admin.from('parent_students').insert(studentIds.map((student_id) => ({ user_id: uid, student_id })))
        if (se) { await admin.auth.admin.deleteUser(uid); return reply({ error: se.message }, 400) }
      }
      return reply({ ok: true })
    }

    if (body.action === 'reset_password') {
      const password = String(body.password ?? '')
      if (password.length < 6) return reply({ error: '密码至少 6 位' }, 400)
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password })
      return error ? reply({ error: error.message }, 400) : reply({ ok: true })
    }

    if (body.action === 'set_students') {
      const ids: string[] = Array.isArray(body.student_ids) ? body.student_ids : []
      await admin.from('parent_students').delete().eq('user_id', body.user_id)
      if (ids.length) {
        const { error } = await admin.from('parent_students').insert(ids.map((student_id) => ({ user_id: body.user_id, student_id })))
        if (error) return reply({ error: error.message }, 400)
      }
      return reply({ ok: true })
    }

    if (body.action === 'delete') {
      if (body.user_id === u.user.id) return reply({ error: '不能删除自己正在使用的账号' }, 400)
      const { error } = await admin.auth.admin.deleteUser(body.user_id)
      return error ? reply({ error: error.message }, 400) : reply({ ok: true })
    }

    return reply({ error: '未知操作' }, 400)
  } catch (e) {
    return reply({ error: String((e as Error).message ?? e) }, 500)
  }
})
