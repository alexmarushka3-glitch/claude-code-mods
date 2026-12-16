import type { SessionEndReason } from 'claude-code'

// The band is cosmetic: a failure while refreshing it must never break the session
// or leave an unhandled rejection behind. Returns true when `fn` ran without throwing.
export async function quietly(fn: () => unknown): Promise<boolean> {
  try {
    await fn()

    return true
  } catch {
    return false
  }
}

// A /clear ends the session but the process goes on under a new session id and no
// session.start follows, so the refresh timer must keep running through it.
export const shouldStopTimer = (reason: SessionEndReason): boolean => reason !== 'clear'
