import type { ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { palette } from "./theme";

export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {children}
    </View>
  );
}

export function TopBar({
  title,
  onMenu,
  right,
}: {
  title: string;
  onMenu: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={styles.topbar}>
      <Pressable
        onPress={onMenu}
        hitSlop={12}
        style={styles.menuBtn}
        accessibilityLabel="Open menu"
      >
        <Ionicons name="menu" size={30} color={palette.gold} />
      </Pressable>
      <Text style={styles.topbarTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.topbarRight}>{right}</View>
    </View>
  );
}

export function IconButton({
  name,
  onPress,
  label,
}: {
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={styles.iconBtn}
      accessibilityLabel={label}
    >
      <Ionicons name={name} size={26} color={palette.gold} />
    </Pressable>
  );
}

export function Ornament() {
  return (
    <View style={styles.ornament}>
      <View style={styles.ornamentLine} />
      <Text style={styles.ornamentMark}>❋</Text>
      <View style={styles.ornamentLine} />
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.bg },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 10,
  },
  menuBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(183, 186, 0, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.25)",
  },
  topbarTitle: {
    flex: 1,
    fontFamily: "Marcellus",
    fontSize: 21,
    color: palette.gold,
    letterSpacing: 0.5,
  },
  topbarRight: { width: 44, alignItems: "flex-end" },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  ornament: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 18,
  },
  ornamentLine: { flex: 1, height: 1, backgroundColor: palette.line },
  ornamentMark: { color: palette.gold, fontSize: 15 },
  eyebrow: {
    color: palette.gold,
    fontSize: 12,
    letterSpacing: 3,
    textTransform: "uppercase",
    textAlign: "center",
  },
});

export function ArticleScroll({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      contentContainerStyle={articleStyles.content}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export const articleStyles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 48 },
  updated: {
    color: palette.inkFaint,
    fontSize: 13,
    marginBottom: 18,
    textAlign: "center",
  },
  h2: {
    fontFamily: "Marcellus",
    color: palette.goldBright,
    fontSize: 19,
    marginTop: 20,
    marginBottom: 6,
  },
  p: { color: palette.ink, fontSize: 15.5, lineHeight: 25, marginBottom: 4 },
});
