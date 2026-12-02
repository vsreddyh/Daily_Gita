import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Alert, Share } from "react-native";
import { Box } from "./gluestack/box";
import { HStack } from "./gluestack/hstack";
import { Text } from "./gluestack/text";
import { Pressable } from "./gluestack/pressable";
import { Card } from "./gluestack/card";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { enqueueBookmarkTask } from "./bookmarks";
import * as Sharing from "expo-sharing";
import type { ViewShotRef } from "react-native-view-shot";
import { definitionFor, shlokaFor, useDB, type Verse } from "./SQLite";
import { useLanguage } from "./LanguageContext";
import { Ornament } from "./ui";
import { fonts, palette } from "./theme";

/** Collapsed-by-default word-meanings list (English-only data). */
export function WordMeanings({ entries }: { entries: [string, string][] }): React.JSX.Element {
  const [expanded, setExpanded] = useState<boolean>(false);
  return (
    <Box
      className="mt-4 border-t pt-1"
      style={{ borderColor: "rgba(183, 186, 0, 0.18)" }}
    >
      <Pressable
        className="flex-row items-center justify-between py-2.5"
        onPress={(): void => setExpanded((prev: boolean): boolean => !prev)}
        accessibilityRole="button"
        accessibilityLabel={`Word meanings, ${expanded ? "expanded" : "collapsed"}`}
        accessibilityHint={
          expanded
            ? "Collapses the word-meanings list"
            : "Expands the word-meanings list"
        }
        accessibilityState={{ expanded }}
      >
        <Text
          className="uppercase"
          style={{
            color: palette.gold,
            fontSize: 11,
            letterSpacing: 2.5,
          }}
        >
          Word meanings · {entries.length}
        </Text>
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color={palette.gold}
        />
      </Pressable>
      {expanded ? (
        <Box className="pb-1 pt-1">
          {entries.map(([word, meaning]: [string, string]) => (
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
  );
}

/** The verse Card for the Home screen: shloka, transliteration,
 * definition and word-meanings. Language comes from context. */
export function VerseCard({ verse }: { verse: Verse }): React.JSX.Element {
  const { language } = useLanguage();
  // Word-meanings come from the bundled DB (offline, English-only).
  const dictEntries = useMemo((): [string, string][] => {
    return Object.entries(verse.engDict ?? {}).filter(
      ([word, meaning]: [string, string]): boolean =>
        word.trim() !== "" && String(meaning).trim() !== "",
    );
  }, [verse]);
  const showDict = language === "en" && dictEntries.length > 0;

  return (
    <Card
      className="mb-4 mt-[18px] gap-0 rounded-[20px] border p-[22px] shadow-none"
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
        <WordMeanings
          key={`${verse.chapter}.${verse.verse}.${language}`}
          entries={dictEntries}
        />
      ) : null}
    </Card>
  );
}

/** Share + Save row for a verse. Captures the screen's ViewShot (passed in
 * via ref so the shared PNG is exactly what is on screen). */
export function VerseActions({
  verse,
  shotRef,
}: {
  verse: Verse;
  shotRef: RefObject<ViewShotRef | null>;
}): React.JSX.Element {
  const { language } = useLanguage();
  const { isSaved, addSaved, removeSaved } = useDB();
  const [sharing, setSharing] = useState<boolean>(false);
  // Ref mirror of `sharing`: state updates need a re-render, so two taps
  // in the same frame would both see false. The ref guards synchronously.
  const sharingRef = useRef<boolean>(false);
  const verseKey = `${verse.chapter}.${verse.verse}`;
  // Bookmark state keyed by verse: null (or a stale key) means unknown —
  // the button renders neutral/disabled until a read or toggle resolves
  // for the on-screen verse, so a first paint never claims "unsaved".
  const [savedState, setSavedState] = useState<{ key: string; value: boolean } | null>(null);
  const shownSaved = savedState !== null && savedState.key === verseKey ? savedState.value : null;
  // Intended end state per verse, each tagged with a monotonic op id so
  // superseded taps are detected by identity, not by value (alternating
  // taps can end on the same value an earlier op used). Rapid taps
  // compute intent from the latest pending op instead of the still-stale
  // badge, so save→unsave→save converges on the last tap. Unknown state
  // (first read still in flight) ignores the tap.
  const targetRef = useRef<Map<string, { seq: number; value: boolean }>>(new Map());
  const seqRef = useRef<number>(0);
  // Verse on screen right now. A slow toggle resolving after a Prev/Next
  // must not set state for the new verse (the effect below reloads the
  // correct state for it).
  const liveKeyRef = useRef<string>("");
  // Toggles applied per verse key. A same-verse effect read that started
  // before the latest applied toggle must not clobber its result with a
  // possibly pre-write value.
  const toggleGenRef = useRef<Map<string, number>>(new Map());

  // Bookmark state follows the displayed verse. A null read (DB error)
  // keeps the old state instead of flashing "unsaved".
  const refreshSaved = useCallback(async (chapter: number, verseNum: number, cancelled: { current: boolean }): Promise<void> => {
    const key = `${chapter}.${verseNum}`;
    const seenGen = toggleGenRef.current.get(key) ?? 0;
    const s = await isSaved(chapter, verseNum);
    if (
      !cancelled.current &&
      s !== null &&
      (toggleGenRef.current.get(key) ?? 0) === seenGen &&
      liveKeyRef.current === key
    ) {
      setSavedState({ key, value: s });
    }
  }, [isSaved]);

  useEffect(() => {
    const key = `${verse.chapter}.${verse.verse}`;
    liveKeyRef.current = key;
    const cancelled = { current: false };
    // Routed through the shared queue so this read never lands on an
    // uncommitted write from another tab.
    void enqueueBookmarkTask(async (): Promise<void> => {
      await refreshSaved(verse.chapter, verse.verse, cancelled);
    });
    return (): void => {
      cancelled.current = true;
    };
  }, [verse.chapter, verse.verse, refreshSaved]);

  useFocusEffect(
    useCallback((): (() => void) => {
      // Tabs stay mounted: returning from the Saved tab after an unsave
      // would otherwise leave a stale "Saved" badge, and the next tap
      // would re-save instead of staying removed. Re-read the live verse
      // with the same guards as above, queued behind any in-flight
      // cross-tab write so it can't observe a half-committed state.
      const cancelled = { current: false };
      void enqueueBookmarkTask(async (): Promise<void> => {
        await refreshSaved(verse.chapter, verse.verse, cancelled);
      });
      return (): void => {
        cancelled.current = true;
      };
    }, [verse.chapter, verse.verse, refreshSaved]),
  );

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
        console.log("[verse] image share failed, falling back to text", e);
        try {
          const text = `${shlokaFor(v, language).replace(/\s+/g, " ").trim()}\n\nChapter ${v.chapter} · Verse ${v.verse} — Daily Gita`;
          await Share.share({ message: text });
        } catch (err) {
          console.log("[verse] text share failed", err);
        } finally {
          sharingRef.current = false;
          setSharing(false);
        }
      }
    })();
  };

  const toggleSave = (): void => {
    const key = `${verse.chapter}.${verse.verse}`;
    // Intent comes from the latest pending op when taps outrun renders,
    // else the badge. Unknown state (first read still in flight) ignores
    // the tap rather than acting on a guessed value (button is disabled).
    const pending = targetRef.current.get(key);
    const current = pending !== undefined ? pending.value : shownSaved;
    if (current === undefined || current === null) return;
    const next = !current;
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    targetRef.current.set(key, { seq, value: next });
    // Ordered through the shared cross-tab queue so a toggle and a
    // Saved-tab unsave can't interleave mid-flight.
    const run = async (): Promise<void> => {
      // Single-direction writes: an add can never delete and a remove
      // can never resurrect, so cross-tab races converge instead of
      // flipping the wrong way (e.g. a stale "Saved" tap becomes a
      // no-op delete, never a re-insert).
      const ok = next
        ? await addSaved(verse.chapter, verse.verse)
        : await removeSaved(verse.chapter, verse.verse);
      // Only the newest op for this verse owns the outcome — identity by
      // sequence, not value, so alternating taps can't alias. Older ops
      // are superseded (their writes already landed idempotently), and a
      // failed op leaves a pending newer intent alone.
      const latest = targetRef.current.get(key);
      if (latest === undefined || latest.seq !== seq) return;
      targetRef.current.delete(key);
      if (!ok) {
        Alert.alert("Bookmark", "Couldn't update the bookmark. Please try again.");
        return;
      }
      // A verse change since the tap means the effect above owns the
      // current verse's state.
      if (liveKeyRef.current === key) {
        toggleGenRef.current.set(key, (toggleGenRef.current.get(key) ?? 0) + 1);
        setSavedState({ key, value: next });
      }
    };
    void enqueueBookmarkTask(run);
  };

  return (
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
        className="h-[52px] flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border"
        style={
          shownSaved
            ? { backgroundColor: palette.gold, borderColor: palette.gold }
            : { borderColor: "rgba(183, 186, 0, 0.4)", opacity: shownSaved === null ? 0.5 : 1 }
        }
        onPress={toggleSave}
        accessibilityLabel={
          shownSaved ? "Remove bookmark" : "Save this verse"
        }
        accessibilityState={{ selected: shownSaved ?? false }}
        disabled={shownSaved === null}
      >
        <Ionicons
          name={shownSaved ? "bookmark" : "bookmark-outline"}
          size={18}
          color={shownSaved ? palette.bgDeep : palette.gold}
        />
        <Text
          style={{
            color: shownSaved ? palette.bgDeep : palette.gold,
            fontSize: 15,
            fontWeight: "600",
          }}
        >
          {shownSaved ? "Saved" : "Save"}
        </Text>
      </Pressable>
    </HStack>
  );
}
