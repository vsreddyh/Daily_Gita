import { useEffect, useRef, useState } from "react";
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
/** How long the Copy pill shows its confirmation before reverting. */
const COPY_RESET_MS = 2500;

export default function Feedback(): React.JSX.Element {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect((): (() => void) => {
    return (): void => {
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
      }
    };
  }, []);

  const flagCopied = (): void => {
    setCopied(true);
    if (copyTimer.current !== null) {
      clearTimeout(copyTimer.current);
    }
    copyTimer.current = setTimeout((): void => {
      setCopied(false);
    }, COPY_RESET_MS);
  };

  /** Copies the address and reports success. Never throws: a clipboard
   * failure surfaces an alert with the address in plain text instead, so
   * the copy path always gives the user something usable. */
  const copyEmail = async (): Promise<boolean> => {
    try {
      await Clipboard.setStringAsync(SUPPORT_EMAIL);
      flagCopied();
      return true;
    } catch {
      Alert.alert(
        "Couldn't copy the address",
        `Please write to us at ${SUPPORT_EMAIL}.`,
      );
      return false;
    }
  };

  /** Open the mail app with address + subject prefilled. No canOpenURL
   * gate: on Android 11+ it needs a manifest queries entry (and on iOS an
   * LSApplicationQueriesSchemes entry) to answer truthfully, so it can
   * report false when a mail app is installed. A rejection naming a
   * cancel is the user backing out of the chooser — not a missing mail
   * app — so it stays silent with no copy. Any other failure falls back
   * to copying the address (mailto compose itself needs no network; the
   * fallback covers a missing mail app, not offline use). */
  const contactByEmail = async (): Promise<void> => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`;
    try {
      await Linking.openURL(url);
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/cancel/i.test(message)) {
        return;
      }
    }
    const ok = await copyEmail();
    if (ok) {
      Alert.alert(
        "Couldn't open your mail app",
        "The support email address was copied — paste it into any mail app.",
      );
    }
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
