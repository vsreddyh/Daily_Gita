import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { Box } from "./gluestack/box";
import { HStack } from "./gluestack/hstack";
import { Text } from "./gluestack/text";
import { Pressable } from "./gluestack/pressable";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, palette } from "./theme";

export function Screen({ children }: { children: ReactNode }): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return (
    <Box
      className="flex-1"
      style={{ backgroundColor: palette.bg, paddingTop: insets.top }}
    >
      {children}
    </Box>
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
}): React.JSX.Element {
  return (
    <HStack className="items-center gap-2.5 px-4 pb-1.5 pt-2.5">
      <Pressable
        onPress={onMenu}
        hitSlop={12}
        accessibilityLabel="Open menu"
        className="h-11 w-11 items-center justify-center rounded-full"
        style={{
          backgroundColor: "rgba(183, 186, 0, 0.08)",
          borderWidth: 1,
          borderColor: "rgba(183, 186, 0, 0.25)",
        }}
      >
        <Ionicons name="menu" size={30} color={palette.gold} />
      </Pressable>
      <Text
        className="flex-1"
        numberOfLines={1}
        style={{
          fontFamily: fonts.display,
          fontSize: 21,
          lineHeight: 30,
          color: palette.gold,
          letterSpacing: 0.5,
        }}
      >
        {title}
      </Text>
      <Box className="w-11 items-end">{right}</Box>
    </HStack>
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
}): React.JSX.Element {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityLabel={label}
      className="h-11 w-11 items-center justify-center rounded-full"
    >
      <Ionicons name={name} size={26} color={palette.gold} />
    </Pressable>
  );
}

export function Ornament(): React.JSX.Element {
  return (
    <HStack className="my-[18px] items-center gap-3">
      <Box
        className="h-[1px] flex-1"
        style={{ backgroundColor: palette.line }}
      />
      <Text style={{ color: palette.gold, fontSize: 15 }}>❋</Text>
      <Box
        className="h-[1px] flex-1"
        style={{ backgroundColor: palette.line }}
      />
    </HStack>
  );
}

export function Eyebrow({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <Text
      style={{
        color: palette.gold,
        fontSize: 12,
        letterSpacing: 3,
        textTransform: "uppercase",
        textAlign: "center",
      }}
    >
      {children}
    </Text>
  );
}

export function ArticleScroll({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <ScrollView
      contentContainerStyle={articleStyles.content}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export const articleStyles = {
  content: { paddingHorizontal: 24, paddingBottom: 48 },
  updated: {
    color: palette.inkFaint,
    fontSize: 13,
    marginBottom: 18,
    textAlign: "center",
  },
  h2: {
    fontFamily: fonts.display,
    color: palette.goldBright,
    fontSize: 19,
    lineHeight: 28,
    marginTop: 20,
    marginBottom: 6,
  },
  p: { color: palette.ink, fontSize: 15.5, lineHeight: 25, marginBottom: 4 },
} as const;
