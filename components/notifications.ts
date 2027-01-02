import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import {
  definitionFor,
  type Language,
  type Verse,
} from "./SQLite";

export const CHANNEL_ID = "daily-gita";
export const NOTIF_TIMES_KEY = "notif_times";
export const MAX_DAILY_TIMES = 12;

export type DailyTime = { hour: number; minute: number };

const DEFAULT_TIME: DailyTime = { hour: 7, minute: 0 };
// Below the platform pending-notification cap of 64 to leave room for
// one-off alarms such as the test notification.
const MAX_PENDING_ALARMS = 60;

/**
 * Validated notification-time parts. Blank, missing or garbage keys fall
 * back to the 7:00 AM default instead of `Number("") === 0` retiming the
 * schedule to midnight (or `NaN` producing Invalid Dates and zero
 * alarms). Single place both the schedule (`resyncNotifications`) and
 * the Settings display read through, so the two can never diverge.
 */
function parseTimePart(raw: string | null, max: number, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < max ? n : fallback;
}

export function parseNotifHour(raw: string | null): number {
  return parseTimePart(raw, 24, 7);
}

export function parseNotifMinute(raw: string | null): number {
  return parseTimePart(raw, 60, 0);
}

function timeKey(t: DailyTime): string {
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

function normalizeTimes(times: DailyTime[]): DailyTime[] {
  const seen = new Set<string>();
  const out: DailyTime[] = [];
  for (const t of times) {
    if (!Number.isInteger(t.hour) || t.hour < 0 || t.hour >= 24) continue;
    if (!Number.isInteger(t.minute) || t.minute < 0 || t.minute >= 60) continue;
    const key = timeKey(t);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ hour: t.hour, minute: t.minute });
  }
  out.sort(
    (a: DailyTime, b: DailyTime): number =>
      a.hour * 60 + a.minute - (b.hour * 60 + b.minute),
  );
  return out.slice(0, MAX_DAILY_TIMES);
}

/** Parses the persisted JSON array of 24h "HH:MM" strings.
 * Returns null when the key is missing or corrupted, so callers can
 * fall back to the legacy single-time keys. */
function parseTimesList(raw: string | null): DailyTime[] | null {
  if (raw === null || raw.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const times: DailyTime[] = [];
  for (const item of parsed) {
    if (typeof item !== "string") return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(item.trim());
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    times.push({ hour, minute });
  }
  return normalizeTimes(times);
}

/** Reads all daily times, migrating the legacy notif_hour/notif_minute
 * pair on first run so an existing schedule stays intact as entry one. */
export async function readDailyTimes(
  getSetting: (key: string) => Promise<string | null>,
): Promise<DailyTime[]> {
  const stored = parseTimesList(await getSetting(NOTIF_TIMES_KEY));
  if (stored !== null) return stored;
  const [h, m] = await Promise.all([
    getSetting("notif_hour"),
    getSetting("notif_minute"),
  ]);
  return [{ hour: parseNotifHour(h), minute: parseNotifMinute(m) }];
}

/** Persists the daily times list and keeps the legacy keys pointed at
 * the earliest time for compatibility with older readers. */
export async function writeDailyTimes(
  setSetting: (key: string, value: string) => Promise<void>,
  times: DailyTime[],
): Promise<DailyTime[]> {
  const normalized = normalizeTimes(times);
  await setSetting(
    NOTIF_TIMES_KEY,
    JSON.stringify(normalized.map(timeKey)),
  );
  const first = normalized[0] ?? DEFAULT_TIME;
  await setSetting("notif_hour", String(first.hour));
  await setSetting("notif_minute", String(first.minute));
  return normalized;
}

export interface NotifDeps {
  getSetting: (key: string) => Promise<string | null>;
  setSetting: (key: string, value: string) => Promise<void>;
  getVerseForDate: (date: Date) => Promise<Verse | null>;
}

export async function ensureChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Daily verses",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#B7BA00",
  });
}

function verseContent(v: Verse, lang: Language): {
  title: string;
  body: string;
  data: { chapter: string; verse: string };
  android: { channelId: string };
} {
  const def = definitionFor(v, lang);
  const trimmed =
    def.length > 140 ? def.slice(0, 137).trimEnd() + "…" : def;
  return {
    title: `Chapter ${v.chapter} · Verse ${v.verse}`,
    body: `${trimmed} — tap to read.`,
    data: { chapter: String(v.chapter), verse: String(v.verse) },
    android: { channelId: CHANNEL_ID },
  };
}

function langOf(value: string | null): Language {
  return value === "hi" || value === "te" ? value : "en";
}

/**
 * Rebuilds the whole notification schedule from the stored preferences.
 * Daily = one dated notification per configured time per day for the next
 * 14 days (shortened when needed to stay under the platform pending cap),
 * each with that day's verse. Hourly = one dated alarm per hour for the
 * next 48h (each with its calendar day's verse, so it rotates daily).
 * Safe to call on every launch or preference change: old schedules are
 * cancelled first, so deleted slots stop firing.
 */
export async function resyncNotifications(deps: NotifDeps): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    const enabled = await deps.getSetting("notif_enabled");
    if (enabled !== "1") return;
    const lang = langOf(await deps.getSetting("language"));
    const freq = (await deps.getSetting("notif_freq")) ?? "daily";
    await ensureChannel();

    if (freq === "hourly") {
      // One dated alarm per hour for the next 48h (under the 64-pending
      // cap), each carrying its calendar day's verse so it truly rotates
      // each day. Resync on app launch extends the window.
      const start = new Date();
      start.setMinutes(0, 0, 0);
      for (let h = 1; h <= 48; h++) {
        const at = new Date(start.getTime() + h * 3_600_000);
        const v = await deps.getVerseForDate(at);
        if (!v) continue;
        const { title, body, data } = verseContent(v, lang);
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data, sound: true },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: at,
            channelId: CHANNEL_ID,
          },
        });
      }
      return;
    }

    const times = await readDailyTimes(deps.getSetting);
    if (times.length === 0) return;
    // Keep total pending alarms under the platform cap of 64 regardless
    // of how many times are configured.
    const planned = times.slice(0, MAX_PENDING_ALARMS);
    const days = Math.max(1, Math.min(14, Math.floor(MAX_PENDING_ALARMS / planned.length)));
    for (let i = 0; i < days; i++) {
      for (const { hour, minute } of planned) {
        const at = new Date();
        at.setDate(at.getDate() + i);
        at.setHours(hour, minute, 0, 0);
        if (at.getTime() <= Date.now() + 60_000) continue;
        const v = await deps.getVerseForDate(at);
        if (!v) continue;
        const { title, body, data } = verseContent(v, lang);
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data, sound: true },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: at,
            channelId: CHANNEL_ID,
          },
        });
      }
    }
  } catch (error) {
    console.error("Error resyncing notifications:", error);
  }
}

/** One-off verse notification ~2s out, so the user can see/hear it now.
 * A short DATE trigger (not immediate) keeps the channel/sound/payload
 * path identical to the daily schedule; the app's notification handler
 * shows the banner even in the foreground. */
export async function scheduleTestNotification(
  deps: NotifDeps,
): Promise<boolean> {
  try {
    await ensureChannel();
    const lang = langOf(await deps.getSetting("language"));
    const v = await deps.getVerseForDate(new Date());
    if (!v) return false;
    const { title, body, data } = verseContent(v, lang);
    const at = new Date(Date.now() + 2_000);
    await Notifications.scheduleNotificationAsync({
      content: { title: `Test · ${title}`, body, data, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: CHANNEL_ID,
      },
    });
    return true;
  } catch (error) {
    console.error("Error scheduling test notification:", error);
    return false;
  }
}
