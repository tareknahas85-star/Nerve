// Time the app spent waiting for the USER (approval dialogs, phone confirmations).
// The build-mode time budget must not burn while nobody is working: waiting on a click is not model time.
let total = 0
export const waitedTotal = (): number => total
export async function timedWait<T>(fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now()
  try {
    return await fn()
  } finally {
    total += Date.now() - t0
  }
}
