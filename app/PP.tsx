import { Box } from "../components/gluestack/box";
import { Text } from "../components/gluestack/text";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { NavigationProp } from "../types/customTypes";
import { ArticleScroll, articleStyles, Screen, TopBar } from "../components/ui";

const UPDATED = "Last updated: September 03, 2025";

const SECTIONS: { h: string; p: string }[] = [
  {
    h: "1. Introduction",
    p: "This Privacy Policy explains how the Gita App (“the App”) handles information. The App is designed for offline use and aims to minimize data collection.",
  },
  {
    h: "2. Data We Collect",
    p: "The App does not collect personal information such as names, email addresses, or identifiers. Limited app data (e.g., preferred language, reading progress, notification schedule) may be stored locally on the device to provide core functionality.",
  },
  {
    h: "3. How We Use Data",
    p: "Locally stored data is used only to personalize the experience, remember settings, and schedule notifications. No data is used for advertising or analytics.",
  },
  {
    h: "4. Local Storage Only",
    p: "The App operates offline. Information remains on the device and is not transmitted to external servers or shared with third parties.",
  },
  {
    h: "5. Notifications",
    p: "Notifications are generated locally according to the schedule and preferences set on the device. The App does not contact external services to send notifications.",
  },
  {
    h: "6. Permissions",
    p: "The App may request permissions necessary for offline functionality, such as scheduling local notifications and storing data. Declining permissions may limit certain features.",
  },
  {
    h: "7. Children’s Privacy",
    p: "The App does not collect personal data from children. If used by minors, it should be under the supervision of a parent or legal guardian.",
  },
  {
    h: "8. Data Security",
    p: "The App relies on the device’s security features to protect locally stored data. Users should maintain device security (e.g., screen lock, OS updates).",
  },
  {
    h: "9. Data Retention and Deletion",
    p: "Data is retained on the device for as long as the App is installed. Uninstalling the App removes all locally stored data.",
  },
  {
    h: "10. Changes to This Policy",
    p: "This Privacy Policy may be updated periodically. Material changes will be communicated within the App.",
  },
  {
    h: "11. Contact",
    p: "For privacy questions or requests, please use the support section within the App.",
  },
];

export default function PP(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();

  return (
    <Screen>
      <TopBar
        title="Privacy Policy"
        onMenu={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
      <ArticleScroll>
        <Text style={articleStyles.updated}>{UPDATED}</Text>
        {SECTIONS.map((s: { h: string; p: string }) => (
          <Box key={s.h}>
            <Text style={articleStyles.h2}>{s.h}</Text>
            <Text style={articleStyles.p}>{s.p}</Text>
          </Box>
        ))}
        <Box className="h-3" />
      </ArticleScroll>
    </Screen>
  );
}

