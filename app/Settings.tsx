import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import { useLanguage } from "../components/LanguageContext";
import type { Language } from "../components/SQLite";
import { Screen, TopBar } from "../components/ui";
import { palette } from "../components/theme";

const OPTIONS: { value: Language; label: string; native: string }[] = [
  { value: "en", label: "English", native: "Bhagavad Gita" },
  { value: "hi", label: "Hindi", native: "भागवद् गीता" },
  { value: "te", label: "Telugu", native: "భగవద్గీత" },
];

export default function Settings(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();
  const { language, setLanguage } = useLanguage();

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
});
