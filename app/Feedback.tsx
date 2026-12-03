import { useState } from "react";
import { Alert } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { Box } from "../components/gluestack/box";
import { VStack } from "../components/gluestack/vstack";
import { Text } from "../components/gluestack/text";
import { Pressable } from "../components/gluestack/pressable";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { IconButton, Screen, TopBar } from "../components/ui";
import { fonts, palette } from "../components/theme";

const SUPPORT_EMAIL = "shouryanreddyh@gmail.com";
const SUPPORT_SUBJECT = "Daily Gita feedback";

export default function Feedback(): React.JSX.Element {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  const copyEmail = async (): Promise<void> => {
    await Clipboard.setStringAsync(SUPPORT_EMAIL);
    setCopied(true);
  };

  /** Open the mail app with address + subject prefilled. Offline-safe:
   * if no mail app can handle it, copy the address instead so the user
   * still leaves with something usable. */
  const contactByEmail = async (): Promise<void> => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`;
    try {
      if (await Linking.canOpenURL(url)) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // Fall through to the clipboard fallback below.
    }
    await copyEmail();
    Alert.alert(
      "No mail app found",
      "The support email address was copied — paste it into any mail app.",
    );
  };

  return (
    <Screen>
      <TopBar
        title="Feedback & Support"
        left={
          <IconButton
            name="arrow-back"
            label="Go back"
            onPress={(): void => router.back()}
          />
        }
      />
      <VStack className="flex-1 items-center justify-center p-9">
        <Box
          className="mb-5 h-[88px] w-[88px] items-center justify-center rounded-full border"
          style={{
            backgroundColor: palette.goldSoft,
            borderColor: "rgba(183, 186, 0, 0.4)",
          }}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={40} color={palette.gold} />
        </Box>
        <Text
          className="mb-3 text-center"
          style={{
            fontFamily: fonts.display,
            color: palette.ink,
            fontSize: 26,
            lineHeight: 36,
          }}
        >
          We’d love to hear from you
        </Text>
        <Text
          className="mb-2.5 text-center"
          style={{ color: palette.inkDim, fontSize: 15.5, lineHeight: 24 }}
        >
          Found a mistake in a verse, have an idea for the app, or just want to
          say hello? Send us an email — we read everything.
        </Text>
        <Pressable
          onPress={(): void => {
            void contactByEmail();
          }}
          onLongPress={(): void => {
            void copyEmail();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Email us at ${SUPPORT_EMAIL}`}
          accessibilityHint="Opens your mail app. Long-press copies the address."
          className="mt-4 w-full flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px]"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.4)",
          }}
        >
          <Ionicons name="mail-outline" size={22} color={palette.gold} />
          <VStack className="flex-1">
            <Text
              style={{ color: palette.ink, fontSize: 15.5, fontWeight: "600" }}
            >
              {SUPPORT_EMAIL}
            </Text>
            <Text style={{ color: palette.inkFaint, fontSize: 13 }}>
              Tap to write · long-press to copy
            </Text>
          </VStack>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={palette.inkFaint}
          />
        </Pressable>
        <Pressable
          onPress={(): void => {
            void copyEmail();
          }}
          accessibilityRole="button"
          accessibilityLabel={
            copied ? "Email address copied" : "Copy email address"
          }
          hitSlop={10}
          className="mt-3 flex-row items-center gap-1.5 rounded-full border px-4 py-2"
          style={{ borderColor: "rgba(183, 186, 0, 0.4)" }}
        >
          <Ionicons
            name={copied ? "checkmark" : "copy-outline"}
            size={15}
            color={palette.gold}
          />
          <Text style={{ color: palette.gold, fontSize: 14, fontWeight: "600" }}>
            {copied ? "Copied" : "Copy email"}
          </Text>
        </Pressable>
      </VStack>
    </Screen>
  );
}
