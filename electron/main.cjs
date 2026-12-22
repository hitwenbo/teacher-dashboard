// 教师工作台桌面版:加载打包在软件里的网页(dist),数据仍连 Supabase 云端
const { app, BrowserWindow, shell } = require('electron')
const path = require('path')

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: '企鹅老师工作台',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))

  // 讲义等外部链接用系统浏览器打开,不在软件里弹新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  // 禁止页面被导航到软件以外的地址
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url) }
  })
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => app.quit())

