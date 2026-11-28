import { StyleSheet, Text, View } from "react-native";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { NavigationProp } from "../types/customTypes";
import { Screen, TopBar } from "../components/ui";
import { palette } from "../components/theme";

export default function Feedback(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();

  return (
    <Screen>
      <TopBar
        title="Feedback & Support"
        onMenu={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
      <View style={styles.body}>
        <View style={styles.badge}>
          <Ionicons name="chatbubble-ellipses-outline" size={40} color={palette.gold} />
        </View>
        <Text style={styles.title}>We’d love to hear from you</Text>
        <Text style={styles.text}>
          Found a mistake in a verse, have an idea for the app, or just want to
          say hello? In-app support is on its way.
        </Text>
        <Text style={styles.text}>
          Until then, you can reach us through the store listing for this app.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: 36 },
  badge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: palette.goldSoft,
    borderWidth: 1,
    borderColor: "rgba(183, 186, 0, 0.4)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  title: {
    fontFamily: "Marcellus",
    color: palette.ink,
    fontSize: 26,
    textAlign: "center",
    marginBottom: 12,
  },
  text: {
    color: palette.inkDim,
    fontSize: 15.5,
    lineHeight: 24,
    textAlign: "center",
    marginBottom: 10,
  },
});
