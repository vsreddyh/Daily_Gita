import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  Image,
  Pressable,
  ImageSourcePropType,
  Dimensions,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { NavigationProp } from "../types/customTypes";
import { useDB, type HistoryEntry } from "../components/SQLite";

const { height } = Dimensions.get("window");

export default function History(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const router = useRouter();
  const { getHistory, clearHistory } = useDB();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const openDrawer = () => {
    navigation.dispatch(DrawerActions.openDrawer());
  };

  const load = useCallback(async () => {
    setEntries(await getHistory());
  }, []);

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

  const clearAll = async () => {
    await clearHistory();
    await load();
  };

  const dates = [...new Set(entries.map((e) => e.date))];

  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
    >
      <View className="w-full items-center min-h-full bg-[#001F3F] pt-14 pb-10">
        <View className=" w-[90%] h-[5%] flex-row justify-between items-center mb-8">
          <Pressable
            className="w-fit h-full flex justify-center items-center "
            onPress={openDrawer}
          >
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
          <Text
            className="color-[#B7BA00] h-fit"
            style={{ fontSize: height * 0.04 }}
          >
            History
          </Text>
          <Pressable
            className="w-fit h-full flex justify-center items-center "
            onPress={clearAll}
          >
            <Image
              style={{
                width: height * 0.05,
                height: height * 0.05,
              }}
              source={
                require("./../assets/images/delete.png") as ImageSourcePropType
              }
            />
          </Pressable>
        </View>

        {entries.length === 0 ? (
          <Text
            className="color-[#B7BA00] mt-10 text-center px-10"
            style={{ fontSize: height * 0.022 }}
          >
            No verses read yet. Verses you open will appear here.
          </Text>
        ) : (
          <View className="w-[90%] flex items-center">
            {dates.map((date) => (
              <View key={date} className="flex w-full mb-6">
                <Text
                  className="color-[#B7BA00] pb-3"
                  style={{ fontSize: height * 0.025 }}
                >
                  {date}
                </Text>
                {entries
                  .filter((e) => e.date === date)
                  .map((e) => (
                    <Pressable key={e.id} onPress={() => openVerse(e)}>
                      <View className="w-[90%] flex-row justify-between items-center self-center py-1">
                        <Text
                          className="color-[#B7BA00] pb-1"
                          style={{ fontSize: height * 0.025 }}
                        >
                          {e.time}
                        </Text>
                        <Text
                          className="color-[#B7BA00] pb-1"
                          style={{ fontSize: height * 0.025 }}
                        >
                          Chapter {e.chapter} Verse {e.verse}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
