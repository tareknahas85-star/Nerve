/**
 * Pure command safety classification helpers for computer control.
 * Kept free of Electron/runtime imports so unit tests can import directly.
 */

export const BLOCKED =
  /(remove-item|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|format-volume|\bformat\s+[a-z]:|clear-disk|diskpart|reg(\.exe)?\s+delete|remove-itemproperty|stop-computer|restart-computer|\bshutdown\b|set-executionpolicy|bcdedit|net\s+user|net\s+localgroup|disable-|uninstall|cipher\s+\/w|vssadmin|wevtutil\s+cl|remove-|clear-eventlog|start-process[^|;]*-verb\s+runas|invoke-expression|\biex\b|downloadstring|downloadfile|invoke-webrequest|invoke-restmethod|\biwr\b|\birm\b|curl|wget|\bfind\b[^\r\n]*?\s-delete(?:\s|$)|\bshutil\.rmtree\b|\bos\.(remove|unlink|rmdir)\b)/i

export const SAFE_CMD =
  /^\s*(get-[\w-]+|test-path|select-string|measure-object|hostname|whoami|dir|ls|pwd|echo|write-output|type|cat|systeminfo|ipconfig|tasklist|netstat|where\.exe|resolve-path|\$psversiontable|select-object|where-object|sort-object|format-[\w-]+|out-string|group-object|uname|df|free|ps|uptime|id|which|head|tail|wc|stat)\b/i

// Even in Full Access these need a real confirmation click every time.
export const DESTRUCTIVE =
  /(remove-item|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|format-volume|\bformat\s+[a-z]:|clear-disk|diskpart|reg(\.exe)?\s+delete|remove-itemproperty|bcdedit|net\s+user|net\s+localgroup|uninstall|cipher\s+\/w|vssadmin|wevtutil\s+cl|clear-eventlog|\bremove-|\bfind\b[^\r\n]*?\s-delete(?:\s|$)|\bshutil\.rmtree\b|\bos\.(remove|unlink|rmdir)\b)/i

const UNSAFE_READ_ONLY_SYNTAX =
  /[\r\n;>`&<]|\$\(|\|\||&&|\b(start-|set-|new-|invoke-|out-file\b|tee\b)|\s-delete(?:\s|$)/i

/** Return true only when every pipeline segment is a benign single-line read-only command. */
export function isReadOnly(cmd: string): boolean {
  const trimmed = cmd.trim()
  if (!trimmed) return false
  if (UNSAFE_READ_ONLY_SYNTAX.test(trimmed)) return false
  if (BLOCKED.test(trimmed)) return false
  return trimmed.split('|').every((seg) => SAFE_CMD.test(seg))
}

/** Allow only http:// and https:// URLs before passing to OS shell.openExternal(). */
export function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
