import { useRouter } from "expo-router";
import SplashScreen from "../components/SplashScreen";

export default function SplashRoute(): React.JSX.Element {
  const router = useRouter();
  return <SplashScreen onDone={() => router.replace("/")} />;
}
