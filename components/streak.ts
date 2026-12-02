/**
 * Daily streak: consecutive calendar days (device local time) on which
 * the verse of the day was opened. Stored as two settings keys so no
 * schema migration is needed.
 */

function isoDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Record opening the verse of the day. Idempotent within a day: opening
 * twice does not double-count. A missed day resets the count to 1.
 * Returns the current streak count, or null when the stored count is
 * unreadable (callers must not treat that as zero). Never writes on an
 * unreadable read — a transient failure must not reset a real streak.
 */
export async function recordStreakDay(
  getSetting: (key: string) => Promise<string | null>,
  setSetting: (key: string, value: string) => Promise<void>,
): Promise<number | null> {
  const now = new Date();
  const today = isoDay(now);
  const last = await getSetting("streak_last");
  if (last === null) {
    // Fresh install (no keys yet) starts at 1; a stored count with no
    // date is a partial read — never overwrite it. On a total read
    // failure the write below fails silently and the next open retries.
    const countRaw = await getSetting("streak_count");
    if (countRaw !== null) return null;
    await setSetting("streak_count", "1");
    await setSetting("streak_last", today);
    return 1;
  }
  if (last === today) {
    // Already recorded today; a missing count must not zero the display.
    const countRaw = await getSetting("streak_count");
    return countRaw === null ? null : Number(countRaw) || 0;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last === isoDay(yesterday)) {
    const countRaw = await getSetting("streak_count");
    if (countRaw === null) return null;
    const next = (Number(countRaw) || 0) + 1;
    await setSetting("streak_count", String(next));
    await setSetting("streak_last", today);
    return next;
  }
  // Lapsed: reset to 1 regardless of the old count.
  await setSetting("streak_count", "1");
  await setSetting("streak_last", today);
  return 1;
}

/** Current streak, or 0 when it has lapsed (last open was before
 * yesterday). A streak opened yesterday is still alive — opening today's
 * verse continues it. Returns null when no stored date exists or the
 * stored values are unreadable (callers must keep the old display, not
 * zero it; fresh installs keep their initial 0). */
export async function readStreak(
  getSetting: (key: string) => Promise<string | null>
): Promise<number | null> {
  const now = new Date();
  const last = await getSetting("streak_last");
  if (last === null) return null;
  const countRaw = await getSetting("streak_count");
  if (countRaw === null) return null;
  const count = Number(countRaw) || 0;
  if (last === isoDay(now)) return count;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last === isoDay(yesterday)) return count;
  return 0;
}
