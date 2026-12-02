import { useEffect, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { Box } from "../../../components/gluestack/box";
import { HStack } from "../../../components/gluestack/hstack";
import { Text } from "../../../components/gluestack/text";
import { Pressable } from "../../../components/gluestack/pressable";
import { Spinner } from "../../../components/gluestack/spinner";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";
import { useDB, type Verse } from "../../../components/SQLite";
import { Eyebrow, IconButton, Screen, TopBar } from "../../../components/ui";
import { palette } from "../../../components/theme";
import { VerseActions, VerseCard } from "../../../components/VerseCard";

/** Generic verse reader, stack-pushed (no new tab) from search, history,
 * journey, notifications and the widget. Plain reading: no streak, journey
 * or widget side effects — those stay tied to the Today tab. */
export default function Reader(): React.JSX.Element {
  const params = useLocalSearchParams<{
    chapter?: string;
    verse?: string;
    from?: string;
  }>();
  const router = useRouter();
  const { getVerse, getAdjacentVerse, recordVisit } = useDB();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shotRef = useRef<ViewShotRef | null>(null);
  const lastRecorded = useRef<string | null>(null);

  const ch = params.chapter ? Number(params.chapter) : NaN;
  const vs = params.verse ? Number(params.verse) : NaN;
  const source = typeof params.from === "string" ? params.from : "link";
  const paramsValid = Number.isInteger(ch) && Number.isInteger(vs);

  useEffect(() => {
    if (!paramsValid) {
      return (): void => {};
    }
    let cancelled = false;
    void (async (): Promise<void> => {
      const v = await getVerse(ch, vs);
      if (cancelled) return;
      if (!v) {
        setVerse(null);
        setError("Verse not found.");
        return;
      }
      setError(null);
      setVerse(v);
      const key = `${v.chapter}.${v.verse}`;
      if (lastRecorded.current !== key) {
        lastRecorded.current = key;
        await recordVisit(v.chapter, v.verse, source);
      }
    })();
    return (): void => {
      cancelled = true;
    };
  }, [paramsValid, ch, vs, source, getVerse, recordVisit]);

  const goBack = (): void => {
    router.back();
  };

  const step = (dir: 1 | -1): void => {
    if (!verse) return;
    void (async (): Promise<void> => {
      const adj = await getAdjacentVerse(verse.chapter, verse.verse, dir);
      if (adj === null) {
        setError("Verse not found.");
        return;
      }
      setError(null);
      // Same screen, new params: the effect above loads the verse and
      // records the visit as a browse.
      router.setParams({
        chapter: String(adj.chapter),
        verse: String(adj.verse),
        from: "browse",
      });
    })();
  };

  const title =
    verse !== null
      ? `Chapter ${verse.chapter} · Verse ${verse.verse}`
      : "Verse";
  // Invalid route params are derived during render (not set in an
  // effect), so a bad deep link shows the error without a fetch.
  const loadError = error ?? (!paramsValid ? "Verse not found." : null);

  return (
    <Screen>
      <TopBar
        title={title}
        left={
          <IconButton
            name="arrow-back"
            onPress={goBack}
            label="Go back"
          />
        }
      />

      {loadError ? (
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
            {loadError}
          </Text>
        </HStack>
      ) : null}

      {!paramsValid || !verse ? (
        <Box className="flex-1 items-center justify-center">
          <Spinner size="large" color={palette.gold} />
        </Box>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Same share-image contract as Today: ViewShot captures exactly
          what is on screen. */}
          <ViewShot
            ref={shotRef}
            style={{ backgroundColor: palette.bg }}
          >
            <Eyebrow>
              Chapter {verse.chapter} · Verse {verse.verse}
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
