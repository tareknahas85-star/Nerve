// 5.21.54: models keep sending BASH syntax to Windows PowerShell 5.1 (cat > f << 'EOF', a && b). It fails with a parser error, the model does not
// understand why and loops for dozens of rounds (a tiny CLI task never got its first file written). The app now translates the two common cases.
export function parseHeredocWrites(cmd: string): { files: { path: string; content: string }[]; rest: string } | null {
  const lines = cmd.split(/\r?\n/)
  const files: { path: string; content: string }[] = []
  const rest: string[] = []
  const head = /^\s*(?:cat|tee)\s+>\s*("[^"]+"|'[^']+'|[^\s<>|]+)\s*<<-?\s*['"]?([A-Za-z_]\w*)['"]?\s*$/
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i])
    if (!m) {
      rest.push(lines[i])
      continue
    }
    const delim = m[2]
    const body: string[] = []
    let j = i + 1
    while (j < lines.length && lines[j].trim() !== delim) body.push(lines[j++])
    if (j >= lines.length) return null
    files.push({ path: m[1].replace(/^["']|["']$/g, ''), content: body.join('\n') + '\n' })
    i = j
  }
  if (!files.length) return null
  return { files, rest: rest.join('\n').trim() }
}

// "a && b && c" -> "a; if ($?) { b; if ($?) { c } }" (PowerShell 5.1 has no &&), only outside quotes.
export function andChain(cmd: string): string {
  return cmd
    .split(/\r?\n/)
    .map((ln) => {
      if (!ln.includes('&&')) return ln
      const parts: string[] = []
      let cur = ''
      let q = ''
      for (let i = 0; i < ln.length; i++) {
        const ch = ln[i]
        if (q) {
          cur += ch
          if (ch === q) q = ''
          continue
        }
        if (ch === '"' || ch === "'") {
          q = ch
          cur += ch
          continue
        }
        if (ch === '&' && ln[i + 1] === '&') {
          parts.push(cur.trim())
          cur = ''
          i++
          continue
        }
        cur += ch
      }
      parts.push(cur.trim())
      if (parts.length < 2 || parts.some((p) => !p)) return ln
      return parts.reduceRight((acc, p, idx) => (idx === parts.length - 1 ? p : p + '; if ($?) { ' + acc + ' }'), '')
    })
    .join('\n')
}

export const bashHint = (cmd: string, out: string): string =>
  /ParserError|A parameter cannot be found|is not recognized as the name|The '<' operator|not a valid statement separator/i.test(out) && /(\bls\s+-|\brm\s+-|\bexport\s+\w+=|<<|\btouch\b|\bgrep\b|\bcat\s|\bhead\b|\btail\b|\bsed\b|\bwhich\b|&&|\|\|)/.test(cmd)
    ? '\n[APP HINT: this shell is Windows PowerShell 5.1, NOT bash. No heredocs (<<), no && / ||, no ls -la / rm -rf / export / touch. To create or change files use the pc_write_file tool; use Get-ChildItem, Select-String, Get-Content, $env:NAME = "x", ; if ($?) { ... } instead.]'
    : ''
