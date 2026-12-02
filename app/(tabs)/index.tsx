import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Spinner } from "../../components/gluestack/spinner";
import { Card } from "../../components/gluestack/card";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useDB, type Verse } from "../../components/SQLite";
import { resyncNotifications } from "../../components/notifications";
import { readStreak, recordStreakDay } from "../../components/streak";
import { pushVerseToWidget } from "../../components/widget";
import { getJourney, maybeAdvanceJourney, startJourney, type JourneyState } from "../../components/journey";

import ViewShot, { type ViewShotRef } from "react-native-view-shot";
import Svg, { Circle } from "react-native-svg";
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

function JourneyRing({ progress }: { progress: number }): React.JSX.Element {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={52} height={52} viewBox="0 0 52 52" accessibilityLabel={`Journey progress ${Math.round(progress * 100)} percent`}>
      <Circle cx={26} cy={26} r={r} stroke="rgba(185, 196, 214, 0.2)" strokeWidth={5} fill="none" />
      <Circle
        cx={26}
        cy={26}
        r={r}
        stroke={palette.gold}
        strokeWidth={5}
        fill="none"
        strokeDasharray={`${c}`}
        strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
        strokeLinecap="round"
        transform="rotate(-90 26 26)"
      />
    </Svg>
  );
}

export default function Home(): React.JSX.Element {
  const { getVerseOfDay, getVerseForDate, getChapterOpener, recordVisit, getSetting, setSetting } =
    useDB();
  const { language } = useLanguage();
  const router = useRouter();
  // Legacy entry points (old widget links, stale notifications) still land
  // on "/" with verse params; the reader screen owns those now.
  const params = useLocalSearchParams<{
    chapter?: string;
    verse?: string;
    from?: string;
  }>();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [streak, setStreak] = useState<number>(0);
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const shotRef = useRef<ViewShotRef | null>(null);
  const redirected = useRef(false);

  // Keep the home-screen widget in sync with whatever verse is on screen.
  useEffect((): void => {
    if (verse) {
      void pushVerseToWidget(verse, language);
    }
  }, [verse, language]);

  useFocusEffect(
    useCallback((): (() => void) => {
      // Tabs stay mounted: refresh journey progress and streak on every
      // return, or a midnight rollover would never show until relaunch.
      void (async (): Promise<void> => {
        const [j, s] = await Promise.all([
          getJourney(getSetting),
          readStreak(getSetting),
        ]);
        setJourney(j);
        setStreak(s);
      })();
      return (): void => {};
    }, [getSetting]),
  );

  useEffect(() => {
    // Forward legacy verse links to the reader screen; Today only ever
    // shows the verse of the day.
    const ch = params.chapter ? Number(params.chapter) : NaN;
    const vs = params.verse ? Number(params.verse) : NaN;
    if (Number.isInteger(ch) && Number.isInteger(vs)) {
      if (!redirected.current) {
        redirected.current = true;
        router.replace({
          pathname: "/verse/[chapter]/[verse]",
          params: {
            chapter: String(ch),
            verse: String(vs),
            from: typeof params.from === "string" ? params.from : "link",
          },
        });
      }
      return (): void => {};
    }
    let cancelled = false;
    void (async (): Promise<void> => {
      void resyncNotifications({ getSetting, setSetting, getVerseForDate });
      const today = await getVerseOfDay();
      if (cancelled) return;
      if (!cancelled) {
        setStreak(await readStreak(getSetting));
        setJourney(await getJourney(getSetting));
      }
      if (today) {
        if (!cancelled) {
          setError(null);
          setVerse(today);
          await recordVisit(today.chapter, today.verse, "today");
          setJourney(await maybeAdvanceJourney(getSetting, setSetting, today.chapter));
          if (!cancelled) {
            setStreak(await recordStreakDay(getSetting, setSetting));
          }
        }
      } else if (!cancelled) {
        setError("Could not load verses from the database.");
      }
    })();
    return (): void => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.chapter, params.verse]);

  const openJourneyChapter = (): void => {
    void (async (): Promise<void> => {
      if (!journey || journey.finished) {
        return;
      }
      const v = await getChapterOpener(journey.chapter);
      if (!v) {
        setError("Could not open that chapter.");
        return;
      }
      // Count the day even when the opener is today's verse (no
      // navigation needed then); the reader records nothing itself.
      // Clear any stale error first so success never leaves one behind.
      setError(null);
      setJourney(await maybeAdvanceJourney(getSetting, setSetting, v.chapter));
      if (verse && v.chapter === verse.chapter && v.verse === verse.verse) {
        return;
      }
      router.push({
        pathname: "/verse/[chapter]/[verse]",
        params: {
          chapter: String(v.chapter),
          verse: String(v.verse),
          from: "journey",
        },
      });
    })();
  };

  const beginJourney = (fresh: boolean): void => {
    Alert.alert(
      fresh ? "Start 18-day journey?" : "Start over?",
      fresh
        ? "One chapter a day for 18 days, starting with Chapter 1."
        : "This clears your current journey progress and starts over.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Start",
          onPress: (): void => {
            void (async (): Promise<void> => {
              setJourney(await startJourney(setSetting));
            })();
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <TopBar title="Daily Gita" />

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
          <Text
            className="mb-3 mt-2 uppercase"
            style={{ color: palette.gold, fontSize: 11, letterSpacing: 3 }}
          >
            Verse of the day
          </Text>

          <VerseCard verse={verse} />
          </ViewShot>

          <VerseActions verse={verse} shotRef={shotRef} />

          <Card
            className="mt-3 flex-row items-center gap-3 rounded-[20px] border p-[18px] shadow-none"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.18)",
            }}
          >
            <Text style={{ fontSize: 26 }}>🔥</Text>
            <Box className="flex-1">
              <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "600" }}>
                {streak > 0 ? `${streak}-day streak` : "Start your streak"}
              </Text>
              <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
                {streak > 0
                  ? "Open the verse of the day to keep it going."
                  : "Open the verse of the day to start yours."}
              </Text>
            </Box>
            <HStack className="gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((i: number) => (
                <Box
                  key={i}
                  className="h-[10px] w-[10px] rounded-full"
                  style={{
                    backgroundColor:
                      i < Math.min(streak, 7) ? palette.gold : "rgba(185, 196, 214, 0.2)",
                  }}
                />
              ))}
            </HStack>
          </Card>

          {journey === null ? (
            <Card
              className="mt-3 flex-row items-center gap-3 rounded-[20px] border p-[18px] shadow-none"
              style={{
                backgroundColor: palette.card,
                borderColor: "rgba(183, 186, 0, 0.18)",
              }}
            >
              <Box className="flex-1">
                <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "600" }}>
                  Read the whole Gita in 18 days
                </Text>
                <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
                  One chapter a day, starting with Chapter 1.
                </Text>
              </Box>
              <Pressable
                onPress={() => beginJourney(true)}
                accessibilityRole="button"
                accessibilityLabel="Start 18-day journey"
              >
                <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                  Start
                </Text>
              </Pressable>
            </Card>
          ) : (
            <Card
              className="mt-3 flex-row items-center gap-3 rounded-[20px] border p-[18px] shadow-none"
              style={{
                backgroundColor: palette.card,
                borderColor: "rgba(183, 186, 0, 0.18)",
              }}
            >
              <JourneyRing progress={journey.done / journey.total} />
              <Box className="flex-1">
                <Text style={{ color: palette.ink, fontSize: 15, fontWeight: "600" }}>
                  {journey.finished
                    ? "Journey complete — all 18 chapters"
                    : journey.done >= journey.day
                      ? `Day ${journey.day} done — see you tomorrow`
                      : `Day ${journey.day} of 18 · Chapter ${journey.chapter}`}
                </Text>
                <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
                  {journey.finished
                    ? "Start a new run whenever you like."
                    : journey.done >= journey.day
                      ? "Today's chapter is done."
                      : `${journey.done} of 18 done — keep going.`}
                </Text>
              </Box>
              {journey.finished ? (
                <Pressable
                  onPress={() => beginJourney(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Start the journey over"
                >
                  <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                    Start over
                  </Text>
                </Pressable>
              ) : journey.done >= journey.day ? null : (
                <Pressable
                  onPress={openJourneyChapter}
                  accessibilityRole="button"
                  accessibilityLabel="Continue the journey"
                >
                  <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                    Continue
                  </Text>
                </Pressable>
              )}
            </Card>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}
