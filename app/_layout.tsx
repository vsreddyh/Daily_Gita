import { useEffect, useState } from "react";
import { Stack, useRouter } from "expo-router";
import "./../assets/global.css";
import { StyleSheet, View } from "react-native";
import * as Font from "expo-font";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { SQLiteProvider } from "expo-sqlite";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LanguageProvider } from "../components/LanguageContext";
import { GluestackUIProvider } from "../components/gluestack/gluestack-ui-provider";
import { palette } from "../components/theme";
import SplashScreen from "../components/SplashScreen";

export default function RootLayout(): React.JSX.Element {
  const router = useRouter();
  // App launch splash rendered here (above the tab navigator) so the
  // bottom tab bar never shows underneath it.
  const [splashDone, setSplashDone] = useState(false);

  const openFromNotification = (data: unknown): void => {
    if (typeof data !== "object" || data === null) return;
    const record = data as Record<string, unknown>;
    const ch = Number(record.chapter);
    const vs = Number(record.verse);
    if (Number.isInteger(ch) && Number.isInteger(vs)) {
      router.replace({
        pathname: "/verse/[chapter]/[verse]",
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
            {/* Info pages are siblings of the tab group (not tabs), so
                router.push("/TOS") resolves instead of falling back. */}
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="verse/[chapter]/[verse]" />
              <Stack.Screen name="TOS" />
              <Stack.Screen name="PP" />
              <Stack.Screen name="Feedback" />
            </Stack>
            {!splashDone ? (
              <View style={styles.splashOverlay} pointerEvents="auto">
                <SplashScreen onDone={() => setSplashDone(true)} />
              </View>
            ) : null}
          </LanguageProvider>
          </GluestackUIProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </SQLiteProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
  splashOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 10,
    elevation: 10,
  },
});
