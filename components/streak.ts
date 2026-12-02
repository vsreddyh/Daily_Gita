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
 * Returns the current streak count.
 */
export async function recordStreakDay(
  getSetting: (key: string) => Promise<string | null>,
  setSetting: (key: string, value: string) => Promise<void>,
): Promise<number> {
  const now = new Date();
  const today = isoDay(now);
  const last = await getSetting("streak_last");
  if (last === today) {
    return Number(await getSetting("streak_count")) || 0;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const prev = Number(await getSetting("streak_count")) || 0;
  const next = last === isoDay(yesterday) ? prev + 1 : 1;
  await setSetting("streak_count", String(next));
  await setSetting("streak_last", today);
  return next;
}

/** Current streak, or 0 when it has lapsed (last open was before
 * yesterday). A streak opened yesterday is still alive — opening today's
 * verse continues it. Returns null when the stored count is unreadable
 * (callers must keep the old display, not zero it). */
export async function readStreak(
  getSetting: (key: string) => Promise<string | null>
): Promise<number | null> {
  const now = new Date();
  const last = await getSetting("streak_last");
  const countRaw = await getSetting("streak_count");
  if (last === null) {
    // Fresh installs have neither key; a stored count with no date is a
    // partial read, not a zero streak.
    return countRaw === null ? 0 : null;
  }
  if (countRaw === null) return null;
  const count = Number(countRaw) || 0;
  if (last === isoDay(now)) return count;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last === isoDay(yesterday)) return count;
  return 0;
}
