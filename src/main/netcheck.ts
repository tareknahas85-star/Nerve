import { ipcMain } from 'electron'
import { checkProviders } from '../core/net-health'

// Net-Watch integration: the settings page asks for a provider/internet diagnosis only when the user presses the button.
// Nothing runs in the background, no key is sent, no quota is spent (see core/net-health.ts).
export function registerNetHealthHandlers(): void {
  ipcMain.handle('net:probe', async (_e, force: unknown) =>
    checkProviders({ force: force === true })
  )
}
