import { useCallback, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import { useDB, type HistoryEntry } from "../components/SQLite";
import { IconButton, Screen, TopBar } from "../components/ui";
import { palette } from "../components/theme";

export default function History(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const router = useRouter();
  const { getHistory, clearHistory } = useDB();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const load = useCallback(async () => {
    setEntries(await getHistory());
  }, [getHistory]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openVerse = (entry: HistoryEntry) => {
    router.push({
      pathname: "/",
      params: { chapter: String(entry.chapter), verse: String(entry.verse) },
    });
  };

  const confirmClear = () => {
    Alert.alert("Clear history?", "All recorded verses will be removed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          await clearHistory();
          await load();
        },
      },
    ]);
  };

  const dates = [...new Set(entries.map((e) => e.date))];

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
        <View style={styles.empty}>
          <Ionicons
            name="time-outline"
            size={56}
            color="rgba(183, 186, 0, 0.4)"
          />
          <Text style={styles.emptyTitle}>No verses yet</Text>
          <Text style={styles.emptyText}>
            Verses you read will appear here, grouped by day.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          {dates.map((date) => (
            <View key={date} style={styles.group}>
              <Text style={styles.date}>{date}</Text>
              <View style={styles.card}>
                {entries
                  .filter((e) => e.date === date)
                  .map((e, i, arr) => (
                    <Pressable
                      key={e.id}
                      onPress={() => openVerse(e)}
                      style={[
                        styles.row,
                        i === arr.length - 1 && styles.rowLast,
                      ]}
                    >
                      <View style={styles.rowText}>
                        <Text style={styles.ref}>
                          Chapter {e.chapter} · Verse {e.verse}
                        </Text>
                        <Text style={styles.time}>{e.time}</Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={palette.inkFaint}
                      />
                    </Pressable>
                  ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  group: { marginBottom: 20 },
  date: {
    fontFamily: "Marcellus",
    color: palette.gold,
    fontSize: 17,
    marginBottom: 10,
    marginLeft: 4,
  },
  card: {
    backgroundColor: palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.18)",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(185, 196, 214, 0.12)",
    gap: 8,
  },
  rowLast: { borderBottomWidth: 0 },
  rowText: { flex: 1 },
  ref: { color: palette.ink, fontSize: 16.5, fontWeight: "500" },
  time: { color: palette.inkFaint, fontSize: 13, marginTop: 2 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  emptyTitle: {
    fontFamily: "Marcellus",
    color: palette.ink,
    fontSize: 24,
    marginTop: 16,
  },
  emptyText: {
    color: palette.inkDim,
    fontSize: 15,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 23,
  },
});
