import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import {
  definitionFor,
  shlokaFor,
  useDB,
  type Verse,
} from "../components/SQLite";
import { useLanguage } from "../components/LanguageContext";
import { Eyebrow, IconButton, Ornament, Screen, TopBar } from "../components/ui";
import { palette } from "../components/theme";
import SplashScreen from "../components/SplashScreen";

export default function Home(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const params = useLocalSearchParams<{ chapter?: string; verse?: string }>();
  const { getVerseBySno, getSno, getVerseOfDay, getTotalCount, recordVisit } =
    useDB();
  const { language } = useLanguage();

  const [verse, setVerse] = useState<Verse | null>(null);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  const lastRecorded = useRef<number | null>(null);
  const initialized = useRef(false);

  const openDrawer = () => {
    navigation.dispatch(DrawerActions.openDrawer());
  };

  const showVerse = useCallback(
    async (sno: number, record = true) => {
      const v = await getVerseBySno(sno);
      if (!v) {
        setError("Verse not found.");
        return;
      }
      setError(null);
      setVerse(v);
      if (record && lastRecorded.current !== v.sno) {
        lastRecorded.current = v.sno;
        await recordVisit(v.chapter, v.verse);
      } else if (lastRecorded.current === null) {
        lastRecorded.current = v.sno;
      }
    },
    [getVerseBySno, recordVisit],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ch = params.chapter ? Number(params.chapter) : NaN;
      const vs = params.verse ? Number(params.verse) : NaN;
      if (!Number.isInteger(ch) && !Number.isInteger(vs) && initialized.current) {
        return;
      }
      if (Number.isInteger(ch) && Number.isInteger(vs)) {
        initialized.current = true;
        const sno = await getSno(ch, vs);
        if (!cancelled) {
          if (sno === null) {
            setError(`Verse ${ch}.${vs} not found.`);
          } else {
            await showVerse(sno);
          }
          return;
        }
      }
      if (!cancelled) {
        setTotal(await getTotalCount());
        const today = await getVerseOfDay();
        if (!cancelled) {
          if (today) {
            initialized.current = true;
            setError(null);
            setVerse(today);
            lastRecorded.current = today.sno;
            await recordVisit(today.chapter, today.verse);
          } else {
            setError("Could not load verses from the database.");
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.chapter, params.verse]);

  const step = (dir: 1 | -1) => {
    if (!verse) return;
    const link = dir === 1 ? verse.nextSno : verse.prevSno;
    const fallback = verse.sno + dir;
    const target =
      Number.isInteger(link) && link !== verse.sno ? link : fallback;
    void showVerse(total > 0 ? (target + total) % total : target);
  };

  const submitSearch = async () => {
    const match = query.trim().match(/^(\d+)\s*[.\s]\s*(\d+)$/);
    if (!match) {
      setError("Enter a verse like 2.11");
      return;
    }
    const sno = await getSno(Number(match[1]), Number(match[2]));
    if (sno === null) {
      setError(`Verse ${match[1]}.${match[2]} not found.`);
      return;
    }
    setQuery("");
    await showVerse(sno);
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
            onPress={() => {}}
          />
        }
      />

      <View style={styles.searchWrap}>
        <Ionicons
          name="search-outline"
          size={18}
          color={palette.inkFaint}
          style={styles.searchIcon}
        />
        <TextInput
          style={styles.search}
          autoComplete="off"
          autoCorrect={false}
          placeholder="Jump to verse · e.g. 2.11"
          placeholderTextColor={palette.inkFaint}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            if (error) setError(null);
          }}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
          keyboardType="numbers-and-punctuation"
        />
        {query.length > 0 ? (
          <Pressable onPress={() => setQuery("")} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={palette.inkFaint} />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <View style={styles.error}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={palette.danger}
          />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {!verse ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={palette.gold} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <Eyebrow>
            Chapter {verse.chapter} · Verse {verse.verse}
          </Eyebrow>
          <Text style={styles.heading}>
            {language === "en"
              ? "The Song Divine"
              : language === "hi"
                ? "दिव्य गीत"
                : "దివ్య గీతం"}
          </Text>

          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              {language === "en"
                ? "Sanskrit"
                : language === "hi"
                  ? "श्लोक"
                  : "శ్లోకం"}
            </Text>
            <Text style={styles.shloka}>{shlokaFor(verse, language)}</Text>
            {language === "en" && verse.engShloka ? (
              <>
                <Ornament />
                <Text style={styles.translit}>{verse.engShloka}</Text>
              </>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardLabel}>
              {language === "en"
                ? "Translation"
                : language === "hi"
                  ? "अनुवाद"
                  : "అనువాదం"}
            </Text>
            <Text style={styles.translation}>
              {definitionFor(verse, language)}
            </Text>
          </View>

          {Object.entries(verse.engDict).length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Word Meanings</Text>
              {Object.entries(verse.engDict).map(([word, meaning], i, arr) => (
                <View
                  key={word}
                  style={[
                    styles.dictRow,
                    i === arr.length - 1 && styles.dictRowLast,
                  ]}
                >
                  <Text style={styles.dictWord}>{word}</Text>
                  <Text style={styles.dictMeaning}>{meaning}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.navRow}>
            <Pressable
              style={styles.navBtn}
              onPress={() => step(-1)}
              accessibilityLabel="Previous verse"
            >
              <Ionicons name="chevron-back" size={22} color={palette.gold} />
              <Text style={styles.navText}>Prev</Text>
            </Pressable>
            <Pressable
              style={[styles.navBtn, styles.navBtnPrimary]}
              onPress={() => step(1)}
              accessibilityLabel="Next verse"
            >
              <Text style={[styles.navText, styles.navTextPrimary]}>Next</Text>
              <Ionicons
                name="chevron-forward"
                size={22}
                color={palette.bgDeep}
              />
            </Pressable>
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.25)",
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 14,
    height: 52,
    gap: 8,
  },
  searchIcon: { opacity: 0.8 },
  search: { flex: 1, color: palette.ink, fontSize: 16, height: "100%" },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 20,
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(228, 105, 94, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(228, 105, 94, 0.4)",
  },
  errorText: { color: "#F0938A", fontSize: 14, flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 },
  heading: {
    fontFamily: "Marcellus",
    color: palette.ink,
    fontSize: 30,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 18,
  },
  card: {
    backgroundColor: palette.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.18)",
    padding: 22,
    marginBottom: 16,
  },
  cardLabel: {
    color: palette.gold,
    fontSize: 11,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  shloka: {
    fontFamily: "TiroDevanagariSanskrit",
    color: palette.ink,
    fontSize: 22,
    lineHeight: 36,
    textAlign: "center",
  },
  translit: {
    fontFamily: "TiroDevanagariSanskrit",
    color: palette.inkDim,
    fontSize: 17,
    lineHeight: 29,
    textAlign: "center",
    fontStyle: "italic",
  },
  translation: {
    fontFamily: "TiroDevanagariSanskrit",
    color: palette.ink,
    fontSize: 17.5,
    lineHeight: 29,
  },
  dictRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(185, 196, 214, 0.12)",
  },
  dictRowLast: { borderBottomWidth: 0 },
  dictWord: {
    flex: 1,
    fontFamily: "TiroDevanagariSanskrit",
    color: palette.goldBright,
    fontSize: 16,
    lineHeight: 24,
  },
  dictMeaning: { flex: 1.4, color: palette.inkDim, fontSize: 15, lineHeight: 24 },
  navRow: { flexDirection: "row", gap: 12, marginTop: 4 },
  navBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.4)",
    backgroundColor: "transparent",
  },
  navBtnPrimary: { backgroundColor: palette.gold, borderColor: palette.gold },
  navText: { color: palette.gold, fontSize: 16, fontWeight: "600" },
  navTextPrimary: { color: palette.bgDeep },
});
