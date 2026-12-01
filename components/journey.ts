/**
 * Chapter journeys: an 18-day guided read, chapter N on day N.
 * State lives in settings (no schema change):
 * - journey_start: ISO date (yyyy-mm-dd) the journey began, or "" if none.
 * - journey_done: number of completed journey days (0-18).
 *
 * A day completes when the user opens any verse of that day's chapter.
 * History already records every visit, so completion derives from visits:
 * this module only stores the lightweight counters.
 */

export const JOURNEY_DAYS = 18;

function isoDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseISO(s: string | null): Date | null {
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export interface JourneyState {
  /** 1-based day the user is on (capped at 18). */
  day: number;
  /** Chapter for the current day (day N -> chapter N). */
  chapter: number;
  /** Completed days. */
  done: number;
  total: number;
  finished: boolean;
}

export async function getJourney(
  getSetting: (key: string) => Promise<string | null>,
): Promise<JourneyState | null> {
  const startRaw = await getSetting("journey_start");
  const start = parseISO(startRaw);
  if (!start) return null;
  const done = Number(await getSetting("journey_done")) || 0;
  const day = Math.min(JOURNEY_DAYS, Math.max(1, daysBetween(start, new Date()) + 1));
  if (done >= JOURNEY_DAYS) {
    return { day: JOURNEY_DAYS, chapter: JOURNEY_DAYS, done, total: JOURNEY_DAYS, finished: true };
  }
  return { day, chapter: day, done, total: JOURNEY_DAYS, finished: false };
}

export async function startJourney(
  setSetting: (key: string, value: string) => Promise<void>,
): Promise<JourneyState> {
  const now = new Date();
  await setSetting("journey_start", isoDay(now));
  await setSetting("journey_done", "0");
  return { day: 1, chapter: 1, done: 0, total: JOURNEY_DAYS, finished: false };
}

export async function quitJourney(
  setSetting: (key: string, value: string) => Promise<void>,
): Promise<void> {
  await setSetting("journey_start", "");
  await setSetting("journey_done", "0");
}

/**
 * Advance the journey when the opened verse belongs to the current
 * journey day. Idempotent and monotonic. Returns the updated state
 * (or null when no journey is active).
 */
export async function maybeAdvanceJourney(
  getSetting: (key: string) => Promise<string | null>,
  setSetting: (key: string, value: string) => Promise<void>,
  chapter: number,
): Promise<JourneyState | null> {
  const j = await getJourney(getSetting);
  if (!j || j.finished) return j;
  if (chapter === j.chapter && j.done < j.day) {
    await setSetting("journey_done", String(j.done + 1));
    return { ...j, done: j.done + 1, finished: j.done + 1 >= JOURNEY_DAYS };
  }
  return j;
}
