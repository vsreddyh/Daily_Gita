import { useCallback, useEffect, useRef, useState } from "react";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Input, InputField } from "../../components/gluestack/input";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import {
  normalizeNumericQuery,
  SEARCH_LIMITS,
  useDB,
  type SearchHit,
  type VerseRef,
} from "../../components/SQLite";
import { Screen, TopBar } from "../../components/ui";
import { palette } from "../../components/theme";

const EXAMPLES: { text: string; hint: string }[] = [
  { text: "karma", hint: "an English word" },
  { text: "योग", hint: "Devanagari" },
  { text: "2.11", hint: "chapter · verse" },
];

export default function Search(): React.JSX.Element {
  const router = useRouter();
  const { getVerse, searchVerses, getRecentSearches } = useDB();
  const [query, setQuery] = useState<string>("");
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [searching, setSearching] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<VerseRef[]>([]);
  const [recentFailed, setRecentFailed] = useState<boolean>(false);
  // Guards overlapping focus loads: only the latest may apply results,
  // so a pre-clear snapshot can't resurrect rows the user just deleted.
  const recentGenRef = useRef<number>(0);

  const loadRecent = useCallback(async (): Promise<void> => {
    const gen = ++recentGenRef.current;
    // Null (DB error) keeps the old list: the recents section is
    // additive, so a failed read must not wipe it to look empty.
    const r = await getRecentSearches(5);
    if (recentGenRef.current !== gen) {
      return;
    }
    if (r !== null) {
      setRecent(r);
    }
    // A failed read with nothing kept to show is unknown, not empty.
    setRecentFailed(r === null);
  }, [getRecentSearches]);

  // Refresh on every return so verses opened from here show up below.
  useFocusEffect(
    useCallback((): void => {
      void loadRecent();
    }, [loadRecent]),
  );

  // Pending live-search timer, cancelled on submit so its narrow result
  // cannot overwrite the wider submit result arriving later.
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Generation token: async completions that are no longer current are
  // discarded, covering fetches already in flight when submit happens.
  const searchGen = useRef<number>(0);

  const pickSuggestion = (s: VerseRef): void => {
    setQuery("");
    setSuggestions([]);
    setHasMore(false);
    setSearching(false);
    setError(null);
    router.replace({
      pathname: "/",
      params: { chapter: String(s.chapter), verse: String(s.verse), from: "search" },
    });
  };

  /** Tapping an example just fills the box; the live search below takes
   * over from there, so submit guards and behavior stay untouched. */
  const runExample = (text: string): void => {
    setError(null);
    setSearching(true);
    setQuery(text);
  };

  const fail = (message: string): void => {
    // Never leave a stale dropdown or a stuck spinner under an error.
    setSuggestions([]);
    setHasMore(false);
    setSearching(false);
    setError(message);
  };

  const submitSearch = async (): Promise<void> => {
    const raw = query.trim();
    if (raw === "") {
      return;
    }
    if (liveTimer.current !== null) {
      clearTimeout(liveTimer.current);
      liveTimer.current = null;
    }
    const gen = ++searchGen.current;
    const match = raw.match(/^(\d+)\s*[.\s]\s*(\d+)$/);
    if (match) {
      // Validate before navigating: a bad verse keeps the typed query
      // so a typo can be fixed in place.
      const v = await getVerse(Number(match[1]), Number(match[2]));
      if (searchGen.current !== gen) {
        return;
      }
      setSuggestions([]);
      setHasMore(false);
      setSearching(false);
      if (v) {
        setQuery("");
        setError(null);
        router.replace({
          pathname: "/",
          params: { chapter: String(match[1]), verse: String(match[2]), from: "jump" },
        });
      } else {
        setError(`No verse ${match[1]}.${match[2]} — check the chapter and verse.`);
      }
      return;
    }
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
    // the list so nothing is lost.
    const { results, hasMore } = await searchVerses(raw, SEARCH_LIMITS.submit);
    if (searchGen.current !== gen) {
      return;
    }
    if (results.length === 1 && !hasMore && results[0]) {
      pickSuggestion(results[0]);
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

  return (
    <Screen>
      <TopBar title="Search" />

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
                setError(null);
              } else {
                setSearching(true);
              }
              if (error) setError(null);
            }}
            onSubmitEditing={(): void => {
              void submitSearch();
            }}
            returnKeyType="search"
            style={{ color: palette.ink, fontSize: 16, height: "100%" }}
          />
        </Input>
        {query.length > 0 ? (
          <Pressable
            onPress={(): void => {
              setQuery("");
              setSuggestions([]);
              setHasMore(false);
              setSearching(false);
              setError(null);
            }}
            hitSlop={10}
          >
            <Ionicons name="close-circle" size={18} color={palette.inkFaint} />
          </Pressable>
        ) : null}
      </HStack>

      {query.trim() === "" ? (
        <>
          <Box
            className="mx-5 mt-2 rounded-2xl border p-[18px]"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.25)",
            }}
          >
            <Text
              className="uppercase"
              style={{ color: palette.gold, fontSize: 11, letterSpacing: 2.5 }}
            >
              Try searching for
            </Text>
            <Text
              className="mt-1.5"
              style={{ color: palette.inkDim, fontSize: 13.5 }}
            >
              Words, Devanagari, or chapter · verse.
            </Text>
            <HStack className="mt-3 flex-wrap gap-2">
              {EXAMPLES.map((e: { text: string; hint: string }) => (
                <Pressable
                  key={e.text}
                  onPress={(): void => runExample(e.text)}
                  className="flex-row items-center gap-1.5 rounded-full border px-3.5 py-2"
                  style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
                  accessibilityRole="button"
                  accessibilityLabel={`Search for ${e.text} (${e.hint})`}
                >
                  <Ionicons name="search-outline" size={14} color={palette.gold} />
                  <Text style={{ color: palette.ink, fontSize: 14 }}>
                    {e.text}
                  </Text>
                  <Text style={{ color: palette.inkFaint, fontSize: 12 }}>
                    {e.hint}
                  </Text>
                </Pressable>
              ))}
            </HStack>
          </Box>

          {recent.length > 0 ? (
            <Box
              className="mx-5 mt-3 overflow-hidden rounded-2xl border"
              style={{
                backgroundColor: palette.card,
                borderColor: "rgba(183, 186, 0, 0.25)",
              }}
            >
              <Text
                className="px-4 pb-1 pt-3.5 uppercase"
                style={{ color: palette.gold, fontSize: 11, letterSpacing: 2.5 }}
              >
                Recent searches
              </Text>
              {recent.map((s: VerseRef, i: number, arr: VerseRef[]) => (
                <Pressable
                  key={`${s.chapter}.${s.verse}`}
                  onPress={(): void => pickSuggestion(s)}
                  className="flex-row items-center gap-2 border-b px-4 py-3"
                  style={{
                    borderBottomColor: "rgba(185, 196, 214, 0.12)",
                    borderBottomWidth: i === arr.length - 1 ? 0 : 1,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open Chapter ${s.chapter} Verse ${s.verse}`}
                >
                  <Text
                    className="flex-1"
                    style={{ color: palette.ink, fontSize: 15.5 }}
                  >
                    Chapter {s.chapter} · Verse {s.verse}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={palette.inkFaint}
                  />
                </Pressable>
              ))}
            </Box>
          ) : recentFailed ? (
            <HStack
              className="mx-5 mt-3 items-center gap-2 rounded-xl border p-3"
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
                Couldn&apos;t load recent searches. Switch tabs and come back
                to retry.
              </Text>
            </HStack>
          ) : null}
        </>
      ) : null}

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
                onPress={(): void => {
                  void pickSuggestion(s);
                }}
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
    </Screen>
  );
}
