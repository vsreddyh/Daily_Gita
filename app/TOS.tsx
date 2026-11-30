import { Box } from "../components/gluestack/box";
import { Text } from "../components/gluestack/text";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { NavigationProp } from "../types/customTypes";
import { ArticleScroll, articleStyles, Screen, TopBar } from "../components/ui";

const UPDATED = "Last updated: August 24, 2025";

const SECTIONS: { h: string; p: string }[] = [
  {
    h: "1. Acceptance of Terms",
    p: "By using the Gita App (“the App”), you agree to be bound by these Terms of Service. If you do not agree to these terms, do not use the App.",
  },
  {
    h: "2. App Overview",
    p: "The Gita App is designed exclusively for offline use. It provides Bhagavad Gita verses and allows users to receive notifications based on their preferences. The App does not require internet access and stores your reading history only on your device.",
  },
  {
    h: "3. Notifications",
    p: "The App sends notifications as per the schedule and preferences set by you on your device. Notifications are generated locally and no external servers are contacted.",
  },
  {
    h: "4. Data Storage and Privacy",
    p: "All app data, including your verse reading history, notification settings, and preferences, are stored locally on your device. No data is shared, collected, or transmitted to any external servers or third parties.",
  },
  {
    h: "5. Permissions",
    p: "The App may request system permissions necessary for offline functionality, such as scheduling local notifications and storing data on the device. Denying these permissions may limit certain features.",
  },
  {
    h: "6. User Responsibilities",
    p: "You are responsible for maintaining your device security and managing your app data. Because data is stored only on your device, uninstalling the App will permanently delete all stored data.",
  },
  {
    h: "7. Content and Educational Use",
    p: "The App provides scriptural content for personal, educational, and devotional use. It is not a substitute for professional, legal, medical, or mental-health advice.",
  },
  {
    h: "8. Intellectual Property",
    p: "The App’s code, design, and compiled assets are the property of the developers or their licensors. Scriptural text may be used under applicable licenses or public domain status where relevant. Users may not copy, modify, distribute, or reverse-engineer the App except as permitted by law.",
  },
  {
    h: "9. Modifications to the App",
    p: "The App may be updated from time to time to enhance functionality or fix bugs. Updates will not change the offline nature of the App; your data remains on your device.",
  },
  {
    h: "10. Termination",
    p: "Your right to use the App may terminate if you violate these Terms. You may stop using and uninstall the App at any time; uninstalling will remove all locally stored data.",
  },
  {
    h: "11. Disclaimers",
    p: "The App is provided “as is” and “as available” without warranties of any kind, express or implied, including but not limited to merchantability, fitness for a particular purpose, and non-infringement. Use of the App is at your sole risk.",
  },
  {
    h: "12. Limitation of Liability",
    p: "To the maximum extent permitted by law, the developers shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of data, arising from or related to your use of or inability to use the App.",
  },
  {
    h: "13. Indemnification",
    p: "You agree to indemnify and hold harmless the developers from any claims, damages, liabilities, and expenses arising from your misuse of the App or violation of these Terms.",
  },
  {
    h: "14. Children’s Use",
    p: "If the App is used by minors, it should be under the supervision of a parent or legal guardian. The App does not collect personal data and operates entirely offline.",
  },
  {
    h: "15. Governing Law",
    p: "These Terms are governed by the laws applicable in your jurisdiction unless otherwise required by mandatory local law. Any disputes shall be resolved in the courts having jurisdiction in your place of residence where permitted.",
  },
  {
    h: "16. Changes to Terms",
    p: "We may revise these Terms from time to time. Material changes will be communicated within the App. Continued use after changes take effect constitutes acceptance of the revised Terms.",
  },
  {
    h: "17. Contact",
    p: "For questions about these Terms, please use the support section within the App.",
  },
];

export default function TOS(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();

  return (
    <Screen>
      <TopBar
        title="Terms of Service"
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

