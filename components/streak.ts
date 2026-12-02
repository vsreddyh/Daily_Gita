/**
 * Daily streak: consecutive calendar days (device local time) on which
 * the verse of the day was opened. Stored as two settings keys so no
 * schema migration is needed.
 */

import type { SettingResult } from "./SQLite";

function isoDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Strict yyyy-mm-dd check: a stored date that fails it is corrupt, not
 * "a different day" — callers must treat it as unreadable, not lapsed. */
function isIsoDay(s: string): boolean {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !m[1] || !m[2] || !m[3]) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return !Number.isNaN(d.getTime());
}

/**
 * Record opening the verse of the day. Idempotent within a day: opening
 * twice does not double-count. A missed day resets the count to 1.
 * Returns the current streak count, or null when the stored count is
 * unreadable (callers must not treat that as zero). Never writes on an
 * unreadable read — a transient failure must not reset a real streak.
 */
export async function recordStreakDay(
  getSetting: (key: string) => Promise<SettingResult>,
  setSetting: (key: string, value: string) => Promise<boolean>,
): Promise<number | null> {
  const now = new Date();
  const today = isoDay(now);
  const last = await getSetting("streak_last");
  if (!last.ok || last.value === null) {
    // No readable date: fresh installs (no stored count either) start at
    // 1, anything else is unreadable — never overwrite it.
    if (last.ok) {
      const count = await getSetting("streak_count");
      if (count.ok && count.value === null) {
        const wroteCount = await setSetting("streak_count", "1");
        const wroteLast = await setSetting("streak_last", today);
        return wroteCount && wroteLast ? 1 : null;
      }
    }
    return null;
  }
  if (!isIsoDay(last.value)) return null;
  if (last.value === today) {
    // Already recorded today; a missing or corrupt count must not zero
    // the display.
    const count = await getSetting("streak_count");
    if (!count.ok || count.value === null) return null;
    const n = Number(count.value);
    return Number.isNaN(n) ? null : n;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last.value === isoDay(yesterday)) {
    const count = await getSetting("streak_count");
    if (!count.ok || count.value === null) return null;
    const prev = Number(count.value);
    if (Number.isNaN(prev)) return null;
    const next = prev + 1;
    const wroteCount = await setSetting("streak_count", String(next));
    const wroteLast = await setSetting("streak_last", today);
    return wroteCount && wroteLast ? next : null;
  }
  // Lapsed: reset to 1 regardless of the old count.
  const wroteCount = await setSetting("streak_count", "1");
  const wroteLast = await setSetting("streak_last", today);
  return wroteCount && wroteLast ? 1 : null;
}

/** Current streak, or 0 when it has lapsed (last open was before
 * yesterday). A streak opened yesterday is still alive — opening today's
 * verse continues it. Returns 0 for a confirmed fresh install (no stored
 * keys at all), null when the stored values are unreadable (callers must
 * keep the old display, not zero it). */
export async function readStreak(
  getSetting: (key: string) => Promise<SettingResult>
): Promise<number | null> {
  const now = new Date();
  const last = await getSetting("streak_last");
  if (!last.ok) return null;
  if (last.value === null) {
    const count = await getSetting("streak_count");
    if (!count.ok || count.value !== null) return null;
    return 0;
  }
  const count = await getSetting("streak_count");
  if (!count.ok || count.value === null) return null;
  const n = Number(count.value);
  if (Number.isNaN(n)) return null;
  if (!isIsoDay(last.value)) return null;
  if (last.value === isoDay(now)) return n;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last.value === isoDay(yesterday)) return n;
  return 0;
}
