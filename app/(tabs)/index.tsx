import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Spinner } from "../../components/gluestack/spinner";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";
import { LAST_VERSE_DATE_KEY, LAST_VERSE_KEY, useDB, type Verse } from "../../components/SQLite";
import { resyncNotifications } from "../../components/notifications";
import { recordStreakDay } from "../../components/streak";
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
 * (verse of the day on fresh installs, or when the last read was another
 * day); params from search, history, notifications or the widget open
 * that verse instead. */
export default function Home(): React.JSX.Element {
  const params = useLocalSearchParams<{
    chapter?: string;
    verse?: string;
    from?: string;
  }>();
  const { getVerse, getAdjacentVerse, getVerseOfDay, getVerseForDate, recordVisit, getSetting, setSetting } =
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
      const key = `${v.chapter}.${v.verse}`;
      // Automatic displays (cold-start default, midnight rollover) don't
      // create history entries, or Clear History could never stick.
      if (record) {
        await recordVisit(v.chapter, v.verse, source);
      }
      await setSetting(LAST_VERSE_KEY, key);
      await setSetting(LAST_VERSE_DATE_KEY, new Date().toDateString());
      // Opening the verse of the day keeps the streak alive.
      const today = await getVerseOfDay();
      if (today) {
        setTodayKey(`${today.chapter}.${today.verse}`);
        if (`${today.chapter}.${today.verse}` === key) {
          await recordStreakDay(getSetting, setSetting);
        }
      }
      return true;
    },
    [getVerse, getVerseOfDay, recordVisit, getSetting, setSetting],
  );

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
          getSetting(LAST_VERSE_DATE_KEY),
          getVerseOfDay(),
        ]);
        if (today && lastDate !== new Date().toDateString()) {
          await show(today.chapter, today.verse, "today", false);
        }
      })();
      return (): void => {};
    }, [getSetting, getVerseOfDay, show]),
  );

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      void resyncNotifications({ getSetting, setSetting, getVerseForDate });
      const showDefault = async (): Promise<void> => {
        // Last-read is only current if read today; a new day (or a fresh
        // install) surfaces the verse of the day instead. Automatic
        // displays don't record history entries.
        const [lastRaw, lastDate, today] = await Promise.all([
          getSetting(LAST_VERSE_KEY),
          getSetting(LAST_VERSE_DATE_KEY),
          getVerseOfDay(),
        ]);
        if (cancelled) return;
        const m = typeof lastRaw === "string" ? lastRaw.match(/^(\d+)\.(\d+)$/) : null;
        if (m && m[1] && m[2] && lastDate === new Date().toDateString()) {
          if (await show(Number(m[1]), Number(m[2]), "history", false)) {
            initialized.current = true;
            return;
          }
          if (cancelled) return;
        }
        if (today) {
          await show(today.chapter, today.verse, "today", false);
        } else if (!cancelled) {
          setVerse(null);
          setError("Could not load verses from the database.");
        }
        initialized.current = true;
      };
      const ch = params.chapter ? Number(params.chapter) : NaN;
      const vs = params.verse ? Number(params.verse) : NaN;
      if (Number.isInteger(ch) && Number.isInteger(vs)) {
        if (await show(ch, vs, typeof params.from === "string" ? params.from : "link")) {
          initialized.current = true;
          return;
        }
        // Bad link: fall back to last-read/VOTD instead of a dead screen.
        if (!cancelled) {
          await showDefault();
        }
        return;
      }
      if (!cancelled) {
        await showDefault();
      }
    })();
    return (): void => {
      cancelled = true;
    };
    // show/recordVisit/getSetting/setSetting/getVerseForDate/getVerseOfDay
    // close over the stable sqlite context; only route params retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.chapter, params.verse, params.from]);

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
              <Text style={{ color: palette.gold, fontSize: 14, fontWeight: "600" }}>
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
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 }}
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

          <HStack className="mt-3 gap-2.5">
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl"
              onPress={(): void => step(-1)}
              accessibilityLabel="Previous verse"
            >
              <Ionicons name="chevron-back" size={20} color={palette.inkFaint} />
              <Text style={{ color: palette.inkFaint, fontSize: 14, fontWeight: "600" }}>
                Prev
              </Text>
            </Pressable>
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl"
              onPress={(): void => step(1)}
              accessibilityLabel="Next verse"
            >
              <Text style={{ color: palette.inkFaint, fontSize: 14, fontWeight: "600" }}>
                Next
              </Text>
              <Ionicons name="chevron-forward" size={20} color={palette.inkFaint} />
            </Pressable>
          </HStack>
        </ScrollView>
      )}
    </Screen>
  );
}
