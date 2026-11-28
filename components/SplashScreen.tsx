import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { palette } from "./theme";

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
    <Pressable style={styles.root} onPress={() => finish(onDone)}>
      <Animated.Image
        source={require("../assets/images/BG.jpg") as ImageSourcePropType}
        resizeMode="cover"
        style={[styles.bg, { opacity: bgOpacity }]}
      />
      <View style={styles.scrim} />
      <Animated.View style={[styles.titleWrap, { opacity: titleOpacity }]}>
        <Text style={styles.kicker}>श्रीमद्</Text>
        <Text style={styles.title}>Bhagavad</Text>
        <Text style={styles.title}>Gita</Text>
        <View style={styles.rule}>
          <View style={styles.ruleLine} />
          <Text style={styles.ruleMark}>❋</Text>
          <View style={styles.ruleLine} />
        </View>
        <Text style={styles.sub}>A verse a day</Text>
      </Animated.View>
      <Animated.View style={[styles.veil, { opacity: veilOpacity }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bgDeep },
  bg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: undefined,
    height: undefined,
  },
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(4, 18, 36, 0.45)",
  },
  titleWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  kicker: { fontSize: height * 0.032, color: palette.goldBright, marginBottom: 10 },
  title: {
    fontFamily: "Marcellus",
    fontSize: height * 0.062,
    lineHeight: height * 0.07,
    color: palette.gold,
    letterSpacing: 2,
    textAlign: "center",
  },
  rule: { flexDirection: "row", alignItems: "center", marginTop: 22, gap: 12 },
  ruleLine: { height: 1, width: width * 0.18, backgroundColor: palette.line },
  ruleMark: { color: palette.gold, fontSize: 16 },
  sub: {
    marginTop: 14,
    fontSize: 15,
    letterSpacing: 4,
    textTransform: "uppercase",
    color: palette.inkDim,
  },
  veil: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: palette.bg,
  },
});
