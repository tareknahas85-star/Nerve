import dotenv from 'dotenv'
import { app, shell, BrowserWindow, ipcMain, Tray, Menu, nativeImage, globalShortcut } from 'electron'
import fs from 'fs'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerIpcHandlers, hydrateEnvFromStore } from './ipc'
import { installIpcSenderGuard } from './ipc-guard'
import { registerSideIpc } from './side-ipc'
import { onWindowResized } from './side-browser'
import { closeAllMcp } from '../mcp/runtime'
import { stopOwnedOllama } from '../core/ollama'
import { stopScheduler } from '../core/scheduler'
import { stopWhisperLive } from './whisper-live'
import { setupUserData } from './data-migrate'
import { isSafeExternalUrl } from '../core/cmd-safety'

// A closed stdout/stderr pipe (app started from a shell that later exited) makes console.log throw EPIPE and kills the main process mid-run.
for (const st of [process.stdout, process.stderr]) st?.on?.('error', () => {})
process.on('uncaughtException', (e: NodeJS.ErrnoException) => {
  if (e?.code === 'EPIPE') return
  throw e
})

if (is.dev) {
  dotenv.config()
}
if (is.dev && process.env.NERVE_CDP_PORT && /^\d{4,5}$/.test(process.env.NERVE_CDP_PORT)) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.NERVE_CDP_PORT)
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1')
  app.commandLine.appendSwitch('remote-allow-origins', '*')
}
if (process.platform === 'linux' && process.env.APPIMAGE) {
  app.commandLine.appendSwitch('no-sandbox')
}

// Acquire single-instance lock before setupUserData() so a second launch exits before touching userData.
const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  setupUserData()
}

let mainWin: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

function showMain(): void {
  if (!mainWin || mainWin.isDestroyed()) return
  if (mainWin.isMinimized()) mainWin.restore()
  mainWin.show()
  mainWin.focus()
}

function loadAppIcon(): Electron.NativeImage {
  const candidates = [
    join(process.resourcesPath, 'icon.png'),
    icon,
    icon.replace('app.asar', 'app.asar.unpacked'),
    join(app.getAppPath(), 'resources', 'icon.png')
  ]
  for (const p of candidates) {
    try {
      if (!p || !fs.existsSync(p)) continue
      const img = nativeImage.createFromBuffer(fs.readFileSync(p))
      if (!img.isEmpty()) return img
    } catch {
      /* try next candidate */
    }
  }
  return nativeImage.createEmpty()
}

// Closing the window (X) only hides it to the system tray; the app keeps running until the tray's "خروج".
function createTray(): void {
  if (tray) return
  const base = loadAppIcon()
  const sz = process.platform === 'win32' ? 32 : 16
  const img = base.isEmpty() ? base : base.resize({ width: sz, height: sz, quality: 'best' })
  tray = new Tray(img)
  tray.setToolTip('Nerve')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'فتح Nerve', click: showMain },
      { type: 'separator' },
      {
        label: 'خروج',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', showMain)
}

function createWindow(): void {
  const winIcon = loadAppIcon()
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(!winIcon.isEmpty() ? { icon: winIcon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      // تسجيل فيديو الدفتر وصوت سعاد لازم يكمّلوا بنفس السرعة حتى لو النافذة مصغّرة أو بالصينية.
      backgroundThrottling: false
    }
  })

  mainWin = mainWindow
  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })
  mainWindow.on('close', (e) => {
    if (!quitting && process.platform !== 'linux') {
      e.preventDefault()
      mainWindow.hide()
    }
  })
  // F28: keep the side browser panel sized to the window.
  mainWindow.on('resize', () => onWindowResized(mainWindow))

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isSafeExternalUrl(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const rendererBaseUrl = pathToFileURL(join(__dirname, '../renderer')).href.replace(/\/?$/, '/')
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
    if ((devUrl && url.startsWith(devUrl)) || url.startsWith(rendererBaseUrl)) return
    event.preventDefault()
    if (isSafeExternalUrl(url)) void shell.openExternal(url)
  })

  // Electron ما بيعرض قائمة الماوس اليمين تلقائياً، فمنعرض قائمة نسخ/لصق/قص بخانات الكتابة.
  mainWindow.webContents.on('context-menu', (_e, params) => {
    const ef = params.editFlags
    const items: Electron.MenuItemConstructorOptions[] = []
    if (params.isEditable) {
      items.push(
        { role: 'undo', enabled: ef.canUndo },
        { type: 'separator' },
        { role: 'cut', enabled: ef.canCut },
        { role: 'copy', enabled: ef.canCopy },
        { role: 'paste', enabled: ef.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: ef.canSelectAll }
      )
    } else if (params.selectionText) {
      items.push({ role: 'copy', enabled: ef.canCopy })
    } else {
      return
    }
    Menu.buildFromTemplate(items).popup({ window: mainWindow })
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
if (hasSingleInstanceLock) app.whenReady().then(() => {
  // Set app user model id for windows (matches electron-builder.yml appId)
  electronApp.setAppUserModelId('com.tareknahas.nerve')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // F11: every IPC sender must be the app's own renderer (before any handler is registered).
  installIpcSenderGuard({
    devUrl: is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined,
    rendererDir: join(__dirname, '../renderer')
  })

  hydrateEnvFromStore()
  registerIpcHandlers()
  registerSideIpc(() => mainWin)
  ipcMain.handle('app:show', () => showMain())
  ipcMain.handle('app:flash', () => {
    if (mainWin && !mainWin.isDestroyed() && !mainWin.isFocused()) mainWin.flashFrame(true)
  })

  createWindow()
  if (process.platform !== 'linux') {
    try {
      createTray()
    } catch {
      /* tray unavailable */
    }
  }
  try {
    globalShortcut.register('CommandOrControl+Alt+Space', () => {
      showMain()
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('app:focus-input')
    })
  } catch {
    /* shortcut already taken */
  }

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else showMain()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('before-quit', () => {
  quitting = true
  tray?.destroy()
  stopScheduler()
  stopWhisperLive()
  closeAllMcp()
  stopOwnedOllama()
})

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll()
  } catch {
    /* ignore */
  }
})

app.on('window-all-closed', () => {
  // Stay alive in the tray; quitting happens from the tray menu (Linux has no tray: quit).
  if (process.platform === 'linux') app.quit()
})

// A second launch just brings the existing window forward.
if (hasSingleInstanceLock) {
  app.on('second-instance', showMain)
}

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
