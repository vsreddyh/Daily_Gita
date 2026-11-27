import { ScrollView, Pressable, Image, ImageSourcePropType, View, Text, Dimensions } from "react-native";
import { useNavigation } from "expo-router";
import { DrawerActions } from "@react-navigation/native";
import { NavigationProp } from "../types/customTypes";

const { height } = Dimensions.get("window");

export default function Feedback(): React.JSX.Element {
  const navigation = useNavigation<NavigationProp>();

  const openDrawer = () => {
    navigation.dispatch(DrawerActions.openDrawer());
  };

  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
      <View className="w-full items-center h-full bg-[#001F3F] pt-14">
        <View className="w-[90%] h-[5%] flex-row justify-between items-center mb-8">
          <Pressable className="w-fit h-full flex justify-center items-center" onPress={openDrawer}>
            <Image
              style={{ width: height * 0.05, height: height * 0.05 }}
              source={require("./../assets/images/menu.png") as ImageSourcePropType}
            />
          </Pressable>
          <Text className="color-[#B7BA00] h-fit" style={{ fontSize: height * 0.04 }}>
            Feedback
          </Text>
          <View style={{ width: height * 0.05, height: height * 0.05 }} />
        </View>
        <Text className="color-[#B7BA00]" style={{ fontSize: height * 0.02 }}>
          Support & feedback coming soon.
        </Text>
      </View>
    </ScrollView>
  );
}
