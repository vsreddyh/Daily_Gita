import { useEffect } from "react";
import { Drawer } from "expo-router/drawer";
import "./../assets/global.css";
import { StyleSheet, Text, View } from "react-native";
import * as Font from "expo-font";
import * as ExpoSplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Octicons from "@expo/vector-icons/Octicons";
import Entypo from "@expo/vector-icons/Entypo";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { StatusBar } from "expo-status-bar";
import { SQLiteProvider } from "expo-sqlite";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  DrawerContentScrollView,
  DrawerItem,
  type DrawerContentComponentProps,
} from "expo-router/drawer";
import { LanguageProvider } from "../components/LanguageContext";
import { palette } from "../components/theme";

ExpoSplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout(): React.JSX.Element {
  const router = useRouter();

  const openFromNotification = (data: unknown) => {
    if (typeof data !== "object" || data === null) return;
    const record = data as Record<string, unknown>;
    const ch = Number(record.chapter);
    const vs = Number(record.verse);
    if (Number.isInteger(ch) && Number.isInteger(vs)) {
      router.replace({
        pathname: "/",
        params: { chapter: String(ch), verse: String(vs) },
      });
    }
  };

  useEffect(() => {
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
    void (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last) {
          openFromNotification(last.notification.request.content.data);
        }
        sub = Notifications.addNotificationResponseReceivedListener(
          (response) => {
            openFromNotification(response.notification.request.content.data);
          },
        );
      } catch (e) {
        console.log("[notifications] response listener failed", e);
      }
    })();
    return () => {
      sub?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await Font.loadAsync({
          Marcellus: require("./../assets/fonts/Marcellus-Regular.ttf") as number,
          TiroDevanagariSanskrit: require("./../assets/fonts/TiroDevanagariSanskrit-Regular.ttf") as number,
        });
        console.log("[fonts] custom fonts loaded");
      } catch (e) {
        console.log("[fonts] custom fonts failed, using system fonts", e);
      } finally {
        if (!cancelled) {
          ExpoSplashScreen.hideAsync().catch(() => {});
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SQLiteProvider
      databaseName="gita.db"
      assetSource={{ assetId: require("./../assets/gita.db") as number }}
    >
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="light" />
        <SafeAreaProvider>
          <LanguageProvider>
            <Drawer
              screenOptions={{
                headerShown: false,
                drawerStyle: { backgroundColor: palette.bgDeep, width: 300 },
                drawerActiveBackgroundColor: palette.goldSoft,
                drawerActiveTintColor: palette.goldBright,
                drawerInactiveTintColor: palette.inkDim,
                overlayColor: "rgba(2, 8, 18, 0.6)",
              }}
              drawerContent={(props: DrawerContentComponentProps) => (
                <CustomDrawerContent {...props} />
              )}
            >
              <Drawer.Screen name="index" options={{ title: "Today's Verse" }} />
              <Drawer.Screen name="History" options={{ title: "History" }} />
              <Drawer.Screen name="Settings" options={{ title: "Settings" }} />
              <Drawer.Screen name="TOS" options={{ title: "Terms of Service" }} />
              <Drawer.Screen name="PP" options={{ title: "Privacy Policy" }} />
              <Drawer.Screen
                name="Feedback"
                options={{ title: "Feedback & Support" }}
              />
            </Drawer>
          </LanguageProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </SQLiteProvider>
  );
}

const ICON = 24;

function CustomDrawerContent(
  props: DrawerContentComponentProps,
): React.JSX.Element {
  const { navigation, state } = props;
  const active = state.routes[state.index]?.name;

  const item = (
    name: string,
    label: string,
    icon: React.JSX.Element,
  ) => (
    <DrawerItem
      key={name}
      label={label}
      focused={active === name}
      icon={() => icon}
      onPress={() => navigation.navigate(name)}
      labelStyle={[
        styles.itemLabel,
        active === name && styles.itemLabelActive,
      ]}
      style={[styles.item, active === name && styles.itemActive]}
    />
  );

  return (
    <DrawerContentScrollView
      {...props}
      contentContainerStyle={styles.scrollContent}
      style={styles.scroll}
    >
      <View style={styles.brand}>
        <Text style={styles.brandKicker}>श्रीमद्</Text>
        <Text style={styles.brandTitle}>Bhagavad Gita</Text>
        <Text style={styles.brandSub}>A verse a day</Text>
      </View>
      <View style={styles.divider} />

      {item(
        "index",
        "Today's Verse",
        <Ionicons name="sunny-outline" size={ICON} color={palette.gold} />,
      )}
      {item(
        "History",
        "History",
        <Octicons name="history" size={ICON} color={palette.gold} />,
      )}
      {item(
        "Settings",
        "Settings",
        <Ionicons name="settings-outline" size={ICON} color={palette.gold} />,
      )}

      <View style={styles.divider} />
      <Text style={styles.groupLabel}>About</Text>

      {item(
        "TOS",
        "Terms of Service",
        <Entypo name="text-document" size={ICON} color={palette.gold} />,
      )}
      {item(
        "PP",
        "Privacy Policy",
        <MaterialIcons name="security" size={ICON} color={palette.gold} />,
      )}
      {item(
        "Feedback",
        "Feedback & Support",
        <MaterialIcons name="feedback" size={ICON} color={palette.gold} />,
      )}

      <View style={styles.footer}>
        <Text style={styles.footerText}>Daily Gita · v1.0.0</Text>
      </View>
    </DrawerContentScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
  scroll: { backgroundColor: palette.bgDeep },
  scrollContent: { paddingTop: 0 },
  brand: { paddingHorizontal: 24, paddingTop: 56, paddingBottom: 20 },
  brandKicker: { color: palette.goldBright, fontSize: 16, marginBottom: 4 },
  brandTitle: {
    fontFamily: "Marcellus",
    color: palette.gold,
    fontSize: 32,
    letterSpacing: 0.5,
  },
  brandSub: {
    color: palette.inkFaint,
    fontSize: 12,
    letterSpacing: 3,
    textTransform: "uppercase",
    marginTop: 8,
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(183, 186, 0, 0.16)",
    marginHorizontal: 20,
    marginVertical: 12,
  },
  groupLabel: {
    color: palette.inkFaint,
    fontSize: 11,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    marginLeft: 24,
    marginTop: 4,
    marginBottom: 2,
  },
  item: { borderRadius: 12, marginHorizontal: 12, paddingHorizontal: 8 },
  itemActive: { backgroundColor: palette.goldSoft },
  itemLabel: { color: palette.inkDim, fontSize: 16, marginLeft: -8 },
  itemLabelActive: { color: palette.goldBright, fontWeight: "600" },
  footer: { marginTop: 28, marginLeft: 24, paddingBottom: 24 },
  footerText: { color: palette.inkFaint, fontSize: 12 },
});
