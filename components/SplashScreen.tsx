import { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, ImageSourcePropType } from "react-native";
import { Box } from "./gluestack/box";
import { HStack } from "./gluestack/hstack";
import { Text } from "./gluestack/text";
import { Pressable } from "./gluestack/pressable";
import { palette, fonts } from "./theme";

const { width, height } = Dimensions.get("window");

// Quad-out curve, written out so no method reference is passed unbound.
const bgEasing = (t: number): number => 1 - (1 - t) * (1 - t);

interface Props {
  onDone: () => void;
}

/**
 * Launch splash kept from the original design language: the Krishna backdrop
 * fades in, the title rises into place, holds, then everything lifts away to
 * reveal the app. Tapping skips.
 */
export default function SplashScreen({ onDone }: Props) {
  const mountedAt = useRef(0);
  // Stable animated values without touching refs during render.
  const [bgOpacity] = useState(() => new Animated.Value(0));
  const [titleOpacity] = useState(() => new Animated.Value(0));
  const [veilOpacity] = useState(() => new Animated.Value(0));
  const [animDone, setAnimDone] = useState(false);
  const doneRef = useRef(false);
  const finish = (cb: () => void) => {
    if (!doneRef.current) {
      doneRef.current = true;
      cb();
    }
  };

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(bgOpacity, {
          toValue: 1,
          duration: 2000,
          easing: bgEasing,
          useNativeDriver: true,
        }),
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: 1600,
          delay: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(1500),
      Animated.timing(veilOpacity, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
    ]);
    anim.start(({ finished }) => {
      if (finished) setAnimDone(true);
    });
    return () => anim.stop();
  }, [bgOpacity, titleOpacity, veilOpacity]);

  useEffect(() => {
    if (animDone) finish(onDone);
  }, [animDone, onDone]);

  useEffect(() => {
    mountedAt.current = Date.now();
    console.log("[splash] mounted");
    return () => console.log("[splash] unmounted after", Date.now() - mountedAt.current, "ms");
  }, []);

  useEffect(() => {
    const t = setTimeout(() => finish(onDone), 9000);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <Pressable
      className="flex-1"
      style={{ backgroundColor: palette.bgDeep }}
      onPress={() => finish(onDone)}
    >
      <Animated.Image
        source={require("../assets/images/BG.jpg") as ImageSourcePropType}
        resizeMode="cover"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: undefined,
          height: undefined,
          opacity: bgOpacity,
        }}
      />
      <Box
        className="absolute bottom-0 left-0 right-0 top-0"
        style={{ backgroundColor: "rgba(4, 18, 36, 0.45)" }}
      />
      <Animated.View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 32,
          opacity: titleOpacity,
        }}
      >
        <Text
          style={{
            fontSize: height * 0.032,
            color: palette.goldBright,
            marginBottom: 10,
          }}
        >
          श्रीमद्
        </Text>
        <Text
          className="text-center"
          style={{
            fontFamily: fonts.display,
            fontSize: height * 0.062,
            lineHeight: height * 0.07,
            color: palette.gold,
            letterSpacing: 2,
          }}
        >
          Bhagavad
        </Text>
        <Text
          className="text-center"
          style={{
            fontFamily: fonts.display,
            fontSize: height * 0.062,
            lineHeight: height * 0.07,
            color: palette.gold,
            letterSpacing: 2,
          }}
        >
          Gita
        </Text>
        <HStack className="mt-[22px] items-center gap-3">
          <Box
            className="h-[1px]"
            style={{ width: width * 0.18, backgroundColor: palette.line }}
          />
          <Text style={{ color: palette.gold, fontSize: 16 }}>❋</Text>
          <Box
            className="h-[1px]"
            style={{ width: width * 0.18, backgroundColor: palette.line }}
          />
        </HStack>
        <Text
          className="mt-3.5 uppercase"
          style={{ fontSize: 15, letterSpacing: 4, color: palette.inkDim }}
        >
          A verse a day
        </Text>
      </Animated.View>
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: palette.bg,
          opacity: veilOpacity,
        }}
      />
    </Pressable>
  );
}
