import { useCallback, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { Box } from "../../components/gluestack/box";
import { HStack } from "../../components/gluestack/hstack";
import { VStack } from "../../components/gluestack/vstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Card } from "../../components/gluestack/card";
import { Spinner } from "../../components/gluestack/spinner";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useDB, type SavedEntry } from "../../components/SQLite";
import { Screen, TopBar } from "../../components/ui";
import { fonts, palette } from "../../components/theme";

const BOOKMARK_ERROR = "Couldn't remove the bookmark. Please try again.";

/** User-saved bookmarks, newest first. Tapping a row opens the verse;
 * the bookmark button removes it. Stays in sync with the Home save
 * button via reloads (both read the same table). */
export default function Saved(): React.JSX.Element {
  const router = useRouter();
  const { getSaved, removeSaved } = useDB();
  const [saved, setSaved] = useState<SavedEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  // In-flight unsaves by verse key: same-row double-taps collapse into
  // one, while taps on different rows proceed independently.
  const unsavingRef = useRef<Set<string>>(new Set());
  // Serializes unsave operations so concurrent reloads can't interleave
  // and resurrect a deleted row in the UI (last-writer-wins on stale
  // reads). .then(run, run) keeps the chain alive past failures. Runs
  // resolve to the latest reload result; only order matters.
  const unsaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  // Guards overlapping loads (rapid tab switches): only the latest load
  // may set state.
  const loadGenRef = useRef<number>(0);

  /** Reloads the saved list, hiding rows with deletes still in flight so
   * an intermediate reload can't resurrect an optimistically removed
   * row. Null reads keep the old list. Returns what was read so callers
   * can track failures without wiping kept state. */
  const reloadSaved = useCallback(async (): Promise<SavedEntry[] | null> => {
    const s = await getSaved();
    if (s !== null) {
      const pending = unsavingRef.current;
      setSaved(
        s.filter((e: SavedEntry): boolean => !pending.has(`${e.chapter}.${e.verse}`)),
      );
    }
    return s;
  }, [getSaved]);

  const load = useCallback(async (): Promise<void> => {
    const gen = ++loadGenRef.current;
    const alive = (): boolean => loadGenRef.current === gen;
    // Saved reads go through the unsave queue so a focus reload can't
    // resurrect a row whose delete is still in flight; awaiting it means
    // the empty-state gate below never flashes on stale empties.
    unsaveQueueRef.current = unsaveQueueRef.current.then(reloadSaved, reloadSaved);
    const s = await unsaveQueueRef.current;
    if (!alive()) return;
    // A failed read with nothing kept to show is a load failure, not an
    // empty library — the empty branch renders an error instead.
    setLoadFailed(s === null);
    setLoaded(true);
  }, [reloadSaved]);

  useFocusEffect(
    useCallback((): void => {
      void load();
    }, [load]),
  );

  const openVerse = (entry: Pick<SavedEntry, "chapter" | "verse">): void => {
    setError(null);
    // Replace, not push: Home is the single verse screen, so pushing
    // would stack Home-on-Home and Back would walk verse history.
    router.replace({
      pathname: "/",
      params: { chapter: String(entry.chapter), verse: String(entry.verse), from: "saved" },
    });
  };

  const unsave = (entry: SavedEntry): void => {
    const key = `${entry.chapter}.${entry.verse}`;
    if (unsavingRef.current.has(key)) return;
    unsavingRef.current.add(key);
    // A retry supersedes a previous bookmark failure; other errors
    // can't occur on this screen.
    setError((prev: string | null): string | null =>
      prev === BOOKMARK_ERROR ? null : prev,
    );
    // Optimistic: the row vanishes instantly. The queued op deletes, then
    // reloadSaved reconciles — a failed delete restores the row via the
    // reload, or re-adds it explicitly below when the reload also fails.
    setSaved((prev: SavedEntry[]): SavedEntry[] =>
      prev.filter((e: SavedEntry): boolean => `${e.chapter}.${e.verse}` !== key),
    );
    const run = async (): Promise<void> => {
      try {
        // Delete-only: a toggle here could resurrect a row deleted
        // elsewhere instead of removing it.
        const ok = await removeSaved(entry.chapter, entry.verse);
        if (!ok) {
          setError(BOOKMARK_ERROR);
          // Let the reload see this row again so a failed delete
          // restores it on screen instead of staying hidden.
          unsavingRef.current.delete(key);
        }
        const s = await reloadSaved();
        if (ok || s !== null) {
          // A successful delete proves the row is gone and a successful
          // reload proves reads work — either clears a stale failure.
          // Only a failed delete with an unverifiable list keeps it.
          setLoadFailed(false);
        } else {
          // Delete failed AND the re-read failed: the row is still in
          // the DB (the failed delete removed nothing), so un-hide it
          // instead of leaving the optimistic removal standing.
          setSaved((prev: SavedEntry[]): SavedEntry[] =>
            prev.some((e: SavedEntry): boolean => `${e.chapter}.${e.verse}` === key)
              ? prev
              : [{ chapter: entry.chapter, verse: entry.verse, savedAt: entry.savedAt }, ...prev],
          );
        }
      } finally {
        unsavingRef.current.delete(key);
      }
    };
    unsaveQueueRef.current = unsaveQueueRef.current.then(run, run);
  };

  const savedDate = (savedAt: number): string => {
    const d = new Date(savedAt);
    const pad = (n: number): string => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`;
  };

  return (
    <Screen>
      <TopBar title="Saved" />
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
      ) : saved.length === 0 ? (
        loadFailed ? (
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
              Couldn&apos;t load your saved verses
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
              name="bookmark-outline"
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
              No saved verses
            </Text>
            <Text
              className="mt-2 text-center"
              style={{ color: palette.inkDim, fontSize: 15, lineHeight: 23 }}
            >
              Tap Save on any verse to keep it here.
            </Text>
          </VStack>
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          <Card
            className="gap-0 overflow-hidden rounded-[18px] border p-0 shadow-none"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.18)",
            }}
          >
            {saved.map((s: SavedEntry, i: number, arr: SavedEntry[]) => (
              <HStack
                key={`${s.chapter}.${s.verse}`}
                className="items-center gap-2 px-[18px] py-3.5"
                style={{
                  borderBottomWidth: i === arr.length - 1 ? 0 : 1,
                  borderBottomColor: "rgba(185, 196, 214, 0.12)",
                }}
              >
                <Pressable
                  className="flex-1"
                  onPress={(): void => openVerse(s)}
                  accessibilityLabel={`Open Chapter ${s.chapter} Verse ${s.verse}`}
                >
                  <VStack>
                    <Text
                      style={{
                        color: palette.ink,
                        fontSize: 16.5,
                        fontWeight: "500",
                      }}
                    >
                      Chapter {s.chapter} · Verse {s.verse}
                    </Text>
                    <Text
                      className="mt-0.5"
                      style={{ color: palette.inkFaint, fontSize: 13 }}
                    >
                      Saved · {savedDate(s.savedAt)}
                    </Text>
                  </VStack>
                </Pressable>
                <Pressable
                  onPress={(): void => unsave(s)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove Chapter ${s.chapter} Verse ${s.verse} from saved`}
                >
                  <Ionicons name="bookmark" size={20} color={palette.gold} />
                </Pressable>
              </HStack>
            ))}
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}
