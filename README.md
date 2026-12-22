# 教师工作台

## 一、创建云端数据库(Supabase,免费)
1. 打开 https://supabase.com ,用邮箱或 GitHub 注册并登录,点 **New project**,起个名字、设置数据库密码(自己记好),区域选 Singapore 或 Northeast Asia,等待创建完成。
2. 左侧 **SQL Editor** → New query,把 `supabase/schema.sql` 的全部内容粘贴进去,点 **Run**,看到 Success 即可。
3. 左侧 **Authentication → Users → Add user → Create new user**,填你的邮箱和密码(勾选 Auto Confirm User)。
4. **Authentication → Sign In / Providers**(或 Settings),关闭 **Allow new users to sign up**,这样别人无法注册。
5. 左侧 **Project Settings → API**,复制 **Project URL** 和 **anon public key**。

## 二、本地运行
1. 复制 `.env.example` 为 `.env`,填入上一步的 URL 和 key。
2. `npm install`(已安装可跳过),然后 `npm run dev`,浏览器打开提示的地址。

## 三、部署到网络(电脑和平板都能用)
`npm run build` 生成 `dist` 文件夹,可上传到 Vercel / Netlify / Cloudflare Pages 等免费托管,并在其环境变量中设置同样的 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`。
