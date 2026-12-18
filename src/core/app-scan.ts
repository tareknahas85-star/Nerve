// 5.21.40: real scan of an Android project folder, done by the app (not by the model).
// Why: the API reviewer cannot read files, so it approved a UI shell whose buttons did nothing and a WebView wrapper.
// Pure fs + regex, no Electron, so it can be tested.
import fs from 'fs'
import path from 'path'

export type AppScan = { isAndroid: boolean; high: string[]; medium: string[]; apks: string[]; text: string }

const SKIP_DIR = /^(build|\.gradle|node_modules|archive|_to_delete|\.git|\.idea|bak|backup)$/i
const EMPTY_HANDLER = /\b(onClick|onCheckedChange|onValueChange|onLongClick)\s*=\s*\{\s*(\w+\s*->)?\s*\}|\.clickable\s*\{\s*\}/g
const WEBVIEW = /\bWebView\b|\.loadUrl\s*\(/
const DB_WRITE = /\.(insert|insertAll|update|upsert|delete)\w*\s*\(/
const HAS_ROOM = /@Dao\b|Room\.databaseBuilder|androidx\.room/
const PLACEHOLDER = /بانتظار الاتصال|غير متاح|\bTODO\b|coming soon|placeholder|lorem ipsum/gi

function walk(dir: string, out: string[], depth = 0): void {
  if (depth > 12 || out.length > 3000) return
  let ents: fs.Dirent[] = []
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of ents) {
    if (e.isDirectory()) {
      if (!SKIP_DIR.test(e.name)) walk(path.join(dir, e.name), out, depth + 1)
    } else if (/\.(kt|java|xml|gradle|kts)$/i.test(e.name) && !/\.bak/i.test(e.name)) out.push(path.join(dir, e.name))
  }
}

function findApks(roots: string[], since: number): string[] {
  const found: { p: string; t: number; s: number }[] = []
  const rec = (d: string, depth: number): void => {
    if (depth > 8) return
    let ents: fs.Dirent[] = []
    try {
      ents = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of ents) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) {
        if (!/^(\.gradle|node_modules|\.git|intermediates|tmp)$/i.test(e.name)) rec(f, depth + 1)
      } else if (/\.apk$/i.test(e.name)) {
        try {
          const st = fs.statSync(f)
          if (st.mtimeMs >= since) found.push({ p: f, t: st.mtimeMs, s: st.size })
        } catch {
          /* ignore */
        }
      }
    }
  }
  for (const r of roots) if (fs.existsSync(r)) rec(r, 0)
  return found
    .sort((a, b) => b.t - a.t)
    .slice(0, 4)
    .map((x) => x.p + ' (' + Math.round(x.s / 1024) + ' KB, ' + new Date(x.t).toLocaleString('en-GB') + ')')
}

/** Return ONLY subdirectories under C:\Temp that match this project's name (never other projects like JeebtyBuild). */
export function tempRootsForProject(projectDir: string, tempRoot = 'C:\\Temp'): string[] {
  const baseName = projectDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ''
  const slug = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '')
  if (slug.length < 3 || !fs.existsSync(tempRoot)) return []
  const out: string[] = []
  try {
    for (const e of fs.readdirSync(tempRoot, { withFileTypes: true })) {
      if (!e.isDirectory()) continue
      const norm = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '')
      if (norm.includes(slug)) out.push(path.join(tempRoot, e.name))
    }
  } catch {
    /* ignore */
  }
  return out
}

export function scanAppProject(dir: string, since: number, wantNative: boolean): AppScan {
  const res: AppScan = { isAndroid: false, high: [], medium: [], apks: [], text: '' }
  try {
    if (!dir || !fs.existsSync(dir)) return res
    const files: string[] = []
    walk(dir, files)
    const code = files.filter((f) => /\.(kt|java)$/i.test(f))
    res.isAndroid = code.length > 0 && files.some((f) => /AndroidManifest\.xml$/i.test(f))
    if (!res.isAndroid) return res
    let empty = 0
    let web = 0
    let writes = 0
    let room = false
    let ph = 0
    const emptyIn: string[] = []
    for (const f of code) {
      let s = ''
      try {
        s = fs.readFileSync(f, 'utf-8')
      } catch {
        continue
      }
      const m = s.match(EMPTY_HANDLER)?.length ?? 0
      if (m) emptyIn.push(path.basename(f) + ' x' + m)
      empty += m
      if (WEBVIEW.test(s)) web++
      if (HAS_ROOM.test(s)) room = true
      if (DB_WRITE.test(s)) writes += s.match(new RegExp(DB_WRITE.source, 'g'))?.length ?? 0
      ph += s.match(PLACEHOLDER)?.length ?? 0
    }
    if (empty > 0) res.high.push('Empty click/toggle handlers in the Kotlin code: ' + empty + ' (' + emptyIn.join(', ') + '). Those buttons do nothing.')
    if (room && writes === 0) res.high.push('Room/database is declared but there is no insert/update/delete call anywhere: nothing the user enters is saved.')
    if (web > 0) (wantNative ? res.high : res.medium).push('WebView/loadUrl found in ' + web + ' file(s)' + (wantNative ? ': the user asked for a NATIVE app, a WebView wrapper is not acceptable.' : '.'))
    if (ph >= 3) res.medium.push('Placeholder/unavailable texts hardcoded ' + ph + ' times (e.g. "غير متاح", "بانتظار الاتصال", TODO): features shown but not implemented.')
    const roots = [dir]
    if (process.platform === 'win32') roots.push(...tempRootsForProject(dir))
    res.apks = findApks(roots, since > 0 ? since - 60000 : 0)
    res.text =
      'APP SCAN (made by the app itself from the real files, NOT by the executor; treat as ground truth):\n' +
      'kotlin/java files: ' + code.length + ', empty handlers: ' + empty + ', db writes: ' + writes + ', webview files: ' + web + '\n' +
      (res.high.length ? res.high.map((x) => 'SCAN-HIGH: ' + x).join('\n') + '\n' : '') +
      (res.medium.length ? res.medium.map((x) => 'SCAN-MEDIUM: ' + x).join('\n') + '\n' : '') +
      'APK files built during this run (newest first):\n' + (res.apks.length ? res.apks.join('\n') : 'NONE')
  } catch {
    /* best-effort */
  }
  return res
}

/** The scan is ground truth: a PASS from a reviewer that cannot read files is turned into FAIL when the scan found a high issue. */
export function mergeScanIntoReview<T extends { text: string; findings: number; high: number; verdict: 'PASS' | 'FAIL' | 'UNKNOWN' }>(rv: T, scan: AppScan | null): T {
  if (!scan || !scan.high.length) return rv
  const lines = scan.high.map((h) => 'FINDING [high]: ' + h + ' | evidence: APP SCAN of the project files')
  return {
    ...rv,
    verdict: 'FAIL',
    findings: rv.findings + lines.length,
    high: rv.high + lines.length,
    text: rv.text + '\n' + lines.join('\n') + '\nREDO: implement every handler for real (state change + Room write + visible result), remove WebView if native was requested, then rebuild and re-test each button on the emulator.\nVERDICT: FAIL'
  }
}