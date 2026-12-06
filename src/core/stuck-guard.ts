// 5.21.52: stuck-loop guard. The same failure showing up again and again in tool results means the model is trying variations
// of a fix that cannot work (it burned an hour on one installer crash). After 3 repeats it is told to change its approach,
// after 6 it must stop and report the blocker with the real command output.
const BENIGN = /\b0 errors?\b|no errors?|without errors?|0 failed|errors?: 0/i
const BAD = /error|exception|failed|\bFAIL(ED)?\b|cannot|not found|denied|crash|0x[0-9a-f]{8}|exit\s*code:?\s*-?[1-9]/i

/** A stable key for the failure in a tool output (null when it looks fine). Digits and paths are blurred so retries match. */
export function errorSignature(out: string): string | null {
  const t = (out || '').slice(-3000)
  const hex = t.match(/0x[0-9a-f]{8}\b/i)
  if (hex) return 'hex:' + hex[0].toLowerCase()
  const code = t.match(/exit\s*code:?\s*(-?\d+)/i)
  if (code && code[1] !== '0') return 'exit:' + code[1]
  const line = t.split(/\r?\n/).find((l) => BAD.test(l) && !BENIGN.test(l))
  if (!line) return null
  return line.toLowerCase().replace(/[a-z]:\\[^\s"']+/g, '<path>').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 90)
}

export type StuckLevel = 'ok' | 'hint' | 'stop'
export const STUCK_HINT_AT = 3
export const STUCK_STOP_AT = 6

export class StuckTracker {
  private seen = new Map<string, number>()
  note(out: string): { level: StuckLevel; sig?: string; count?: number } {
    const sig = errorSignature(out)
    if (!sig) return { level: 'ok' }
    const count = (this.seen.get(sig) ?? 0) + 1
    this.seen.set(sig, count)
    if (count === STUCK_STOP_AT) return { level: 'stop', sig, count }
    if (count === STUCK_HINT_AT) return { level: 'hint', sig, count }
    return { level: 'ok', sig, count }
  }
}

export function stuckMessage(level: StuckLevel, sig: string, count: number): string {
  if (level === 'stop')
    return 'STOP. The same failure (' + sig + ') has now happened ' + count + ' times. Do not try another variation. Write your final answer now: say plainly that this is NOT fixed, quote the exact failing command and its real output, list what you already tried, and name the most likely root cause. Never write that it works unless a command in this run printed a clean result.'
  return 'WARNING from the app: the same failure (' + sig + ') has happened ' + count + ' times. Repeating variations of the same fix is not working. Change the approach now: find a known-working example of the same thing on this machine and compare it with yours (tool and library versions, config, build output), look for the root cause instead of the symptom, and verify each change with a real command before you claim anything. If you are still blocked after that, report the blocker honestly.'
}