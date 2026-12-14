// Pure file-path extraction for both Windows (C:\...) and POSIX/Linux (/home/..., /tmp/...) paths.
const WIN_QUOTED = /[`"'«]([A-Za-z]:\\[^`"'»\r\n<>|*?]+?\.[A-Za-z0-9]{1,5})[`"'»]/g
const WIN_BARE = /(?:^|[\s(])([A-Za-z]:\\[^\s`"'<>|*?()]+?\.[A-Za-z0-9]{1,5})(?=$|[\s`"')،,.؛:])/g
const POSIX_QUOTED = /[`"'«](\/(?:home|tmp|Users|var|opt|mnt)\/[^`"'»\r\n<>|*?]+?\.[A-Za-z0-9]{1,5})[`"'»]/g
const POSIX_BARE = /(?:^|[\s(])(\/(?:home|tmp|Users|var|opt|mnt)\/[^\s`"'<>|*?()]+?\.[A-Za-z0-9]{1,5})(?=$|[\s`"')،,.؛:])/g

export function extractFilePaths(text: string): string[] {
  const out = new Set<string>()
  for (const re of [WIN_QUOTED, WIN_BARE, POSIX_QUOTED, POSIX_BARE]) {
    for (const m of text.matchAll(re)) out.add(m[1].trim())
  }
  return [...out].slice(0, 6)
}
