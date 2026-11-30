import { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import "./../assets/global.css";
import { StyleSheet } from "react-native";
import * as Font from "expo-font";
import * as Notifications from "expo-notifications";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { SQLiteProvider } from "expo-sqlite";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LanguageProvider } from "../components/LanguageContext";
import { GluestackUIProvider } from "../components/gluestack/gluestack-ui-provider";
import { palette } from "../components/theme";

function TabIcon({ name, color, size }: { name: keyof typeof Ionicons.glyphMap; color: unknown; size: unknown }): React.JSX.Element {
  return (
    <Ionicons
      name={name}
      size={typeof size === "number" ? size : 24}
      color={typeof color === "string" ? color : palette.gold}
    />
  );
}

export default function RootLayout(): React.JSX.Element {
  const router = useRouter();

  const openFromNotification = (data: unknown): void => {
    if (typeof data !== "object" || data === null) return;
    const record = data as Record<string, unknown>;
    const ch = Number(record.chapter);
    const vs = Number(record.verse);
    if (Number.isInteger(ch) && Number.isInteger(vs)) {
      router.replace({
        pathname: "/",
        params: { chapter: String(ch), verse: String(vs), from: "notification" },
      });
    }
  };

  useEffect((): void | (() => void) => {
    Notifications.setNotificationHandler({
      handleNotification: () =>
        Promise.resolve({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
    });

    let sub: Notifications.EventSubscription | undefined;
    void (async (): Promise<void> => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last) {
          openFromNotification(last.notification.request.content.data);
        }
        sub = Notifications.addNotificationResponseReceivedListener(
          (response: Notifications.NotificationResponse): void => {
            openFromNotification(response.notification.request.content.data);
          },
        );
      } catch (e) {
        console.log("[notifications] response listener failed", e);
      }
    })();
    return (): void => {
      sub?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect((): void => {
    void (async (): Promise<void> => {
      try {
        await Font.loadAsync({
          Marcellus: require("./../assets/fonts/Marcellus-Regular.ttf") as number,
          TiroDevanagariSanskrit: require("./../assets/fonts/TiroDevanagariSanskrit-Regular.ttf") as number,
        });
        console.log("[fonts] custom fonts loaded");
      } catch (e) {
        console.log("[fonts] custom fonts failed, using system fonts", e);
      }
    })();
  }, []);

  return (
    <SQLiteProvider
      databaseName="gita.db"
      assetSource={{ assetId: require("./../assets/gita.db") as number }}
    >
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="light" />
        <SafeAreaProvider>
          <GluestackUIProvider mode="dark">
          <LanguageProvider>
            <Tabs
              screenOptions={{
                headerShown: false,
                tabBarStyle: {
                  backgroundColor: palette.bgDeep,
                  borderTopColor: "rgba(185, 196, 214, 0.12)",
                  paddingBottom: 26,
                  height: 84,
                },
                tabBarActiveTintColor: palette.gold,
                tabBarInactiveTintColor: palette.inkFaint,
                tabBarLabelStyle: { fontSize: 11 },
              }}
            >
              <Tabs.Screen
                name="index"
                options={{
                  title: "Today",
                  tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
                    <TabIcon name="sunny-outline" color={color} size={size} />
                  ),
                }}
              />
              <Tabs.Screen
                name="search"
                options={{
                  title: "Search",
                  tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
                    <TabIcon name="search-outline" color={color} size={size} />
                  ),
                }}
              />
              <Tabs.Screen
                name="History"
                options={{
                  title: "History",
                  tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
                    <TabIcon name="time-outline" color={color} size={size} />
                  ),
                }}
              />
              <Tabs.Screen
                name="Settings"
                options={{
                  title: "Settings",
                  tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
                    <TabIcon name="settings-outline" color={color} size={size} />
                  ),
                }}
              />
              <Tabs.Screen
                name="TOS"
                options={{ href: null, tabBarStyle: { display: "none" } }}
              />
              <Tabs.Screen
                name="PP"
                options={{ href: null, tabBarStyle: { display: "none" } }}
              />
              <Tabs.Screen
                name="Feedback"
                options={{ href: null, tabBarStyle: { display: "none" } }}
              />
            </Tabs>
          </LanguageProvider>
          </GluestackUIProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </SQLiteProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
});
