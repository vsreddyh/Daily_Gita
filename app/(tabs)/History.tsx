import { useCallback, useRef, useState } from "react";
import { Alert, ScrollView } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { VStack } from "../../components/gluestack/vstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Card } from "../../components/gluestack/card";
import { Spinner } from "../../components/gluestack/spinner";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useDB, type HistoryEntry } from "../../components/SQLite";
import { getJourney, type JourneyState } from "../../components/journey";
import { IconButton, Screen, TopBar } from "../../components/ui";
import { fonts, palette } from "../../components/theme";

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function parseEntryDate(date: string): Date | null {
  // Stored as DD/MM/YY.
  const m = date.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const d = new Date(2000 + Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function isToday(date: string): boolean {
  const d = parseEntryDate(date);
  return d !== null && sameDay(d, new Date());
}

function isYesterday(date: string): boolean {
  const d = parseEntryDate(date);
  if (d === null) return false;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return sameDay(d, y);
}

const CLEAR_ERROR = "Couldn't clear history. Please try again.";

export default function History(): React.JSX.Element {
  const router = useRouter();
  const { getHistory, clearHistory, getChapterOpener, tryGetSetting } = useDB();
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<boolean>(false);
  // Guards overlapping loads (rapid tab switches, Clear right after
  // focus): only the latest load may apply its results.
  const loadGenRef = useRef<number>(0);
  // Read failures by source. The empty branch shows the retry error only
  // when some source failed — a successful read clears its own flag.
  const [loadFailed, setLoadFailed] = useState<{ history: boolean; journey: boolean }>({
    history: false,
    journey: false,
  });
  const loadFailedAny = loadFailed.history || loadFailed.journey;

  const load = useCallback(async (): Promise<void> => {
    const gen = ++loadGenRef.current;
    const alive = (): boolean => loadGenRef.current === gen;
    // Null reads (DB errors) keep the old lists instead of wiping the
    // screen; loadFailed drives an error banner when there is nothing
    // to show instead of a false "No verses yet".
    const [h, j] = await Promise.all([getHistory(), getJourney(tryGetSetting)]);
    if (!alive()) return;
    if (h !== null) {
      setEntries(h);
    }
    // getJourney returns undefined on a failed/partial read (vs null for
    // genuinely no journey) and never overwrites with it; a started
    // journey is also never deleted, so a null over a previous journey
    // must likewise be a failed read — keep the old state.
    let journeyFailed = false;
    if (j !== undefined) {
      setJourney((prev: JourneyState | null): JourneyState | null =>
        j === null && prev !== null ? prev : j,
      );
    } else {
      journeyFailed = true;
    }
    // A failed read with nothing kept to show is a load failure, not an
    // empty library — the empty branch renders an error instead.
    setLoadFailed({ history: h === null, journey: journeyFailed });
    setLoaded(true);
  }, [getHistory, tryGetSetting]);

  useFocusEffect(
    useCallback((): void => {
      void load();
    }, [load]),
  );

  const openVerse = (
    entry: Pick<HistoryEntry, "chapter" | "verse">,
    source: string = "history",
  ): void => {
    setError(null);
    // Replace, not push: Home is the single verse screen, so pushing
    // would stack Home-on-Home and Back would walk verse history.
    router.replace({
      pathname: "/",
      params: { chapter: String(entry.chapter), verse: String(entry.verse), from: source },
    });
  };

  const continueJourney = (): void => {
    void (async (): Promise<void> => {
      if (!journey || journey.finished) return;
      setError(null);
      // Validate first: a missing opener must not navigate.
      const v = await getChapterOpener(journey.chapter);
      if (!v) {
        setError(`Could not open Chapter ${journey.chapter}.`);
        return;
      }
      // Home counts the day after the opener displays, so a failed load
      // never consumes it and retrying resolves the same chapter.
      openVerse({ chapter: v.chapter, verse: v.verse }, "journey");
    })();
  };

  const confirmClear = (): void => {
    Alert.alert("Clear reading history?", "Your reading history will be removed. Saved bookmarks are kept.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async (): Promise<void> => {
          // A retry supersedes a previous clear failure; other errors
          // are left alone.
          setError((prev: string | null): string | null =>
            prev === CLEAR_ERROR ? null : prev,
          );
          const ok = await clearHistory();
          if (!ok) {
            setError(CLEAR_ERROR);
          } else {
            // The delete is confirmed: drop the rows now instead of
            // waiting on the reload below, which may itself fail and
            // wrongly resurrect them via the keep-old rule.
            setEntries([]);
          }
          await load();
          if (ok) {
            // A verified delete proves the library is empty, so a failed
            // re-read must not surface as "couldn't load" (unlike Saved,
            // history has no cross-tab writer that could have added rows
            // in between — recordVisit only runs on user navigation).
            // A later failed load re-sets the flag on its own.
            setLoadFailed((prev: { history: boolean; journey: boolean }): { history: boolean; journey: boolean } => ({ ...prev, history: false }));
          }
        },
      },
    ]);
  };

  const dates = [...new Set(entries.map((e: HistoryEntry) => e.date))];

  const sourceLabel = (source: string | null): string => {
    switch (source) {
      case "search":
        return "searched";
      case "jump":
        return "jumped to";
      case "browse":
        return "browsed";
      case "notification":
        return "reminder";
      case "widget":
        return "widget";
      case "today":
        return "verse of the day";
      case "link":
        return "opened";
      case "journey":
        return "journey";
      case "history":
        return "revisited";
      case "saved":
        return "saved";
      default:
        return "";
    }
  };

  const subLabelFor = (entry: HistoryEntry): string => {
    const s = sourceLabel(entry.source);
    return s === "" ? entry.time : `${entry.time} · ${s}`;
  };

  const dayLabel = (date: string): string => {
    if (isToday(date)) return "Today";
    if (isYesterday(date)) return "Yesterday";
    return date;
  };

  return (
    <Screen>
      <TopBar
        title="History"
        right={
          entries.length > 0 ? (
            <IconButton
              name="trash-outline"
              label="Clear history"
              onPress={confirmClear}
            />
          ) : undefined
        }
      />
      {error !== null ? (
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
          <Text style={{ flex: 1, color: "#F0938A", fontSize: 14 }}>
            {error}
          </Text>
          <Pressable onPress={(): void => setError(null)} hitSlop={10}>
            <Ionicons name="close" size={18} color={palette.inkFaint} />
          </Pressable>
        </HStack>
      ) : null}
      {!loaded ? (
        <Box className="flex-1 items-center justify-center">
          <Spinner size="large" color={palette.gold} />
        </Box>
      ) : entries.length === 0 && (journey === null || journey.finished) ? (
        loadFailedAny ? (
          <VStack className="flex-1 items-center justify-center p-10">
            <Ionicons
              name="alert-circle-outline"
              size={56}
              color="rgba(228, 105, 94, 0.6)"
            />
            <Text
              className="mt-4"
              style={{
                fontFamily: fonts.display,
                color: palette.ink,
                fontSize: 24,
              }}
            >
              Couldn&apos;t load your history
            </Text>
            <Text
              className="mt-2 text-center"
              style={{ color: palette.inkDim, fontSize: 15, lineHeight: 23 }}
            >
              Switch tabs and come back to retry — your verses may still be on this device.
            </Text>
          </VStack>
        ) : (
          <VStack className="flex-1 items-center justify-center p-10">
            <Ionicons
              name="time-outline"
              size={56}
              color="rgba(183, 186, 0, 0.4)"
            />
            <Text
              className="mt-4"
              style={{
                fontFamily: fonts.display,
                color: palette.ink,
                fontSize: 24,
              }}
            >
              No verses yet
            </Text>
            <Text
              className="mt-2 text-center"
              style={{ color: palette.inkDim, fontSize: 15, lineHeight: 23 }}
            >
              Verses you read will appear here, grouped by day.
            </Text>
          </VStack>
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {journey === null && loadFailed.journey ? (
            <Box
              className="mb-5 flex-row items-center gap-3 rounded-[20px] border p-[18px]"
              style={{
                backgroundColor: "rgba(228, 105, 94, 0.12)",
                borderColor: "rgba(228, 105, 94, 0.4)",
              }}
            >
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={palette.danger}
              />
              <VStack className="flex-1">
                <Text style={{ color: "#F0938A", fontSize: 15, fontWeight: "600" }}>
                  Couldn&apos;t load your journey
                </Text>
                <Text style={{ color: palette.inkDim, fontSize: 13.5 }}>
                  Switch tabs and come back to retry.
                </Text>
              </VStack>
            </Box>
          ) : null}
          {journey !== null && !journey.finished ? (
            <Pressable
              onPress={journey.done >= journey.day ? undefined : continueJourney}
              className="mb-5 flex-row items-center gap-3 rounded-[20px] border p-[18px] shadow-none"
              style={{
                backgroundColor: palette.card,
                borderColor: "rgba(183, 186, 0, 0.18)",
              }}
              accessibilityRole={journey.done >= journey.day ? undefined : "button"}
              accessibilityLabel={
                journey.done >= journey.day
                  ? `Journey day ${journey.day} done`
                  : `Continue chapter journey, day ${journey.day} of 18`
              }
            >
              <Box className="flex-1">
                <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "600" }}>
                  {journey.done >= journey.day
                    ? `Journey · Day ${journey.day} done`
                    : `Journey · Day ${journey.day} of 18`}
                </Text>
                <Text style={{ color: palette.inkDim, fontSize: 13.5 }}>
                  {journey.done >= journey.day
                    ? "See you tomorrow."
                    : `Chapter ${journey.chapter} · ${journey.done} of 18 done`}
                </Text>
              </Box>
              {journey.done >= journey.day ? null : (
                <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                  Continue
                </Text>
              )}
            </Pressable>
          ) : null}
          {dates.map((date: string) => (
            <Box key={date} className="mb-5">
              <Text
                className="mb-2.5 ml-1"
                style={{
                  fontFamily: fonts.display,
                  color: palette.gold,
                  fontSize: 17,
                  lineHeight: 26,
                }}
              >
                {dayLabel(date)}
              </Text>
              <Card
                className="gap-0 overflow-hidden rounded-[18px] border p-0 shadow-none"
                style={{
                  backgroundColor: palette.card,
                  borderColor: "rgba(183, 186, 0, 0.18)",
                }}
              >
                {entries
                  .filter((e: HistoryEntry) => e.date === date)
                  .map((e: HistoryEntry, i: number, arr: HistoryEntry[]) => (
                    <Pressable
                      key={e.id}
                      onPress={(): void => openVerse(e)}
                      className="flex-row items-center gap-2 px-[18px] py-3.5"
                      style={{
                        borderBottomWidth:
                          i === arr.length - 1 ? 0 : 1,
                        borderBottomColor: "rgba(185, 196, 214, 0.12)",
                      }}
                    >
                      <VStack className="flex-1">
                        <Text
                          style={{
                            color: palette.ink,
                            fontSize: 16.5,
                            fontWeight: "500",
                          }}
                        >
                          Chapter {e.chapter} · Verse {e.verse}
                        </Text>
                        <Text
                          className="mt-0.5"
                          style={{ color: palette.inkFaint, fontSize: 13 }}
                        >
                          {subLabelFor(e)}
                        </Text>
                      </VStack>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={palette.inkFaint}
                      />
                    </Pressable>
                  ))}
              </Card>
            </Box>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}
