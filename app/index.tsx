import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  TextInput,
  View,
  Text,
  Image,
  Pressable,
  ImageSourcePropType,
  Dimensions,
} from "react-native";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { NavigationProp } from "../types/customTypes";
import {
  definitionFor,
  shlokaFor,
  useDB,
  type Verse,
} from "../components/SQLite";
import { useLanguage } from "../components/LanguageContext";

const { height } = Dimensions.get("window");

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

  // Initial load: deep link from History, otherwise verse of the day.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setTotal(await getTotalCount());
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
            return;
          }
        }
      }
      if (!cancelled) {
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

  const goPrev = () => {
    if (!verse) return;
    const target =
      Number.isInteger(verse.prevSno) && verse.prevSno !== verse.sno
        ? verse.prevSno
        : verse.sno - 1;
    void showVerse(total > 0 ? (target + total) % total : target);
  };

  const goNext = () => {
    if (!verse) return;
    const target =
      Number.isInteger(verse.nextSno) && verse.nextSno !== verse.sno
        ? verse.nextSno
        : verse.sno + 1;
    void showVerse(total > 0 ? target % total : target);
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

  const dictEntries = verse ? Object.entries(verse.engDict) : [];

  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
    >
      <View className="w-full items-center min-h-full bg-[#001F3F] pt-14 pb-10">
        <View className=" w-[90%] h-[5%] flex-row justify-between items-center">
          <Pressable className="w-fit h-fit" onPress={openDrawer}>
            <Image
              style={{
                width: height * 0.05,
                height: height * 0.05,
              }}
              source={
                require("./../assets/images/menu.png") as ImageSourcePropType
              }
            />
          </Pressable>
          <TextInput
            className="bg-white w-[80%] h-[80%] rounded-3xl pl-4 pb-0 pt-0"
            autoComplete="off"
            autoCorrect={false}
            placeholder="Enter Verse(eg:- 2.11)"
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              if (error) setError(null);
            }}
            onSubmitEditing={submitSearch}
            returnKeyType="search"
          />
        </View>

        {error ? (
          <Text
            className="color-[#ff7b7b] mt-2"
            style={{ fontSize: height * 0.018 }}
          >
            {error}
          </Text>
        ) : null}

        {!verse ? (
          <View className="flex-1 items-center justify-center py-20">
            <ActivityIndicator size="large" color="#B7BA00" />
          </View>
        ) : (
          <View className="w-[90%] flex items-center h-[100%]">
            <Text
              className="color-[#B7BA00] my-9 text-center"
              style={{ fontSize: height * 0.042 }}
            >
              Chapter {verse.chapter} Verse {verse.verse}
            </Text>
            <View className="flex-row w-[95%] mb-9 items-center justify-between">
              <Pressable className="h-fit w-fit p-2" onPress={goPrev}>
                <Image
                  style={{
                    width: height * 0.03,
                    height: height * 0.03,
                  }}
                  source={
                    require("./../assets/images/back.png") as ImageSourcePropType
                  }
                />
              </Pressable>
              <Text
                className="color-[#B7BA00]"
                style={{ fontSize: height * 0.02 }}
              >
                {language === "en"
                  ? "Sanskrit Verse"
                  : language === "hi"
                    ? "श्लोक"
                    : "శ్లోకం"}
              </Text>
              <Pressable className="h-fit w-fit p-2" onPress={goNext}>
                <Image
                  style={{
                    width: height * 0.03,
                    height: height * 0.03,
                  }}
                  source={
                    require("./../assets/images/forward.png") as ImageSourcePropType
                  }
                />
              </Pressable>
            </View>
            <Text
              className="color-white mb-9 text-center leading-8"
              style={{ fontSize: height * 0.02 }}
            >
              {shlokaFor(verse, language)}
            </Text>
            {language === "en" ? (
              <Text
                className="color-white mb-9 text-center leading-8"
                style={{ fontSize: height * 0.02 }}
              >
                {verse.engShloka}
              </Text>
            ) : null}
            <Text
              className="color-white mb-9 text-center leading-8"
              style={{ fontSize: height * 0.02 }}
            >
              {definitionFor(verse, language)}
            </Text>
            <Text
              className="color-[#B7BA00] mb-5"
              style={{ fontSize: height * 0.03 }}
            >
              Word to word meaning
            </Text>
            <View className="w-full">
              {dictEntries.length === 0 ? (
                <Text
                  className="color-white mb-9 text-center"
                  style={{ fontSize: height * 0.02 }}
                >
                  —
                </Text>
              ) : (
                dictEntries.map(([word, meaning]) => (
                  <Text
                    key={word}
                    className="color-white mb-3 text-center leading-7"
                    style={{ fontSize: height * 0.02 }}
                  >
                    {word} — {meaning}
                  </Text>
                ))
              )}
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
