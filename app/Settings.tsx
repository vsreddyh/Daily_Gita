import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { NavigationProp } from "../types/customTypes";
import { useLanguage } from "../components/LanguageContext";
import { useDB, type Language } from "../components/SQLite";
import {
  resyncNotifications,
  scheduleTestNotification,
} from "../components/notifications";
import { isWidgetAvailable, requestWidgetPin } from "../components/widget";
import { Screen, TopBar } from "../components/ui";
import { palette } from "../components/theme";

const OPTIONS: { value: Language; label: string; native: string }[] = [
  { value: "en", label: "English", native: "Bhagavad Gita" },
  { value: "hi", label: "Hindi", native: "भागवद् गीता" },
  { value: "te", label: "Telugu", native: "భగవద్గీత" },
];

const TIMES = [6, 7, 8, 12, 18, 21];

export default function Settings(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const { language, setLanguage } = useLanguage();
  const { getSetting, setSetting, getVerseForDate } = useDB();

  const [notifOn, setNotifOn] = useState(false);
  const [freq, setFreq] = useState("daily");
  const [hour, setHour] = useState(7);

  // One-shot load of persisted toggles on mount; guarded so a slow read
  // can't overwrite state after unmount.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [e, f, h] = await Promise.all([
        getSetting("notif_enabled"),
        getSetting("notif_freq"),
        getSetting("notif_hour"),
      ]);
      if (cancelled) return;
      setNotifOn(e === "1");
      if (f === "daily" || f === "hourly") setFreq(f);
      const hn = Number(h);
      if (Number.isInteger(hn) && hn >= 0 && hn < 24) setHour(hn);
    })();
    return () => {
      cancelled = true;
    };
  }, [getSetting]);

  const resync = useCallback(async () => {
    await resyncNotifications({ getSetting, setSetting, getVerseForDate });
  }, [getSetting, setSetting, getVerseForDate]);

  const toggleNotif = async (value: boolean) => {
    if (value) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== Notifications.PermissionStatus.GRANTED) {
        Alert.alert(
          "Permission needed",
          "Allow notifications in system settings to receive the daily verse.",
        );
        return;
      }
    }
    setNotifOn(value);
    await setSetting("notif_enabled", value ? "1" : "0");
    await resync();
  };

  const changeFreq = async (f: string) => {
    setFreq(f);
    await setSetting("notif_freq", f);
    await resync();
  };

  const changeHour = async (h: number) => {
    setHour(h);
    await setSetting("notif_hour", String(h));
    await setSetting("notif_minute", "0");
    await resync();
  };

  const sendTest = async () => {
    const ok = await scheduleTestNotification({
      getSetting,
      setSetting,
      getVerseForDate,
    });
    Alert.alert(
      ok ? "Test scheduled" : "Couldn't schedule",
      ok
        ? "A test verse notification will arrive in about 15 seconds."
        : "Please try again in a moment.",
    );
  };

  const pinWidget = async () => {
    try {
      if (!isWidgetAvailable()) {
        Alert.alert(
          "Widget",
          "Long-press the home screen → Widgets → Daily Gita to add it manually.",
        );
        return;
      }
      const pinned = await requestWidgetPin();
      if (!pinned) {
        Alert.alert(
          "Widget",
          "Long-press the home screen → Widgets → Daily Gita to add it manually.",
        );
      }
    } catch {
      Alert.alert(
        "Widget",
        "Long-press the home screen → Widgets → Daily Gita to add it manually.",
      );
    }
  };

  return (
    <Screen>
      <TopBar
        title="Settings"
        onMenu={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.section}>Language</Text>
        <Text style={styles.sectionHint}>
          Shloka and translation follow this choice.
        </Text>
        {OPTIONS.map((opt) => {
          const selected = language === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => setLanguage(opt.value)}
              style={[styles.card, selected && styles.cardSelected]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <View style={styles.cardText}>
                <Text style={styles.native}>{opt.native}</Text>
                <Text style={styles.label}>{opt.label}</Text>
              </View>
              <View
                style={[styles.radio, selected && styles.radioSelected]}
              >
                {selected ? (
                  <Ionicons name="checkmark" size={16} color={palette.bgDeep} />
                ) : null}
              </View>
            </Pressable>
          );
        })}

        <Text style={[styles.section, styles.aboutTitle]}>Notifications</Text>
        <Text style={styles.sectionHint}>
          A verse delivered to you — daily or every hour.
        </Text>
        <View style={styles.card}>
          <View style={styles.cardText}>
            <Text style={styles.native}>Verse reminders</Text>
            <Text style={styles.label}>
              {notifOn ? "On" : "Off"}
            </Text>
          </View>
          <Switch
            value={notifOn}
            onValueChange={toggleNotif}
            trackColor={{ false: "#3A4A63", true: palette.gold }}
            thumbColor={palette.white}
          />
        </View>

        {notifOn ? (
          <>
            <View style={styles.chipRow}>
              {[
                { value: "daily", label: "Daily" },
                { value: "hourly", label: "Hourly" },
              ].map((o) => (
                <Pressable
                  key={o.value}
                  onPress={() => changeFreq(o.value)}
                  style={[styles.chip, freq === o.value && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      freq === o.value && styles.chipTextActive,
                    ]}
                  >
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {freq === "daily" ? (
              <>
                <Text style={styles.sectionHint}>Time of day</Text>
                <View style={styles.chipRow}>
                  {TIMES.map((h) => (
                    <Pressable
                      key={h}
                      onPress={() => changeHour(h)}
                      style={[
                        styles.chip,
                        styles.timeChip,
                        hour === h && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          hour === h && styles.chipTextActive,
                        ]}
                      >
                        {h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <Text style={styles.sectionHint}>
                A verse every hour, rotating each day.
              </Text>
            )}

            <Pressable style={styles.testBtn} onPress={sendTest}>
              <Ionicons name="notifications-outline" size={18} color={palette.bgDeep} />
              <Text style={styles.testText}>Send a test notification</Text>
            </Pressable>
          </>
        ) : null}

        <Text style={[styles.section, styles.aboutTitle]}>Widget</Text>
        <Text style={styles.sectionHint}>
          A verse on your home screen — tap refresh on the widget for a new
          random one.
        </Text>
        <Pressable style={styles.testBtn} onPress={pinWidget}>
          <Ionicons name="add-circle-outline" size={18} color={palette.bgDeep} />
          <Text style={styles.testText}>Add widget to home screen</Text>
        </Pressable>

        <Text style={[styles.section, styles.aboutTitle]}>About</Text>
        <View style={styles.card}>
          <View style={styles.cardText}>
            <Text style={styles.native}>Daily Gita</Text>
            <Text style={styles.label}>Version 1.0.0 · offline first</Text>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  section: {
    fontFamily: "Marcellus",
    color: palette.gold,
    fontSize: 19,
    marginBottom: 4,
    marginLeft: 4,
  },
  aboutTitle: { marginTop: 26 },
  sectionHint: { color: palette.inkFaint, fontSize: 13.5, marginBottom: 14, marginLeft: 4 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: palette.card,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(183, 186, 0, 0.18)",
    padding: 18,
    marginBottom: 12,
    gap: 12,
  },
  cardSelected: {
    borderColor: palette.gold,
    backgroundColor: palette.cardSoft,
  },
  cardText: { flex: 1 },
  native: {
    fontFamily: "TiroDevanagariSanskrit",
    color: palette.ink,
    fontSize: 20,
  },
  label: { color: palette.inkDim, fontSize: 14, marginTop: 2 },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: palette.inkFaint,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: { backgroundColor: palette.gold, borderColor: palette.gold },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  chip: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(183, 186, 0, 0.35)",
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  timeChip: { paddingHorizontal: 14 },
  chipActive: { backgroundColor: palette.gold, borderColor: palette.gold },
  chipText: { color: palette.inkDim, fontSize: 14.5, fontWeight: "600" },
  chipTextActive: { color: palette.bgDeep },
  testBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: palette.gold,
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 2,
  },
  testText: { color: palette.bgDeep, fontSize: 16, fontWeight: "700" },
});
