import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, Share } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Heading } from "../../components/gluestack/heading";
import { Pressable } from "../../components/gluestack/pressable";
import { Spinner } from "../../components/gluestack/spinner";
import { Card } from "../../components/gluestack/card";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  definitionFor,
  shlokaFor,
  useDB,
  type Verse,
} from "../../components/SQLite";
import { resyncNotifications } from "../../components/notifications";
import { readStreak, recordStreakDay } from "../../components/streak";
import { pushVerseToWidget } from "../../components/widget";
import { getJourney, maybeAdvanceJourney, startJourney, type JourneyState } from "../../components/journey";

import ViewShot, { type ViewShotRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import Svg, { Circle } from "react-native-svg";
import { useLanguage } from "../../components/LanguageContext";
import { Eyebrow, Ornament, Screen, TopBar } from "../../components/ui";
import { fonts, palette } from "../../components/theme";


/** First sentence of the English definition, as the headline takeaway. */
function takeawayFor(verse: Verse): string {
  const def = definitionFor(verse, "en").replace(/\s+/g, " ").trim();
  const first = def.split(/(?<=[.!?])\s/)[0] ?? def;
  return first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
}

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
  const params = useLocalSearchParams<{
    chapter?: string;
    verse?: string;
    from?: string;
  }>();
  const { getVerse, getAdjacentVerse, getVerseOfDay, getVerseForDate, getChapterOpener, recordVisit, getSetting, setSetting } =
    useDB();
  const { language } = useLanguage();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string | null>(null);
  const [streak, setStreak] = useState<number>(0);
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const shotRef = useRef<ViewShotRef | null>(null);
  const [sharing, setSharing] = useState<boolean>(false);
  // Ref mirror of `sharing`: state updates need a re-render, so two taps
  // in the same frame would both see false. The ref guards synchronously.
  const sharingRef = useRef<boolean>(false);
  const lastRecorded = useRef<string | null>(null);
  const initialized = useRef(false);
  const todayKeyRef = useRef<string | null>(null);
  const [dictExpanded, setDictExpanded] = useState<boolean>(false);
  // Word-meanings come from the bundled DB (offline, English-only):
  // collapse by default and reset on verse/language change so a shared
  // PNG captures exactly what is on screen.
  const dictEntries = useMemo((): Array<[string, string]> => {
    if (!verse) return [];
    return Object.entries(verse.engDict ?? {}).filter(
      ([word, meaning]: [string, string]): boolean =>
        word.trim() !== "" && String(meaning).trim() !== "",
    );
  }, [verse]);
  const showDict = language === "en" && dictEntries.length > 0;

  useEffect((): void => {
    setDictExpanded(false);
  }, [verse?.chapter, verse?.verse, language]);

  // Keep the home-screen widget in sync with whatever verse is on screen.
  useEffect((): void => {
    if (verse) {
      void pushVerseToWidget(verse, language);
    }
  }, [verse, language]);

  useFocusEffect(
    useCallback((): (() => void) => {
      // Tabs stay mounted: refresh journey progress, streak, and the
      // verse-of-the-day marker on every return, or a midnight rollover
      // would never show until the next navigation.
      void (async (): Promise<void> => {
        const [j, s, t] = await Promise.all([
          getJourney(getSetting),
          readStreak(getSetting),
          getVerseOfDay(),
        ]);
        setJourney(j);
        setStreak(s);
        if (t) {
          setTodayKey(`${t.chapter}.${t.verse}`);
          todayKeyRef.current = `${t.chapter}.${t.verse}`;
        }
      })();
      return (): void => {};
    }, [getSetting, getVerseOfDay]),
  );

  const showVerse = useCallback(
    async (chapter: number, verseNum: number, record: boolean = true, source?: string): Promise<boolean> => {
      const v = await getVerse(chapter, verseNum);
      if (!v) {
        setError("Verse not found.");
        return false;
      }
      setError(null);
      setVerse(v);
      const key = `${v.chapter}.${v.verse}`;
      if (record && lastRecorded.current !== key) {
        lastRecorded.current = key;
        await recordVisit(v.chapter, v.verse, source ?? "link");
        setJourney(await maybeAdvanceJourney(getSetting, setSetting, v.chapter));
      } else if (lastRecorded.current === null) {
        lastRecorded.current = key;
      }
      if (todayKeyRef.current !== null && key === todayKeyRef.current) {
        setStreak(await recordStreakDay(getSetting, setSetting));
      }
      return true;
    },
    [getVerse, getSetting, recordVisit, setSetting],
  );

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      void resyncNotifications({ getSetting, setSetting, getVerseForDate });
      // Always resolve the verse of the day so the badge is correct even
      // on deep-link cold starts (widget/notification taps at VOTD).
      const today = await getVerseOfDay();
      if (cancelled) return;
      if (today) {
        setTodayKey(`${today.chapter}.${today.verse}`);
        todayKeyRef.current = `${today.chapter}.${today.verse}`;
      }
      if (!cancelled) {
        setStreak(await readStreak(getSetting));
        setJourney(await getJourney(getSetting));
      }
      const ch = params.chapter ? Number(params.chapter) : NaN;
      const vs = params.verse ? Number(params.verse) : NaN;
      if (!Number.isInteger(ch) && !Number.isInteger(vs) && initialized.current) {
        return;
      }
      if (Number.isInteger(ch) && Number.isInteger(vs)) {
        if (!cancelled) {
          initialized.current = true;
          await showVerse(ch, vs, true, typeof params.from === "string" ? params.from : "link");
        }
        return;
      }
      if (!cancelled) {
        if (today) {
          initialized.current = true;
          setError(null);
          setVerse(today);
          lastRecorded.current = `${today.chapter}.${today.verse}`;
          await recordVisit(today.chapter, today.verse, "today");
          setJourney(await maybeAdvanceJourney(getSetting, setSetting, today.chapter));
          if (!cancelled) {
            setStreak(await recordStreakDay(getSetting, setSetting));
          }
        } else {
          setError("Could not load verses from the database.");
        }
      }
    })();
    return (): void => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.chapter, params.verse]);

  const step = (dir: 1 | -1): void => {
    if (!verse) return;
    void (async (): Promise<void> => {
      const adj = await getAdjacentVerse(verse.chapter, verse.verse, dir);
      if (adj === null) {
        setError("Verse not found.");
        return;
      }
      await showVerse(adj.chapter, adj.verse, true, "browse");
    })();
  };

  const shareVerse = (v: Verse): void => {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    void (async (): Promise<void> => {
      try {
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error("no share sheet");
        }
        const shot = shotRef.current;
        if (!shot) {
          throw new Error("no capture target");
        }
        const uri = await shot.capture();
        await Sharing.shareAsync(uri, {
          mimeType: "image/png",
          dialogTitle: "Share verse",
        });
        sharingRef.current = false;
        setSharing(false);
      } catch (e) {
        console.log("[today] image share failed, falling back to text", e);
        try {
          const text = `${shlokaFor(v, language).replace(/\s+/g, " ").trim()}\n\nChapter ${v.chapter} · Verse ${v.verse} — Daily Gita`;
          await Share.share({ message: text });
        } catch (err) {
          console.log("[today] text share failed", err);
        } finally {
          sharingRef.current = false;
          setSharing(false);
        }
      }
    })();
  };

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
      if (verse && v.chapter === verse.chapter && v.verse === verse.verse) {
        // Already there: the showVerse dedup would skip, so advance here.
        // Clear any stale error first so success never leaves one behind.
        setError(null);
        setJourney(await maybeAdvanceJourney(getSetting, setSetting, v.chapter));
        return;
      }
      await showVerse(v.chapter, v.verse, true, "journey");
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

  const comingSoon = (name: string): void => {
    Alert.alert(name, "Arriving in the next update.");
  };

  const isToday = verse !== null && todayKey !== null && `${verse.chapter}.${verse.verse}` === todayKey;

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
          <Heading
            className="mb-[18px] mt-2"
            style={{
              fontFamily: fonts.display,
              color: palette.ink,
              fontSize: 30,
              lineHeight: 42,
              fontWeight: "400",
            }}
          >
            {takeawayFor(verse)}
          </Heading>
          {isToday ? (
            <Text
              className="mb-3 uppercase"
              style={{ color: palette.gold, fontSize: 11, letterSpacing: 3 }}
            >
              Verse of the day
            </Text>
          ) : null}

          <Card
            className="mb-4 gap-0 rounded-[20px] border p-[22px] shadow-none"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.18)",
            }}
          >
            <Text
              className="mb-3 uppercase"
              style={{ color: palette.gold, fontSize: 11, letterSpacing: 2.5 }}
            >
              {language === "en"
                ? "Sanskrit"
                : language === "hi"
                  ? "श्लोक"
                  : "శ్లోకం"}
            </Text>
            <Text
              className="text-center"
              style={{
                fontFamily: fonts.shloka,
                color: palette.ink,
                fontSize: 22,
                lineHeight: 36,
              }}
            >
              {shlokaFor(verse, language)}
            </Text>
            {language === "en" && verse.engShloka ? (
              <>
                <Ornament />
                <Text
                  className="text-center italic"
                  style={{
                    fontFamily: fonts.shloka,
                    color: palette.inkDim,
                    fontSize: 17,
                    lineHeight: 29,
                  }}
                >
                  {verse.engShloka}
                </Text>
              </>
            ) : null}
            <Ornament />
            <Text
              style={{
                fontFamily: fonts.shloka,
                color: palette.ink,
                fontSize: 17.5,
                lineHeight: 29,
              }}
            >
              {definitionFor(verse, language)}
            </Text>
            {showDict ? (
              <Box
                className="mt-4 border-t pt-1"
                style={{ borderColor: "rgba(183, 186, 0, 0.18)" }}
              >
                <Pressable
                  className="flex-row items-center justify-between py-2.5"
                  onPress={(): void => setDictExpanded((prev: boolean): boolean => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={`Word meanings, ${dictExpanded ? "expanded" : "collapsed"}`}
                  accessibilityHint={
                    dictExpanded
                      ? "Collapses the word-meanings list"
                      : "Expands the word-meanings list"
                  }
                  accessibilityState={{ expanded: dictExpanded }}
                >
                  <Text
                    className="uppercase"
                    style={{
                      color: palette.gold,
                      fontSize: 11,
                      letterSpacing: 2.5,
                    }}
                  >
                    Word meanings · {dictEntries.length}
                  </Text>
                  <Ionicons
                    name={dictExpanded ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={palette.gold}
                  />
                </Pressable>
                {dictExpanded ? (
                  <Box className="pb-1 pt-1">
                    {dictEntries.map(([word, meaning]: [string, string]) => (
                      <Box key={word} className="py-[6px]">
                        <Text
                          style={{
                            color: palette.inkDim,
                            fontSize: 15,
                            lineHeight: 24,
                          }}
                        >
                          <Text
                            style={{
                              color: palette.ink,
                              fontWeight: "600",
                            }}
                          >
                            {word}
                          </Text>
                          {" — "}
                          {meaning}
                        </Text>
                      </Box>
                    ))}
                  </Box>
                ) : null}
              </Box>
            ) : null}
          </Card>
          </ViewShot>

          <HStack className="mt-1 gap-2.5">
            <Pressable
              className="h-[52px] flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl"
              style={{ backgroundColor: palette.gold, opacity: sharing ? 0.5 : 1 }}
              onPress={(): void => shareVerse(verse)}
              accessibilityLabel={sharing ? "Preparing share image" : "Share this verse"}
              disabled={sharing}
            >
              <Ionicons
                name="share-outline"
                size={18}
                color={palette.bgDeep}
              />
              <Text style={{ color: palette.bgDeep, fontSize: 15, fontWeight: "600" }}>
                {sharing ? "Sharing…" : "Share"}
              </Text>
            </Pressable>
            <Pressable
              className="h-[52px] flex-1 items-center justify-center rounded-2xl border"
              style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
              onPress={() => comingSoon("Save")}
              accessibilityLabel="Save this verse"
            >
              <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                Save
              </Text>
            </Pressable>
          </HStack>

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

          <HStack className="mt-3 gap-2.5">
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl"
              onPress={() => step(-1)}
              accessibilityLabel="Previous verse"
            >
              <Ionicons name="chevron-back" size={20} color={palette.inkFaint} />
              <Text style={{ color: palette.inkFaint, fontSize: 14, fontWeight: "600" }}>
                Prev
              </Text>
            </Pressable>
            <Pressable
              className="h-[46px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl"
              onPress={() => step(1)}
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
