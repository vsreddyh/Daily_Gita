import { useCallback, useState } from "react";
import { Alert, ScrollView } from "react-native";
import { Box } from "../components/gluestack/box";
import { VStack } from "../components/gluestack/vstack";
import { Text } from "../components/gluestack/text";
import { Pressable } from "../components/gluestack/pressable";
import { Card } from "../components/gluestack/card";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import { useDB, type HistoryEntry } from "../components/SQLite";
import { IconButton, Screen, TopBar } from "../components/ui";
import { fonts, palette } from "../components/theme";

export default function History(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const router = useRouter();
  const { getHistory, clearHistory } = useDB();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const load = useCallback(async (): Promise<void> => {
    setEntries(await getHistory());
  }, [getHistory]);

  useFocusEffect(
    useCallback((): void => {
      void load();
    }, [load]),
  );

  const openVerse = (entry: HistoryEntry): void => {
    router.push({
      pathname: "/",
      params: { chapter: String(entry.chapter), verse: String(entry.verse) },
    });
  };

  const confirmClear = (): void => {
    Alert.alert("Clear history?", "All recorded verses will be removed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async (): Promise<void> => {
          await clearHistory();
          await load();
        },
      },
    ]);
  };

  const dates = [...new Set(entries.map((e: HistoryEntry) => e.date))];

  return (
    <Screen>
      <TopBar
        title="History"
        onMenu={() => navigation.dispatch(DrawerActions.openDrawer())}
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
      {entries.length === 0 ? (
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
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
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
                {date}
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
                          {e.time}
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
