import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base './' 让打包后的网页能在桌面软件里(file://)直接打开
export default defineConfig({ plugins: [react()], base: './' })
