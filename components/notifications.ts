import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import {
  definitionFor,
  type Language,
  type Verse,
} from "./SQLite";

export const CHANNEL_ID = "daily-gita";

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

function verseContent(v: Verse, lang: Language) {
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
 * Daily = one dated notification per day for the next 14 days (each with
 * that day's verse). Hourly = one repeating hourly trigger. Safe to call on
 * every launch: old schedules are cancelled first.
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
      const today = await deps.getVerseForDate(new Date());
      if (!today) return;
      const { title, body, data } = verseContent(today, lang);
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 3600,
          repeats: true,
          channelId: CHANNEL_ID,
        },
      });
      return;
    }

    const hour = Number((await deps.getSetting("notif_hour")) ?? "7");
    const minute = Number((await deps.getSetting("notif_minute")) ?? "0");
    for (let i = 0; i < 14; i++) {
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
  } catch (error) {
    console.error("Error resyncing notifications:", error);
  }
}

/** One-off verse notification ~10s out, so the user can see/hear it now. */
export async function scheduleTestNotification(
  deps: NotifDeps,
): Promise<boolean> {
  try {
    await ensureChannel();
    const lang = langOf(await deps.getSetting("language"));
    const v = await deps.getVerseForDate(new Date());
    if (!v) return false;
    const { title, body, data } = verseContent(v, lang);
    const at = new Date(Date.now() + 15_000);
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
