import { Box } from "../components/gluestack/box";
import { VStack } from "../components/gluestack/vstack";
import { Text } from "../components/gluestack/text";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { IconButton, Screen, TopBar } from "../components/ui";
import { fonts, palette } from "../components/theme";

export default function Feedback(): React.JSX.Element {
  const router = useRouter();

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
          say hello? In-app support is on its way.
        </Text>
        <Text
          className="mb-2.5 text-center"
          style={{ color: palette.inkDim, fontSize: 15.5, lineHeight: 24 }}
        >
          Until then, you can reach us through the store listing for this app.
        </Text>
      </VStack>
    </Screen>
  );
}
