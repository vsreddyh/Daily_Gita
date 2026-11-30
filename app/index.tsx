import { useCallback, useEffect, useRef, useState } from "react";
import {
  ScrollView,
  type TextInputInstance,
} from "react-native";
import { Box } from "../components/gluestack/box";
import { HStack } from "../components/gluestack/hstack";
import { Text } from "../components/gluestack/text";
import { Heading } from "../components/gluestack/heading";
import { Pressable } from "../components/gluestack/pressable";
import { Input, InputField } from "../components/gluestack/input";
import { Spinner } from "../components/gluestack/spinner";
import { Card } from "../components/gluestack/card";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import {
  definitionFor,
  shlokaFor,
  useDB,
  type Verse,
  type SearchHit,
  normalizeNumericQuery,
  SEARCH_LIMITS,
  type VerseRef,
} from "../components/SQLite";
import { resyncNotifications } from "../components/notifications";
import { pushVerseToWidget } from "../components/widget";
import { useLanguage } from "../components/LanguageContext";
import { Eyebrow, IconButton, Ornament, Screen, TopBar } from "../components/ui";
import { fonts, palette } from "../components/theme";
import SplashScreen from "../components/SplashScreen";

export default function Home(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const params = useLocalSearchParams<{ chapter?: string; verse?: string }>();
  const { getVerse, searchVerses, getAdjacentVerse, getVerseOfDay, getVerseForDate, recordVisit, getSetting, setSetting } =
    useDB();
  const { language } = useLanguage();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  const lastRecorded = useRef<string | null>(null);
  const initialized = useRef(false);

  // Keep the home-screen widget in sync with whatever verse is on screen.
  useEffect(() => {
    if (verse) {
      void pushVerseToWidget(verse, language);
    }
  }, [verse, language]);

  const openDrawer = (): void => {
    navigation.dispatch(DrawerActions.openDrawer());
  };

  const showVerse = useCallback(
    async (chapter: number, verseNum: number, record: boolean = true): Promise<boolean> => {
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
        await recordVisit(v.chapter, v.verse);
      } else if (lastRecorded.current === null) {
        lastRecorded.current = key;
      }
      return true;
    },
    [getVerse, recordVisit],
  );

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      void resyncNotifications({ getSetting, setSetting, getVerseForDate });
      const ch = params.chapter ? Number(params.chapter) : NaN;
      const vs = params.verse ? Number(params.verse) : NaN;
      if (!Number.isInteger(ch) && !Number.isInteger(vs) && initialized.current) {
        return;
      }
      if (Number.isInteger(ch) && Number.isInteger(vs)) {
        if (!cancelled) {
          initialized.current = true;
          await showVerse(ch, vs);
        }
        return;
      }
      if (!cancelled) {
        const today = await getVerseOfDay();
        if (!cancelled) {
          if (today) {
            initialized.current = true;
            setError(null);
            setVerse(today);
            lastRecorded.current = `${today.chapter}.${today.verse}`;
            await recordVisit(today.chapter, today.verse);
          } else {
            setError("Could not load verses from the database.");
          }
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
      await showVerse(adj.chapter, adj.verse);
    })();
  };

  const submitSearch = async (): Promise<void> => {
    const raw = query.trim();
    if (raw === "") {
      return;
    }
    // A live debounce may still be pending: cancel it so its 8-row result
    // cannot overwrite the 30-row submit result arriving later. The
    // generation bump below additionally discards a live fetch that has
    // already started.
    if (liveTimer.current !== null) {
      clearTimeout(liveTimer.current);
      liveTimer.current = null;
    }
    const gen = ++searchGen.current;
    const match = raw.match(/^(\d+)\s*[.\s]\s*(\d+)$/);
    if (match) {
      // Keep the typed verse on failure so a typo can be fixed in place,
      // but never leave a stale dropdown or stuck spinner underneath.
      if (await showVerse(Number(match[1]), Number(match[2]))) {
        setQuery("");
        setSuggestions([]);
        setHasMore(false);
        setSearching(false);
      } else {
        setSuggestions([]);
        setHasMore(false);
        setSearching(false);
      }
      return;
    }
    const fail = (message: string): void => {
      // Never leave a stale dropdown or a stuck spinner under an error.
      setSuggestions([]);
      setHasMore(false);
      setSearching(false);
      setError(message);
    };
    // Bare chapter digits ("2", "2.") list the chapter like the live
    // path does; length guards are text-only.
    if (!/^\d+(\.\d*)?$/.test(normalizeNumericQuery(raw))) {
      if (raw.length < SEARCH_LIMITS.minQuery) {
        fail("Type at least 2 characters to search.");
        return;
      }
      if (raw.length > SEARCH_LIMITS.maxQuery) {
        fail("That search is too long — try a shorter phrase.");
        return;
      }
    }
    // Open directly only on a single unambiguous match, otherwise keep
    // the list so nothing is lost. Discard if a newer search started
    // while this one was in flight.
    const { results, hasMore } = await searchVerses(raw, SEARCH_LIMITS.submit);
    if (searchGen.current !== gen) {
      return;
    }
    if (results.length === 1 && !hasMore && results[0]) {
      await pickSuggestion(results[0]);
    } else if (results.length > 0) {
      setSuggestions(results);
      setHasMore(hasMore);
      setSearching(false);
    } else {
      fail(`No matches for "${raw}"`);
    }
  };

  // Live-typing guard message: short/long text queries are not searched
  // (searchVerses returns empty), so say why instead of "No matches".
  // Numeric queries always search (single digit = whole chapter).
  const lengthHint = ((): string | null => {
    const qq = query.trim();
    if (qq === "" || /^\d+(\.\d*)?$/.test(normalizeNumericQuery(qq))) {
      return null;
    }
    if (qq.length < SEARCH_LIMITS.minQuery) return "Type at least 2 characters to search.";
    if (qq.length > SEARCH_LIMITS.maxQuery) return "That search is too long — try a shorter phrase.";
    return null;
  })();

  // Pending live-search timer, cancelled on submit so its 8-row result
  // cannot overwrite the 30-row submit result when Search beats the
  // 150ms debounce. The generation token covers fetches already
  // in flight (see searchGen).
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Search generation token: every new live keystroke or submit bumps
  // it; async completions that are no longer current are discarded, so a
  // slow live fetch can never overwrite a newer submit (or vice versa).
  const searchGen = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q === "") {
      return;
    }
    const t = setTimeout((): void => {
      liveTimer.current = null;
      const gen = ++searchGen.current;
      void (async (): Promise<void> => {
        const { results, hasMore: more } = await searchVerses(q, SEARCH_LIMITS.live);
        if (searchGen.current !== gen) {
          return;
        }
        setSuggestions(results);
        setHasMore(more);
        setSearching(false);
      })();
    }, 150);
    liveTimer.current = t;
    return (): void => {
      clearTimeout(t);
      if (liveTimer.current === t) liveTimer.current = null;
    };
    // searchVerses is stable in practice (same db); including it would retrigger every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const pickSuggestion = async (s: VerseRef): Promise<void> => {
    // Clearing the query hides the dropdown, so a late live completion
    // for the old query lands invisible — no invalidation needed here.
    setQuery("");
    setSuggestions([]);
    setHasMore(false);
    inputRef.current?.blur();
    await showVerse(s.chapter, s.verse);
  };

  if (!splashDone) {
    return <SplashScreen onDone={() => setSplashDone(true)} />;
  }

  return (
    <Screen>
      <TopBar
        title="Daily Gita"
        onMenu={openDrawer}
        right={
          <IconButton
            name="search"
            label="Focus search"
            onPress={() => inputRef.current?.focus()}
          />
        }
      />

      <HStack
        className="mx-5 mt-2 h-[52px] items-center gap-2 rounded-2xl border px-3.5"
        style={{
          backgroundColor: palette.card,
          borderColor: "rgba(183, 186, 0, 0.25)",
        }}
      >
        <Ionicons
          name="search-outline"
          size={18}
          color={palette.inkFaint}
        />
        <Input className="h-full flex-1 rounded-none border-0 bg-transparent px-0 shadow-none dark:bg-transparent">
          <InputField
            // Template types the field instance as its props; at runtime
            // the ref forwards to the underlying RN TextInput.
            ref={
              inputRef as unknown as React.Ref<
                React.ComponentRef<typeof InputField>
              >
            }
            autoComplete="off"
            autoCorrect={false}
            placeholder="Search · e.g. karma, योग, or 2.11"
            placeholderTextColor={palette.inkFaint}
            value={query}
            onChangeText={(text: string): void => {
              setQuery(text);
              if (text.trim() === "") {
                setSuggestions([]);
                setHasMore(false);
                setSearching(false);
              } else {
                setSearching(true);
              }
              if (error) setError(null);
            }}
            onSubmitEditing={submitSearch}
            returnKeyType="search"
            style={{ color: palette.ink, fontSize: 16, height: "100%" }}
          />
        </Input>
        {query.length > 0 ? (
          <Pressable
            onPress={() => {
              setQuery("");
              setSuggestions([]);
              setHasMore(false);
              setSearching(false);
            }}
            hitSlop={10}
          >
            <Ionicons name="close-circle" size={18} color={palette.inkFaint} />
          </Pressable>
        ) : null}
      </HStack>

      {query.trim() !== "" ? (
        <Box
          className="mx-5 mt-2 overflow-hidden rounded-2xl border"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.25)",
          }}
        >
          {searching && suggestions.length === 0 ? (
            <Text
              className="px-4 py-3.5 text-center"
              style={{ color: palette.inkFaint, fontSize: 14.5 }}
            >
              Searching…
            </Text>
          ) : suggestions.length === 0 ? (
            <Text
              className="px-4 py-3.5 text-center"
              style={{ color: palette.inkFaint, fontSize: 14.5 }}
            >
              {lengthHint ?? "No matches — try e.g. karma or 2.11"}
            </Text>
          ) : (
            suggestions.map((s: SearchHit, i: number) => (
              <Pressable
                key={`${s.chapter}.${s.verse}`}
                onPress={() => pickSuggestion(s)}
                className="flex-row items-center gap-2 border-b px-4 py-3"
                style={{
                  borderBottomColor: "rgba(185, 196, 214, 0.12)",
                  borderBottomWidth:
                    i === suggestions.length - 1 && !hasMore ? 0 : 1,
                }}
              >
                <Text
                  className="flex-1"
                  style={{ color: palette.ink, fontSize: 15.5 }}
                >
                  Chapter {s.chapter} · Verse {s.verse}
                  {s.preview.length > 0 ? (
                    <Text style={{ color: palette.inkFaint, fontSize: 13 }}>
                      {"\n"}{s.preview}
                    </Text>
                  ) : null}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={palette.inkFaint}
                />
              </Pressable>
            ))
          )}
          {hasMore ? (
            <Text
              className="px-4 py-2.5 text-center"
              style={{ color: palette.gold, fontSize: 13 }}
            >
              More matches — keep typing…
            </Text>
          ) : null}
        </Box>
      ) : null}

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
          keyboardShouldPersistTaps="handled"
        >
          <Eyebrow>
            Chapter {verse.chapter} · Verse {verse.verse}
          </Eyebrow>
          <Heading
            className="mb-[18px] mt-2 text-center"
            style={{
              fontFamily: fonts.display,
              color: palette.ink,
              fontSize: 30,
              lineHeight: 42,
              fontWeight: "400",
            }}
          >
            {language === "en"
              ? "The Song Divine"
              : language === "hi"
                ? "दिव्य गीत"
                : "దివ్య గీతం"}
          </Heading>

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
          </Card>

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
                ? "Translation"
                : language === "hi"
                  ? "अनुवाद"
                  : "అనువాదం"}
            </Text>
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
          </Card>

          {Object.entries(verse.engDict).length > 0 ? (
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
                Word Meanings
              </Text>
              {Object.entries(verse.engDict).map(([word, meaning]: [string, string], i: number, arr: [string, string][]) => (
                <HStack
                  key={word}
                  className="gap-3 py-2.5"
                  style={{
                    borderBottomWidth: i === arr.length - 1 ? 0 : 1,
                    borderBottomColor: "rgba(185, 196, 214, 0.12)",
                  }}
                >
                  <Text
                    className="flex-1"
                    style={{
                      fontFamily: fonts.shloka,
                      color: palette.goldBright,
                      fontSize: 16,
                      lineHeight: 24,
                    }}
                  >
                    {word}
                  </Text>
                  <Text
                    className="flex-[1.4]"
                    style={{ color: palette.inkDim, fontSize: 15, lineHeight: 24 }}
                  >
                    {meaning}
                  </Text>
                </HStack>
              ))}
            </Card>
          ) : null}

          <HStack className="mt-1 gap-3">
            <Pressable
              className="h-[54px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl border"
              style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
              onPress={() => step(-1)}
              accessibilityLabel="Previous verse"
            >
              <Ionicons name="chevron-back" size={22} color={palette.gold} />
              <Text style={{ color: palette.gold, fontSize: 16, fontWeight: "600" }}>
                Prev
              </Text>
            </Pressable>
            <Pressable
              className="h-[54px] flex-1 flex-row items-center justify-center gap-1 rounded-2xl"
              style={{ backgroundColor: palette.gold }}
              onPress={() => step(1)}
              accessibilityLabel="Next verse"
            >
              <Text style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "600" }}>
                Next
              </Text>
              <Ionicons
                name="chevron-forward"
                size={22}
                color={palette.bgDeep}
              />
            </Pressable>
          </HStack>
        </ScrollView>
      )}
    </Screen>
  );
}
