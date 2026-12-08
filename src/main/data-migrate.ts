import { app } from 'electron'
import { basename, join } from 'path'
import fs from 'fs'

// Nerve keeps its own isolated userData folder (%APPDATA%\Nerve), completely independent of other apps.
const APP_NAME = 'Nerve'

export function setupUserData(): void {
  app.setName(APP_NAME)
  const custom = process.env.NERVE_USER_DATA_DIR?.trim()
  const base = app.getPath('appData')
  const newDir = custom || join(base, APP_NAME)
  app.setPath('userData', newDir)
  try {
    fs.mkdirSync(newDir, { recursive: true })
  } catch (e) {
    console.error('userData setup failed:', basename(String(e)))
  }
}
