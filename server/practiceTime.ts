export const practiceIdleLimitSeconds = 5 * 60

export function activePracticeTime(since: string | null, at = Date.now()) {
  const started = Date.parse(since ?? '')
  if (!Number.isFinite(started)) return { elapsedSeconds: 0, remainingSeconds: 0 }

  const elapsed = Math.max(0, Math.floor((at - started) / 1_000))
  return {
    elapsedSeconds: Math.min(elapsed, practiceIdleLimitSeconds),
    remainingSeconds: Math.max(0, practiceIdleLimitSeconds - elapsed),
  }
}
