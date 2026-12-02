import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { palette } from "../../components/theme";

function TabIcon({ name, color, size }: { name: keyof typeof Ionicons.glyphMap; color: unknown; size: unknown }): React.JSX.Element {
  return (
    <Ionicons
      name={name}
      size={typeof size === "number" ? size : 24}
      color={typeof color === "string" ? color : palette.gold}
    />
  );
}

export default function TabsLayout(): React.JSX.Element {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: palette.bgDeep,
          borderTopColor: "rgba(185, 196, 214, 0.12)",
          paddingBottom: 26,
          height: 84,
        },
        tabBarActiveTintColor: palette.gold,
        tabBarInactiveTintColor: palette.inkFaint,
        tabBarLabelStyle: { fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
            <TabIcon name="sunny-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: "Search",
          tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
            <TabIcon name="search-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Saved"
        options={{
          title: "Saved",
          tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
            <TabIcon name="bookmark-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="History"
        options={{
          title: "History",
          tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
            <TabIcon name="time-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size }: { color: unknown; size: unknown }) => (
            <TabIcon name="settings-outline" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
