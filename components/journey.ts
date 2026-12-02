/**
 * Chapter journeys: an 18-day guided read, one chapter per calendar day.
 * State lives in settings (no schema change):
 * - journey_start: ISO date (yyyy-mm-dd) the journey began, or "" if none.
 * - journey_done: number of completed chapters (0-18).
 * - journey_last: ISO date of the most recent advance, or "" if none.
 *
 * Completion is tracked by the counter, advanced only when the next
 * unread chapter is opened on a new calendar day. History rows are
 * the audit trail (each opening is recorded with source "journey"),
 * but clearing history never touches journey progress.
 */

import type { SettingResult } from "./SQLite";

export const JOURNEY_DAYS = 18;

function isoDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseISO(s: string | null): Date | null {
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const day = Number(m[3]);
  // Reject out-of-range parts the Date constructor would silently roll
  // over (e.g. month 13, Feb 30): corrupt values must read as unreadable,
  // never as a fabricated journey day.
  const d = new Date(y, mo - 1, day);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null;
  return d;
}

function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export interface JourneyState {
  /** 1-based calendar day of the journey (capped at 18). */
  day: number;
  /** Next unread chapter (capped at 18). Sequential: no skipping. */
  chapter: number;
  /** Completed chapters. */
  done: number;
  total: number;
  finished: boolean;
}

/**
 * Reads the journey, distinguishing "no journey" (null) from a failed or
 * partial read (undefined). A start date is always written alongside its
 * counter, so a missing start with a present counter — or a present start
 * with an unreadable counter — means the read failed, not Day 1.
 * Callers must keep old state on undefined, never overwrite with it.
 */
export async function getJourney(
  getSetting: (key: string) => Promise<SettingResult>,
): Promise<JourneyState | null | undefined> {
  const startRes = await getSetting("journey_start");
  if (!startRes.ok) return undefined;
  const start = parseISO(startRes.value);
  if (!start) {
    if (startRes.value !== null) return undefined; // corrupt start value
    const doneRes = await getSetting("journey_done");
    const lastRes = await getSetting("journey_last");
    if (!doneRes.ok || !lastRes.ok) return undefined;
    if (doneRes.value !== null || (lastRes.value !== null && lastRes.value !== "")) return undefined;
    return null;
  }
  const doneRes = await getSetting("journey_done");
  if (!doneRes.ok || doneRes.value === null) return undefined;
  const done = Number(doneRes.value);
  // Present-but-corrupt counts are unreadable, not zero — fabricating
  // Day 1 progress from them would overwrite real progress downstream.
  if (Number.isNaN(done)) return undefined;
  const day = Math.min(JOURNEY_DAYS, Math.max(1, daysBetween(start, new Date()) + 1));
  if (done >= JOURNEY_DAYS) {
    return { day: JOURNEY_DAYS, chapter: JOURNEY_DAYS, done, total: JOURNEY_DAYS, finished: true };
  }
  // Next unread chapter, sequential: no skipping ahead.
  return { day, chapter: Math.min(done + 1, JOURNEY_DAYS), done, total: JOURNEY_DAYS, finished: false };
}

export async function startJourney(
  setSetting: (key: string, value: string) => Promise<boolean>,
): Promise<JourneyState | null> {
  const now = new Date();
  const started = await setSetting("journey_start", isoDay(now));
  const zeroed = await setSetting("journey_done", "0");
  const unstamped = await setSetting("journey_last", "");
  // Never claim a journey that didn't land: callers must surface the
  // failure instead of showing Day 1 progress that will vanish.
  if (!started || !zeroed || !unstamped) return null;
  return { day: 1, chapter: 1, done: 0, total: JOURNEY_DAYS, finished: false };
}

/**
 * Advance exactly one chapter: the next unread one in order
 * (chapter === done + 1), and at most once per calendar day.
 * Opening a later chapter early, re-opening the same chapter, or
 * binge-reading several chapters in one day never counts more than the
 * day's single chapter. Idempotent and monotonic.
 */
export interface AdvanceOutcome {
  /** The journey after the attempt (null = none, undefined = unreadable). */
  journey: JourneyState | null | undefined;
  /** True only when an advance was attempted but did not land. */
  failed: boolean;
}

export async function maybeAdvanceJourney(
  getSetting: (key: string) => Promise<SettingResult>,
  setSetting: (key: string, value: string) => Promise<boolean>,
  chapter: number,
): Promise<AdvanceOutcome> {
  const j = await getJourney(getSetting);
  // No journey (or a finished one) is not a failure — only unreadable
  // state is.
  if (j === undefined) return { journey: j, failed: true };
  if (j === null || j.finished) return { journey: j, failed: false };
  // An unreadable last-advance date means unknown, not "not today":
  // never advance on uncertainty (fresh journeys always write "").
  const lastAdvance = await getSetting("journey_last");
  if (!lastAdvance.ok) return { journey: j, failed: true };
  if (chapter === j.done + 1 && lastAdvance.value !== isoDay(new Date())) {
    const done = j.done + 1;
    // Last first: if the count write fails afterwards, the stored date
    // still blocks a second advance the same day (monotonicity holds;
    // the day is lost instead of double-counted and a retry is safe).
    const wroteLast = await setSetting("journey_last", isoDay(new Date()));
    const wroteDone = wroteLast && await setSetting("journey_done", String(done));
    // A failed write advances nothing — failed is set so callers surface
    // it instead of treating the day as counted.
    if (!wroteDone || !wroteLast) return { journey: j, failed: true };
    return { journey: { ...j, done, chapter: Math.min(done + 1, JOURNEY_DAYS), finished: done >= JOURNEY_DAYS }, failed: false };
  }
  return { journey: j, failed: false };
}
