import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, type AppStateStatus } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Spinner } from "../../components/gluestack/spinner";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";
import { FIRST_LAUNCH_DONE_KEY, LAST_VERSE_DATE_KEY, LAST_VERSE_KEY, useDB, type Verse } from "../../components/SQLite";
import { resyncNotifications } from "../../components/notifications";
import { recordStreakDay } from "../../components/streak";
import { maybeAdvanceJourney } from "../../components/journey";
import { pushVerseToWidget } from "../../components/widget";
import { useLanguage } from "../../components/LanguageContext";
import { Eyebrow, Screen, TopBar } from "../../components/ui";
import { palette } from "../../components/theme";
import { VerseActions, VerseCard } from "../../components/VerseCard";

function todayLine(): string {
  return new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/** The only verse screen: plain cold start reopens the last-read verse
 * (Chapter 1 Verse 1 on a fresh install, verse of the day when the last
 * read was another day); params from search, history, notifications or
 * the widget open that verse instead. */
export default function Home(): React.JSX.Element {
  const params = useLocalSearchParams<{
    chapter?: string;
    verse?: string;
    from?: string;
  }>();
  const { getVerse, getAdjacentVerse, getVerseOfDay, getVerseForDate, recordVisit, getSetting, setSetting, tryGetSetting, trySetSetting } =
    useDB();
  const { language } = useLanguage();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Verse of the day as "chapter.verse", for the Today affordance below.
  const [todayKey, setTodayKey] = useState<string | null>(null);
  const shotRef = useRef<ViewShotRef | null>(null);
  // Set once the first load finishes; the focus refresh below must not
  // fire before that or it would double-load on mount.
  const initialized = useRef(false);
  const router = useRouter();
  // Mirrors the displayed verse: guards the default path (never clobber
  // an on-screen verse) and bad-link fallback (only fresh starts fall
  // back; in-session taps keep the current verse).
  const verseRef = useRef<Verse | null>(null);

  // Keep the home-screen widget in sync with whatever verse is on screen.
  useEffect((): void => {
    if (verse) {
      void pushVerseToWidget(verse, language);
    }
  }, [verse, language]);

  const show = useCallback(
    async (
      chapter: number,
      verseNum: number,
      source: string,
      record: boolean = true,
      persistLast: boolean = true,
    ): Promise<boolean> => {
      const v = await getVerse(chapter, verseNum);
      if (!v) {
        // Keep the last good verse on screen so a bad link never bricks
        // Home; the error clears on the next successful load.
        setError("Verse not found.");
        return false;
      }
      setError(null);
      setVerse(v);
      verseRef.current = v;
      const key = `${v.chapter}.${v.verse}`;
      // Progress write failures accumulate instead of overwriting each
      // other, so a combined failure still shows every message.
      const progressErrors: string[] = [];
      // Automatic displays (cold-start default, midnight rollover) don't
      // create history entries, or Clear History could never stick.
      // A failed visit write is surfaced below like the other progress
      // writes instead of implying it landed.
      if (record) {
        const visitOk = await recordVisit(v.chapter, v.verse, source);
        if (!visitOk) {
          progressErrors.push("Couldn't record this visit. Reopen this verse to try again.");
        }
      }
      // Skip persisting when the stored last-read couldn't be read: a
      // VOTD fallback must never overwrite a verse it never saw. A
      // failed write is surfaced like the journey path below.
      if (persistLast) {
        const wroteVerse = await trySetSetting(LAST_VERSE_KEY, key);
        const wroteDate = await trySetSetting(LAST_VERSE_DATE_KEY, new Date().toDateString());
        if (!wroteVerse || !wroteDate) {
          progressErrors.push("Couldn't remember this verse. Reopen it to try again.");
        }
      }
      // Resolve today's verse for the Today affordance. Streak recording
      // happens on app open/foreground, independent of the verse shown.
      const today = await getVerseOfDay();
      if (today) {
        setTodayKey(`${today.chapter}.${today.verse}`);
      }
      // Journey days are counted only once the chapter opener is actually
      // on screen — a failed display must not consume the day, so retrying
      // Continue re-resolves the same chapter instead of skipping it.
      // Only a failed write attempt errors: no journey (or nothing due)
      // is not a failure.
      if (source === "journey") {
        const advanced = await maybeAdvanceJourney(tryGetSetting, trySetSetting, v.chapter);
        if (advanced.failed) {
          progressErrors.push("Couldn't advance your journey. Reopen this chapter to try again.");
        }
      }
      if (progressErrors.length > 0) {
        setError(progressErrors.join(" "));
      }
      return true;
    },
    [getVerse, getVerseOfDay, recordVisit, tryGetSetting, trySetSetting],
  );

  // The streak counts app opens, not verse-of-the-day views: record on
  // mount and whenever the app returns to the foreground. recordStreakDay
  // is idempotent within a day, so repeats are harmless and a failed
  // write is retried on the next activation.
  const recordOpenStreak = useCallback(async (): Promise<void> => {
    const msg = "Couldn't record today's streak. Reopen the app to try again.";
    const recorded = await recordStreakDay(tryGetSetting, trySetSetting);
    if (recorded !== null) {
      setError((prev: string | null): string | null =>
        prev ? prev.replace(msg, "").trim() || null : null,
      );
      return;
    }
    setError((prev: string | null): string =>
      prev && prev.includes(msg) ? prev : prev ? `${prev} ${msg}` : msg,
    );
  }, [tryGetSetting, trySetSetting]);

  useEffect((): (() => void) => {
    let cancelled = false;
    // Defer to a microtask so any error UI update is never synchronous
    // with the effect body.
    void Promise.resolve().then((): void => {
      if (!cancelled) void recordOpenStreak();
    });
    const sub = AppState.addEventListener(
      "change",
      (state: AppStateStatus): void => {
        if (state === "active") void recordOpenStreak();
      },
    );
    return (): void => {
      cancelled = true;
      sub.remove();
    };
  }, [recordOpenStreak]);

  useFocusEffect(
    useCallback((): (() => void) => {
      // Tabs stay mounted: an app left open across midnight would keep
      // yesterday's verse under today's date. Roll forward to the verse
      // of the day, but only when nothing was read today
      // (LAST_VERSE_DATE_KEY tracks the read date, not the verse's date)
      // — same-day browsing is left alone.
      void (async (): Promise<void> => {
        if (!initialized.current) return;
        const [lastDate, today] = await Promise.all([
          tryGetSetting(LAST_VERSE_DATE_KEY),
          getVerseOfDay(),
        ]);
        // Roll only on a confirmed read of another day: a null value
        // means history was explicitly cleared (don't yank the on-screen
        // verse), and a failed read means unknown (don't guess).
        if (today && lastDate.ok && lastDate.value !== null && lastDate.value !== new Date().toDateString()) {
          await show(today.chapter, today.verse, "today", false);
        }
      })();
      return (): void => {};
    }, [tryGetSetting, getVerseOfDay, show]),
  );

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      void resyncNotifications({ getSetting, setSetting, getVerseForDate });
      // Persist the one-time launch marker only once a launch has actually
      // resolved with a verse on screen. The marker is what tells a later
      // Clear History apart from a fresh install, so it is re-read first:
      // a present marker needs nothing, and a failed read is unknown, never
      // "missing" (a transient DB failure must not consume the marker and
      // suppress the fresh-install default forever). A failed write is
      // surfaced like the progress errors in show(), but only once.
      let markerErrorShown = false;
      const markLaunched = async (): Promise<void> => {
        const marker = await tryGetSetting(FIRST_LAUNCH_DONE_KEY);
        if (!marker.ok || marker.value !== null) return;
        const wrote = await trySetSetting(FIRST_LAUNCH_DONE_KEY, "1");
        if (wrote || markerErrorShown || cancelled) return;
        markerErrorShown = true;
        const msg =
          "Couldn't save first-launch state. Clear History may open Chapter 1 Verse 1 again.";
        setError((prev: string | null): string =>
          prev ? `${prev} ${msg}` : msg,
        );
      };
      const showDefault = async (reassertError: boolean): Promise<void> => {
        // Never clobber an on-screen verse: after consumed params are
        // cleared the effect re-runs param-less, and that re-run must be
        // a no-op. Fresh starts (nothing displayed) always load.
        if (verseRef.current !== null) {
          initialized.current = true;
          return;
        }
        // Last-read is only current if read today; a new day surfaces the
        // verse of the day instead. Automatic displays don't record
        // history entries. Reads use the tri-state getter: a failed read
        // falls back to VOTD without persisting, so it can never overwrite
        // an unseen last-read. The one-time first-launch marker is read
        // alongside them: Clear History removes last-read but keeps the
        // marker, so only a launch with all three confirmed missing is a
        // genuine fresh install.
        const [lastRaw, lastDate, firstLaunch, today] = await Promise.all([
          tryGetSetting(LAST_VERSE_KEY),
          tryGetSetting(LAST_VERSE_DATE_KEY),
          tryGetSetting(FIRST_LAUNCH_DONE_KEY),
          getVerseOfDay(),
        ]);
        if (cancelled) return;
        const todayStr = new Date().toDateString();
        const lastReadable = lastRaw.ok && lastDate.ok;
        // A resolved launch needs every settings read that decides what to
        // show to have succeeded; otherwise the marker is left for a later
        // launch instead of being consumed by a transient failure.
        const readsOk = lastReadable && firstLaunch.ok;
        const m =
          lastReadable && typeof lastRaw.value === "string"
            ? lastRaw.value.match(/^(\d+)\.(\d+)$/)
            : null;
        if (m && m[1] && m[2] && lastDate.value === todayStr) {
          if (await show(Number(m[1]), Number(m[2]), "history", false)) {
            if (readsOk) await markLaunched();
            initialized.current = true;
            return;
          }
          if (cancelled) return;
        }
        // Fresh install: both last-read keys and the marker confirmed
        // missing (a failed read is unknown, not fresh). Start at the
        // beginning instead of the verse of the day, and persist it
        // through the normal last-read path so the next launch reopens it
        // rather than looking fresh again. The streak is recorded on app
        // open regardless of which verse is shown.
        const freshInstall =
          lastReadable &&
          firstLaunch.ok &&
          lastRaw.value === null &&
          lastDate.value === null &&
          firstLaunch.value === null;
        if (freshInstall) {
          if (await show(1, 1, "default", false, true)) {
            // A bad link still fell back to content; keep its error.
            if (reassertError && !cancelled) {
              setError("Verse not found.");
            }
            await markLaunched();
            initialized.current = true;
            return;
          }
          if (cancelled) return;
        }
        if (today) {
          await show(today.chapter, today.verse, "today", false, lastReadable);
        } else if (!cancelled) {
          setVerse(null);
          verseRef.current = null;
          setError("Could not load verses from the database.");
        }
        // A bad link falls back to content above; re-assert its error so
        // testing a bad widget/notification number doesn't look like success.
        if (reassertError && !cancelled) {
          setError("Verse not found.");
        }
        // Only a resolved launch marks: a verse actually on screen with
        // healthy reads. A failed verse load or settings read leaves the
        // one-time marker untouched, so a transient DB failure can never
        // suppress 1.1 on a later confirmed fresh install.
        if (readsOk && verseRef.current !== null && !cancelled) {
          await markLaunched();
        }
        initialized.current = true;
      };
      const ch = params.chapter ? Number(params.chapter) : NaN;
      const vs = params.verse ? Number(params.verse) : NaN;
      const from = typeof params.from === "string" ? params.from : "link";
      // Any of the link params present counts as a verse-link attempt —
      // a partial/malformed link is a failed attempt, not a plain launch.
      const hasLink =
        params.chapter !== undefined ||
        params.verse !== undefined ||
        params.from !== undefined;
      // Consuming a handled link so Prev/Next, the Today button, and
      // remounts can't snap back to it. Only called with a verse on
      // screen, so the clearing re-run hits the default-path guard.
      const consumeLink = (): void => {
        router.setParams({ chapter: undefined, verse: undefined, from: undefined });
      };
      if (hasLink && (!Number.isInteger(ch) || !Number.isInteger(vs))) {
        // Malformed link: same handling as an unknown id — fresh starts
        // fall back to content with the error kept, in-session taps keep
        // the current verse with the error set.
        if (verseRef.current === null && !cancelled) {
          await showDefault(true);
        } else if (!cancelled) {
          setError("Verse not found.");
        }
        initialized.current = true;
        if (!cancelled && verseRef.current !== null) {
          consumeLink();
        }
        return;
      }
      if (Number.isInteger(ch) && Number.isInteger(vs)) {
        const ok = await show(ch, vs, from);
        initialized.current = true;
        // A valid link that actually showed a verse resolves the launch
        // too: on a first launch, skipping the marker would make a later
        // Clear History look like a fresh install and reopen 1.1 instead
        // of the verse of the day. markLaunched re-reads before writing
        // and does nothing when the marker is present or unknown.
        if (ok && !cancelled) {
          await markLaunched();
        }
        if (!cancelled && verseRef.current !== null) {
          // Settled with a verse on screen (newly shown or pre-existing).
          consumeLink();
        }
        if (!ok && !cancelled && verseRef.current === null) {
          // Fresh-start bad link: fall back to content but keep the error
          // so a bad widget/notification number doesn't look like success.
          // In-session taps keep the current verse (set by show) instead.
          await showDefault(true);
          if (!cancelled && verseRef.current !== null) {
            consumeLink();
          }
        }
        return;
      }
      if (!cancelled) {
        await showDefault(false);
      }
    })();
    return (): void => {
      cancelled = true;
    };
    // show/recordVisit/getSetting/setSetting/getVerseForDate/getVerseOfDay
    // close over the stable sqlite context; only route params retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.chapter, params.verse, params.from, router]);

  const openToday = (): void => {
    void (async (): Promise<void> => {
      const today = await getVerseOfDay();
      if (today) {
        await show(today.chapter, today.verse, "today");
      } else {
        setError("Could not load verses from the database.");
      }
    })();
  };

  const step = (dir: 1 | -1): void => {
    if (!verse) return;
    void (async (): Promise<void> => {
      const adj = await getAdjacentVerse(verse.chapter, verse.verse, dir);
      if (adj === null) {
        setError("Verse not found.");
        return;
      }
      await show(adj.chapter, adj.verse, "browse");
    })();
  };

  // In-app path back to the verse of the day after browsing away from it.
  const showTodayButton =
    verse !== null &&
    todayKey !== null &&
    `${verse.chapter}.${verse.verse}` !== todayKey;

  return (
    <Screen>
      <TopBar
        title="Daily Gita"
        right={
          showTodayButton ? (
            <Pressable
              onPress={openToday}
              accessibilityRole="button"
              accessibilityLabel="Open today's verse"
              hitSlop={10}
            >
              <Text
                numberOfLines={1}
                style={{ color: palette.gold, fontSize: 14, fontWeight: "600" }}
              >
                Today
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      {error ? (
        <HStack
          className="mx-5 mt-2.5 items-center gap-2 rounded-xl border p-3"
          style={{
            backgroundColor: "rgba(228, 105, 94, 0.12)",
            borderColor: "rgba(228, 105, 94, 0.4)",
          }}
        >
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={palette.danger}
          />
          <Text
            className="flex-1"
            style={{ color: "#F0938A", fontSize: 14 }}
          >
            {error}
          </Text>
        </HStack>
      ) : null}

      {!verse ? (
        <Box className="flex-1 items-center justify-center">
          <Spinner size="large" color={palette.gold} />
        </Box>
      ) : (
        <Box className="flex-1">
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {/* This block doubles as the share image: ViewShot captures
            exactly what is on screen, so a shared PNG can never be blank
            (unlike an off-screen duplicate that might never lay out). */}
            <ViewShot
              ref={shotRef}
              style={{ backgroundColor: palette.bg }}
            >
              <Eyebrow>
                {todayLine()} · Chapter {verse.chapter} · Verse {verse.verse}
              </Eyebrow>
              <VerseCard verse={verse} />
            </ViewShot>

            <VerseActions verse={verse} shotRef={shotRef} />
          </ScrollView>

          {/* Sticky footer: browsing stays one tap away however long the
          verse or translation runs, and the share ViewShot never includes it. */}
          <HStack className="gap-2.5 px-5 pb-3 pt-2">
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl border"
              style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
              onPress={(): void => step(-1)}
              accessibilityRole="button"
              accessibilityLabel="Previous verse"
            >
              <Ionicons name="chevron-back" size={20} color={palette.gold} />
              <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>
                Prev
              </Text>
            </Pressable>
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl border"
              style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
              onPress={(): void => step(1)}
              accessibilityRole="button"
              accessibilityLabel="Next verse"
            >
              <Text style={{ color: palette.ink, fontSize: 14, fontWeight: "600" }}>
                Next
              </Text>
              <Ionicons name="chevron-forward" size={20} color={palette.gold} />
            </Pressable>
          </HStack>
        </Box>
      )}
    </Screen>
  );
}
