// 5.21.40: "build a native Android app from this site/link" had no skill, so the maestro picked the nearest web-clone skill
// (wix-headless-replatform) and the executor rebuilt the website or wrapped it in a WebView. This routes those requests to a
// dedicated skill with a mandatory spec -> build -> verify -> deliver flow.
import fs from 'fs'
import path from 'path'
import type { Analysis } from './master'

export const NATIVE_SKILL = 'native-app-from-url'
const NATIVE_WORDS = /\b(apk|android|native)\b|اندرويد|أندرويد|اندرويد|نيتف|نيتيف/i
const BUILD_VERBS = /\b(build|create|make|convert|clone|copy|recreate)\b|بني|ابني|بنيلي|ابنيلي|اعمل|سوّي|سوي|حوّل|حول|انسخ|نسخة/i
const MENTIONS_WIX = /wix/i

export function wantsNativeApp(input: string): boolean {
  return NATIVE_WORDS.test(input) && BUILD_VERBS.test(input)
}

export function isNativeRequest(input: string): boolean {
  return /\bnative\b|نيتف|نيتيف/i.test(input)
}

/** Replace a wrong web-clone/none skill by the native-app skill when the request is "build an Android app". */
export function routeNativeAppSkill(input: string, a: Analysis, skillNames: string[]): Analysis {
  if (!wantsNativeApp(input) || !skillNames.includes(NATIVE_SKILL)) return a
  const wrong = !a.skill || (/^wix/i.test(a.skill) && !MENTIONS_WIX.test(input))
  if (!wrong) return a
  return { ...a, skill: NATIVE_SKILL, complexity: 'complex', type: 'code', need_tools: true, reason: (a.reason ? a.reason + ' | ' : '') + 'routed to ' + NATIVE_SKILL }
}

const SKILL_MD = `---
name: "${NATIVE_SKILL}"
description: "Build a NATIVE Android app (Kotlin/Compose) as an exact working copy of a website or web app link."
---

# Native Android app from a website/web-app URL

Use when the user gives a link (site / web app / Lovable / preview) and wants an Android app that is an exact copy: same theme, same screens, same behavior.
This is NOT a website rebuild and NOT a WebView wrapper. Never use WebView, loadUrl, a browser intent or a Custom Tab as the app.

## Phase 1: SPEC (before writing any app code)
1. Open the URL in the browser tool. Visit EVERY route (follow the bottom nav / menu / links) and note each screen.
2. On each screen click EVERY button, toggle, input, tab and dialog and write what happens (state change, navigation, saved data, validation, empty states).
3. Record the design exactly: colors (read computed styles), fonts, sizes, radius, spacing, icons, RTL/LTR, light/dark, number format, currency format.
4. Record data and logic: entities, fields, calculations, defaults, external calls (rates/APIs), import/export, permissions.
5. Write all of it to SPEC.md and a FEATURES.md checklist (one line per screen/feature/button, status TODO) inside the project folder.
The user said "exact copy, change nothing": do not redesign, rename, simplify or drop anything. If something cannot be done natively, say it in FEATURES.md as BLOCKED with the reason; do not fake it.

## Phase 2: BUILD
- Kotlin + Jetpack Compose (+ Room for stored data, + real HTTP calls where the site calls an API).
- Every control in FEATURES.md must be wired: no empty handlers ({ } or {}), no "coming soon", no hardcoded fake values where the site shows live/stored data, no TODO.
- Data the user enters must be saved (Room insert/update/delete) and survive an app restart.
- Build with the project's gradle wrapper; fix errors until BUILD SUCCESSFUL.

## Phase 3: VERIFY (evidence, not claims)
1. Install the APK on the emulator (adb install -r) and launch it.
2. For each FEATURES.md line: perform it on the emulator (adb input tap/text, uiautomator dump to read the screen), compare with the same action on the website, and mark PASS or FAIL with the evidence (what you saw).
3. Take a screenshot of each screen and compare with the site screenshot; fix visible differences.
4. Restart the app and confirm saved data is still there.

## Phase 4: DELIVER
- Copy the final APK to <project folder>/app/build/outputs/apk/debug/app-debug.apk (overwrite the old one) and print its full path, size, timestamp and SHA256 (Get-FileHash).
- Report the FEATURES.md totals honestly: N PASS, N FAIL, N BLOCKED. Say "100%" only if every line is PASS. List every FAIL/BLOCKED item.
- Do not claim anything you did not run.
`

/** Seed the skill file once (the user can disable or edit it afterwards; an existing file is never overwritten). */
export function ensureNativeAppSkill(skillsDir: string): void {
  try {
    const dir = path.join(skillsDir, NATIVE_SKILL)
    const file = path.join(dir, 'SKILL.md')
    if (fs.existsSync(file)) return
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(file, SKILL_MD, 'utf-8')
  } catch {
    /* best-effort */
  }
}