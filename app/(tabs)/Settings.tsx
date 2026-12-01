import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform, ScrollView } from "react-native";
import Constants, { AppOwnership } from "expo-constants";
import { VStack } from "../../components/gluestack/vstack";
import { HStack } from "../../components/gluestack/hstack";
import { Text } from "../../components/gluestack/text";
import { Pressable } from "../../components/gluestack/pressable";
import { Card } from "../../components/gluestack/card";
import { Button, ButtonText } from "../../components/gluestack/button";
import { Switch } from "../../components/gluestack/switch";
import {
  Radio,
  RadioGroup,
  RadioIndicator,
} from "../../components/gluestack/radio";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import * as Speech from "expo-speech";
import { useLanguage } from "../../components/LanguageContext";
import { useDB, type Language } from "../../components/SQLite";
import {
  resyncNotifications,
  scheduleTestNotification,
} from "../../components/notifications";
import { isVoiceGone } from "../../components/tts";
import {
  beginDownload,
  checkForUpdate,
  clearCachedApk,
  currentVersion,
  installApk,
  type UpdateInfo,
} from "../../components/appUpdate";
import {
  getInstallerPackage,
  getPrimaryAbi,
  isWidgetAvailable,
  requestWidgetPin,
} from "../../components/widget";
import { APP_VERSION } from "../../components/version";
import { Screen, TopBar } from "../../components/ui";
import { fonts, palette } from "../../components/theme";

const OPTIONS: { value: Language; label: string; native: string }[] = [
  { value: "en", label: "English", native: "Bhagavad Gita" },
  { value: "hi", label: "Hindi", native: "भागवद् गीता" },
  { value: "te", label: "Telugu", native: "భగవద్గీత" },
];

const TIMES = [6, 7, 8, 12, 18, 21];

export default function Settings(): React.JSX.Element {
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const { getSetting, setSetting, getVerseForDate } = useDB();

  const [notifOn, setNotifOn] = useState(false);
  const [freq, setFreq] = useState("daily");
  const [hour, setHour] = useState(7);

  const [updatePhase, setUpdatePhase] = useState<
    "idle" | "checking" | "latest" | "available" | "downloading" | "ready" | "error"
  >("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateApkUri, setUpdateApkUri] = useState<string | null>(null);
  const [updateApkVersion, setUpdateApkVersion] = useState<string | null>(null);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [installerSource, setInstallerSource] = useState<string | null | undefined>(
    undefined,
  );
  const updateBusy = useRef(false);
  const [updateBusyUi, setUpdateBusyUi] = useState(false);
  // Generation counter: every new operation bumps it; stale async
  // continuations (cancelled checks/downloads) must ignore their results.
  const opRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const dlRef = useRef<{ cancel: () => Promise<void> } | null>(null);
  // Phase + error to restore if the user cancels a re-check.
  const phaseBeforeCheck = useRef<"idle" | "latest" | "available" | "ready" | "error">("idle");
  const errorBeforeCheck = useRef<string | null>(null);
  const beginOp = (): number | null => {
    if (updateBusy.current) return null;
    updateBusy.current = true;
    setUpdateBusyUi(true);
    opRef.current += 1;
    return opRef.current;
  };
  const endOp = (op: number): void => {
    if (opRef.current === op) {
      updateBusy.current = false;
      setUpdateBusyUi(false);
    }
  };
  const isCurrentOp = (op: number): boolean => opRef.current === op;
  // In-app updates only work in Android native builds (GitHub APK +
  // system installer). Hidden in Expo Go and on iOS.
  const showUpdater =
    Platform.OS === "android" && Constants.appOwnership !== AppOwnership.Expo;

  const [installerTried, setInstallerTried] = useState(false);
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const [voiceId, setVoiceId] = useState<string | null>(null);

  const loadVoices = useCallback(async (): Promise<void> => {
    try {
      const all = await Speech.getAvailableVoicesAsync();
      // Language may still be the "en" default while the persisted
      // language loads: only persist a fallback when the stored id is
      // absent from a complete engine list, never on an empty one.
      const saved = await getSetting("tts_voice");
      if (isVoiceGone(all, saved)) {
        await setSetting("tts_voice", "");
      }
      const code = language === "hi" ? "hi" : language === "te" ? "te" : "en";
      // "-language" entries are language packs, not voices. On-device
      // ("-local") voices sort first since the app is offline-first, but
      // network voices stay selectable as a fallback (labelled so).
      const matching = all
        .filter(
          (v: Speech.Voice): boolean =>
            v.language.toLowerCase().startsWith(code) &&
            !/-language$/i.test(v.identifier),
        )
        .sort((a: Speech.Voice, b: Speech.Voice): number => {
          const place = (v: Speech.Voice): number =>
            /-local$/i.test(v.identifier) ? 0 : /-network$/i.test(v.identifier) ? 2 : 1;
          return place(a) - place(b) || a.name.localeCompare(b.name);
        });
      setVoices(matching);
      setVoiceId(
        saved !== null && matching.some((v: Speech.Voice): boolean => v.identifier === saved)
          ? saved
          : null,
      );
    } catch (e) {
      console.log("[settings] voices unavailable", e);
      setVoices([]);
      setVoiceId(null);
    }
  }, [getSetting, language, setSetting]);

  useEffect((): void => {
    void (async (): Promise<void> => {
      await loadVoices();
    })();
  }, [loadVoices]);

  const chooseVoice = useCallback(
    async (id: string | null): Promise<void> => {
      setVoiceId(id);
      if (id === null) {
        await setSetting("tts_voice", "");
      } else {
        await setSetting("tts_voice", id);
      }
    },
    [setSetting],
  );

  const lookupInstaller = useCallback(async (): Promise<void> => {
    try {
      setInstallerSource(await getInstallerPackage());
    } catch {
      setInstallerSource(undefined);
    } finally {
      setInstallerTried(true);
    }
  }, []);

  useEffect(() => {
    if (!showUpdater) return;
    let cancelled = false;
    void (async (): Promise<void> => {
      try {
        const src = await getInstallerPackage();
        if (!cancelled) setInstallerSource(src);
      } catch {
        if (!cancelled) setInstallerSource(undefined);
      } finally {
        if (!cancelled) setInstallerTried(true);
      }
    })();
    return (): void => {
      cancelled = true;
    };
  }, [showUpdater]);
  const installerKnown = installerSource !== undefined;
  // Only known app stores get the store message — everything else
  // (adb, browser / file-manager sideloads, unknown installers) keeps
  // the GitHub path, since a same-signature sideloaded update installs
  // fine subject to the usual unknown-source consent.
  const KNOWN_STORES: readonly string[] = [
    "com.android.vending",
    "com.sec.android.app.samsungapps",
    "com.amazon.venezia",
    "com.huawei.appmarket",
    "com.xiaomi.mipicks",
    "com.oppo.market",
    "com.vivo.appstore",
  ];
  const isStoreInstall =
    installerKnown &&
    typeof installerSource === "string" &&
    KNOWN_STORES.includes(installerSource);

  // One-shot load of persisted toggles on mount; guarded so a slow read
  // can't overwrite state after unmount.
  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      const [e, f, h] = await Promise.all([
        getSetting("notif_enabled"),
        getSetting("notif_freq"),
        getSetting("notif_hour"),
      ]);
      if (cancelled) return;
      setNotifOn(e === "1");
      if (f === "daily" || f === "hourly") setFreq(f);
      const hn = Number(h);
      if (Number.isInteger(hn) && hn >= 0 && hn < 24) setHour(hn);
    })();
    return (): void => {
      cancelled = true;
    };
  }, [getSetting]);

  const resync = useCallback(async () => {
    await resyncNotifications({ getSetting, setSetting, getVerseForDate });
  }, [getSetting, setSetting, getVerseForDate]);

  const toggleNotif = async (value: boolean): Promise<void> => {
    if (value) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== Notifications.PermissionStatus.GRANTED) {
        Alert.alert(
          "Permission needed",
          "Allow notifications in system settings to receive the daily verse.",
        );
        return;
      }
    }
    setNotifOn(value);
    await setSetting("notif_enabled", value ? "1" : "0");
    await resync();
  };

  const changeFreq = async (f: string): Promise<void> => {
    setFreq(f);
    await setSetting("notif_freq", f);
    await resync();
  };

  const changeHour = async (h: number): Promise<void> => {
    setHour(h);
    await setSetting("notif_hour", String(h));
    await setSetting("notif_minute", "0");
    await resync();
  };

  const checkUpdates = async (): Promise<void> => {
    const op = beginOp();
    if (op === null) return;
    // Remember where to return if the user cancels this check.
    phaseBeforeCheck.current =
      updatePhase === "checking" || updatePhase === "downloading"
        ? "idle"
        : updatePhase;
    errorBeforeCheck.current = updateError;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setUpdatePhase("checking");
    setUpdateError(null);
    // NOTE: a previously downloaded APK is kept until the re-check
    // resolves — a failed check must not destroy a usable download.
    // A stale *version* is only replaced when a newer one is confirmed.
    const cachedUri = updateApkUri;
    const cachedVersion = updateApkVersion;
    try {
      const deviceAbi =
        Platform.OS === "android" ? await getPrimaryAbi() : null;
      const r = await checkForUpdate({ signal: ctrl.signal, deviceAbi });
      if (ctrl.signal.aborted || !isCurrentOp(op)) return;
      if (r.status === "latest") {
        // Installed build is current: any cached APK is dead weight.
        if (cachedUri) {
          setUpdateApkUri(null);
          setUpdateApkVersion(null);
          await clearCachedApk();
          if (ctrl.signal.aborted || !isCurrentOp(op)) return;
        }
        setUpdateInfo(null);
        setUpdatePhase("latest");
      } else if (r.status === "available") {
        if (cachedUri && cachedVersion === r.info.version) {
          // Same version already downloaded — skip re-downloading.
          setUpdateInfo(r.info);
          setUpdatePhase("ready");
        } else {
          if (cachedUri) {
            setUpdateApkUri(null);
            setUpdateApkVersion(null);
            await clearCachedApk();
            if (ctrl.signal.aborted || !isCurrentOp(op)) return;
          }
          setUpdateInfo(r.info);
          setUpdatePhase("available");
        }
      } else {
        setUpdateError(r.message);
        setUpdatePhase("error");
      }
    } catch (e) {
      if (ctrl.signal.aborted || !isCurrentOp(op)) return;
      setUpdateError(e instanceof Error ? e.message : "Check failed");
      setUpdatePhase("error");
    } finally {
      endOp(op);
    }
  };

  const cancelUpdate = async (): Promise<void> => {
    // Invalidate any in-flight op first so its late continuations are
    // ignored, then reset synchronously.
    opRef.current += 1;
    const gen = opRef.current;
    updateBusy.current = false;
    setUpdateBusyUi(false);
    abortRef.current?.abort();
    abortRef.current = null;
    dlRef.current?.cancel().catch(() => {});
    dlRef.current = null;
    if (updatePhase === "downloading") {
      // A download was in flight: drop the partial file, but keep the
      // known update so the user lands back on "available".
      setUpdateApkUri(null);
      setUpdateApkVersion(null);
      setUpdateProgress(0);
      setUpdateError(null);
      await clearCachedApk();
      if (opRef.current !== gen) return;
      setUpdatePhase(updateInfo ? "available" : "idle");
    } else {
      // Was only checking: leave any cached download untouched and
      // restore the phase (and error, if any) it was checked from.
      setUpdateError(errorBeforeCheck.current);
      if (opRef.current === gen) {
        setUpdatePhase(phaseBeforeCheck.current);
      }
    }
  };

  const downloadUpdate = async (): Promise<void> => {
    if (!updateInfo) return;
    const op = beginOp();
    if (op === null) return;
    setUpdatePhase("downloading");
    setUpdateProgress(0);
    setUpdateError(null);
    // Awaited: a fresh download must never start writing while a
    // leftover partial from an earlier run is still being deleted.
    await clearCachedApk();
    if (!isCurrentOp(op)) return;
    try {
      const dl = beginDownload(updateInfo.apkUrl, (written: number, total: number): void => {
        setUpdateProgress(
          total > 0 ? Math.round((written / total) * 100) : 0,
        );
      });
      dlRef.current = dl;
      let uri: string;
      try {
        uri = await dl.done;
      } catch (e) {
        // The write itself failed: drop the partial file now — unlike an
        // installer failure there is nothing usable to keep for a retry,
        // and no other UI path reclaims it.
        await clearCachedApk();
        throw e;
      }
      dlRef.current = null;
      if (!isCurrentOp(op)) return;
      setUpdateApkUri(uri);
      setUpdateApkVersion(updateInfo.version);
      await installApk(uri);
      if (!isCurrentOp(op)) return;
      setUpdatePhase("ready");
    } catch (e) {
      if (!isCurrentOp(op)) return;
      // Keep any fully-downloaded APK so the user can retry the installer
      // without downloading again.
      setUpdateError(e instanceof Error ? e.message : "Download failed");
      setUpdatePhase("error");
    } finally {
      endOp(op);
    }
  };

  const resetUpdate = async (recheck: boolean): Promise<void> => {
    if (updateBusy.current) return;
    const gen = opRef.current;
    if (recheck) {
      // Keep any downloaded APK: checkUpdates preserves it on failure and
      // reuses it when the same version is confirmed again.
      setUpdateError(null);
      void checkUpdates();
    } else {
      setUpdateApkUri(null);
      setUpdateApkVersion(null);
      setUpdateInfo(null);
      setUpdateError(null);
      setUpdateProgress(0);
      await clearCachedApk();
      if (opRef.current !== gen) return;
      setUpdatePhase("idle");
    }
  };

  const openInstaller = async (): Promise<void> => {
    if (!updateApkUri) return;
    const op = beginOp();
    if (op === null) return;
    try {
      await installApk(updateApkUri);
      if (!isCurrentOp(op)) return;
      setUpdatePhase("ready");
    } catch (e) {
      if (!isCurrentOp(op)) return;
      setUpdateError(e instanceof Error ? e.message : "Couldn't open installer");
      setUpdatePhase("error");
    } finally {
      endOp(op);
    }
  };

  const sendTest = async (): Promise<void> => {
    const ok = await scheduleTestNotification({
      getSetting,
      setSetting,
      getVerseForDate,
    });
    Alert.alert(
      ok ? "Test scheduled" : "Couldn't schedule",
      ok
        ? "A test verse notification will arrive in about 15 seconds."
        : "Please try again in a moment.",
    );
  };

  const pinWidget = async (): Promise<void> => {
    try {
      if (!isWidgetAvailable()) {
        Alert.alert(
          "Widget",
          "Long-press the home screen → Widgets → Daily Gita to add it manually.",
        );
        return;
      }
      const pinned = await requestWidgetPin();
      if (!pinned) {
        Alert.alert(
          "Widget",
          "Long-press the home screen → Widgets → Daily Gita to add it manually.",
        );
      }
    } catch {
      Alert.alert(
        "Widget",
        "Long-press the home screen → Widgets → Daily Gita to add it manually.",
      );
    }
  };

  return (
    <Screen>
      <TopBar title="Settings" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          className="mb-1 ml-1"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          Language
        </Text>
        <Text
          className="mb-3.5 ml-1"
          style={{ color: palette.inkFaint, fontSize: 13.5 }}
        >
          Shloka and translation follow this choice.
        </Text>
        <RadioGroup
          value={language}
          onChange={(v: Language): void => setLanguage(v)}
          className="gap-0"
        >
          {OPTIONS.map((opt: { value: Language; label: string; native: string }): React.JSX.Element => {
            const selected = language === opt.value;
            return (
              <Radio
                key={opt.value}
                value={opt.value}
                className="mb-3 flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px] shadow-none"
                style={{
                  backgroundColor: selected
                    ? palette.cardSoft
                    : palette.card,
                  borderColor: selected
                    ? palette.gold
                    : "rgba(183, 186, 0, 0.18)",
                }}
              >
                <VStack className="flex-1">
                  <Text
                    style={{
                      fontFamily: fonts.shloka,
                      color: palette.ink,
                      fontSize: 20,
                      lineHeight: 30,
                    }}
                  >
                    {opt.native}
                  </Text>
                  <Text
                    className="mt-0.5"
                    style={{ color: palette.inkDim, fontSize: 14 }}
                  >
                    {opt.label}
                  </Text>
                </VStack>
                <RadioIndicator
                  className="h-[26px] w-[26px] items-center justify-center rounded-full border-[1.5px] bg-transparent shadow-none dark:bg-transparent"
                  style={
                    selected
                      ? {
                          backgroundColor: palette.gold,
                          borderColor: palette.gold,
                        }
                      : { borderColor: palette.inkFaint }
                  }
                >
                  {selected ? (
                    <Ionicons name="checkmark" size={16} color={palette.bgDeep} />
                  ) : null}
                </RadioIndicator>
              </Radio>
            );
          })}
        </RadioGroup>

        <Text
          className="mb-1 ml-1 mt-[26px]"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          Notifications
        </Text>
        <Text
          className="mb-3.5 ml-1"
          style={{ color: palette.inkFaint, fontSize: 13.5 }}
        >
          A verse delivered to you — daily or every hour.
        </Text>
        <Card
          className="mb-3 flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px] shadow-none"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.18)",
          }}
        >
          <VStack className="flex-1">
            <Text
              style={{
                fontFamily: fonts.shloka,
                color: palette.ink,
                fontSize: 20,
                lineHeight: 30,
              }}
            >
              Verse reminders
            </Text>
            <Text
              className="mt-0.5"
              style={{ color: palette.inkDim, fontSize: 14 }}
            >
              {notifOn ? "On" : "Off"}
            </Text>
          </VStack>
          <Switch
            value={notifOn}
            onValueChange={toggleNotif}
            trackColor={{ false: "#3A4A63", true: palette.gold }}
            thumbColor={palette.white}
          />
        </Card>

        {notifOn ? (
          <>
            <HStack className="mb-3 flex-wrap gap-2.5">
              {[
                { value: "daily", label: "Daily" },
                { value: "hourly", label: "Hourly" },
              ].map((o: { value: string; label: string }): React.JSX.Element => (
                <Pressable
                  key={o.value}
                  onPress={() => changeFreq(o.value)}
                  className="rounded-full border-[1.5px] px-[18px] py-2.5"
                  style={{
                    borderColor:
                      freq === o.value
                        ? palette.gold
                        : "rgba(183, 186, 0, 0.35)",
                    backgroundColor:
                      freq === o.value ? palette.gold : "transparent",
                  }}
                >
                  <Text
                    style={{
                      color:
                        freq === o.value ? palette.bgDeep : palette.inkDim,
                      fontSize: 14.5,
                      fontWeight: "600",
                    }}
                  >
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </HStack>

            {freq === "daily" ? (
              <>
                <Text
                  className="mb-3.5 ml-1"
                  style={{ color: palette.inkFaint, fontSize: 13.5 }}
                >
                  Time of day
                </Text>
                <HStack className="mb-3 flex-wrap gap-2.5">
                  {TIMES.map((h: number): React.JSX.Element => (
                    <Pressable
                      key={h}
                      onPress={() => changeHour(h)}
                      className="rounded-full border-[1.5px] px-3.5 py-2.5"
                      style={{
                        borderColor:
                          hour === h
                            ? palette.gold
                            : "rgba(183, 186, 0, 0.35)",
                        backgroundColor:
                          hour === h ? palette.gold : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          color:
                            hour === h ? palette.bgDeep : palette.inkDim,
                          fontSize: 14.5,
                          fontWeight: "600",
                        }}
                      >
                        {h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`}
                      </Text>
                    </Pressable>
                  ))}
                </HStack>
              </>
            ) : (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.inkFaint, fontSize: 13.5 }}
              >
                A verse every hour, rotating each day.
              </Text>
            )}

            <Button
              onPress={sendTest}
              className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
              style={{ backgroundColor: palette.gold }}
            >
              <Ionicons name="notifications-outline" size={18} color={palette.bgDeep} />
              <ButtonText
                style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
              >
                Send a test notification
              </ButtonText>
            </Button>
          </>
        ) : null}

        <Text
          className="mb-1 ml-1 mt-[26px]"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          Widget
        </Text>
        <Text
          className="mb-3.5 ml-1"
          style={{ color: palette.inkFaint, fontSize: 13.5 }}
        >
          A verse on your home screen — tap refresh on the widget for a new
          random one.
        </Text>
        <Button
          onPress={pinWidget}
          className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
          style={{ backgroundColor: palette.gold }}
        >
          <Ionicons name="add-circle-outline" size={18} color={palette.bgDeep} />
          <ButtonText
            style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
          >
            Add widget to home screen
          </ButtonText>
        </Button>

        <Text
          className="mb-1 ml-1 mt-[26px]"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          Voice
        </Text>
        <Text
          className="mb-3.5 ml-1"
          style={{ color: palette.inkFaint, fontSize: 13.5 }}
        >
          Recitation voice for Listen, in your language.
        </Text>
        <Card
          className="mb-3 gap-0 overflow-hidden rounded-[18px] border p-0 shadow-none"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.18)",
          }}
        >
          <Pressable
            onPress={(): void => {
              void chooseVoice(null);
            }}
            className="flex-row items-center gap-2 px-[18px] py-3.5"
            accessibilityRole="menuitem"
            accessibilityLabel="Use system default voice"
          >
            <Text
              className="flex-1"
              style={{ color: palette.ink, fontSize: 15.5 }}
            >
              System default
            </Text>
            {voiceId === null ? (
              <Ionicons name="checkmark" size={18} color={palette.gold} />
            ) : null}
          </Pressable>
          {voices.map((v: Speech.Voice, i: number, arr: Speech.Voice[]) => (
            <Pressable
              key={v.identifier}
              onPress={(): void => {
                void chooseVoice(v.identifier);
              }}
              className="flex-row items-center gap-2 px-[18px] py-3.5"
              style={{
                borderTopWidth: 1,
                borderTopColor: "rgba(185, 196, 214, 0.12)",
              }}
              accessibilityRole="menuitem"
              accessibilityLabel={`Use voice ${v.name}`}
            >
              <VStack className="flex-1">
                <Text style={{ color: palette.ink, fontSize: 15.5 }}>
                  {v.name}
                </Text>
                <Text style={{ color: palette.inkFaint, fontSize: 12.5 }}>
                  {v.language}
                  {/-(local|network)$/i.test(v.identifier)
                    ? ` · ${/-local$/i.test(v.identifier) ? "on this device" : "needs internet"}`
                    : ""}
                  {v.quality === Speech.VoiceQuality.Enhanced ? " · enhanced" : ""}
                </Text>
              </VStack>
              {voiceId === v.identifier ? (
                <Ionicons name="checkmark" size={18} color={palette.gold} />
              ) : null}
            </Pressable>
          ))}
        </Card>
        {voices.length === 0 ? (
          <Text
            className="mb-3.5 ml-1"
            style={{ color: palette.inkFaint, fontSize: 13 }}
          >
            No voices found on this device — Listen uses the system default.
          </Text>
        ) : null}

        <Text
          className="mb-1 ml-1 mt-[26px]"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          About
        </Text>
        <Card
          className="mb-3 gap-0 overflow-hidden rounded-[18px] border p-0 shadow-none"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.18)",
          }}
        >
          <VStack className="px-[18px] py-4">
            <Text
              style={{
                fontFamily: fonts.shloka,
                color: palette.ink,
                fontSize: 20,
                lineHeight: 30,
              }}
            >
              Daily Gita
            </Text>
            <Text
              className="mt-0.5"
              style={{ color: palette.inkDim, fontSize: 14 }}
            >
              Version {APP_VERSION} · offline first
            </Text>
          </VStack>
          {(
            [
              { label: "Terms of Service", route: "/TOS" },
              { label: "Privacy Policy", route: "/PP" },
              { label: "Feedback & Support", route: "/Feedback" },
            ] as { label: string; route: "/TOS" | "/PP" | "/Feedback" }[]
          ).map((item: { label: string; route: "/TOS" | "/PP" | "/Feedback" }) => (
            <Pressable
              key={item.label}
              onPress={(): void => {
                router.push(item.route);
              }}
              className="flex-row items-center gap-2 px-[18px] py-3.5"
              style={{
                borderTopWidth: 1,
                borderTopColor: "rgba(185, 196, 214, 0.12)",
              }}
              accessibilityRole="menuitem"
            >
              <Text
                className="flex-1"
                style={{ color: palette.ink, fontSize: 15.5 }}
              >
                {item.label}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={palette.inkFaint}
              />
            </Pressable>
          ))}
        </Card>

        {showUpdater ? (
          <>
            <Text
              className="mb-1 ml-1 mt-[26px]"
              style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
            >
              App updates
            </Text>
            <Text
              className="mb-3.5 ml-1"
              style={{ color: palette.inkFaint, fontSize: 13.5 }}
            >
              Installed {currentVersion()} · updates come from GitHub
              releases. Sideloaded installs only.
            </Text>
            {isStoreInstall ? (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.inkDim, fontSize: 14.5 }}
              >
                Installed from an app store — updates come through the
                store app, not from here.
              </Text>
            ) : !installerKnown ? (
              <>
                <Text
                  className="mb-3.5 ml-1"
                  style={{ color: palette.inkFaint, fontSize: 14.5 }}
                >
                  {installerTried
                    ? "Couldn't determine the installer — sideload updates are hidden until this succeeds."
                    : "Checking installation source…"}
                </Text>
                {installerTried ? (
                  <Button
                    onPress={() => {
                      setInstallerTried(false);
                      void lookupInstaller();
                    }}
                    className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
                    style={{ backgroundColor: palette.gold }}
                  >
                    <Ionicons name="refresh-outline" size={18} color={palette.bgDeep} />
                    <ButtonText
                      style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
                    >
                      Retry check
                    </ButtonText>
                  </Button>
                ) : null}
              </>
            ) : (
              <>
            {updatePhase === "available" && updateInfo ? (
              <>
                <Text
                  className="mb-3.5 ml-1"
                  style={{ color: palette.inkDim, fontSize: 14.5 }}
                >
                  v{updateInfo.version} is available.
                </Text>
                {updateInfo.notes ? (
                  <Text
                    className="mb-3.5 ml-1"
                    numberOfLines={4}
                    style={{ color: palette.inkFaint, fontSize: 13.5, lineHeight: 20 }}
                  >
                    {updateInfo.notes}
                  </Text>
                ) : null}
              </>
            ) : null}
            {updatePhase === "latest" ? (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.inkDim, fontSize: 14.5 }}
              >
                You&apos;re on the latest version.
              </Text>
            ) : null}
            {updatePhase === "downloading" ? (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.inkDim, fontSize: 14.5 }}
              >
                Downloading… {updateProgress}%
              </Text>
            ) : null}
            {updatePhase === "ready" ? (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.inkDim, fontSize: 14.5 }}
              >
                Downloaded{updateApkVersion ? ` v${updateApkVersion}` : ""} — finish in the
                installer. If you dismissed it:
              </Text>
            ) : null}
            {updatePhase === "error" && updateError ? (
              <Text
                className="mb-3.5 ml-1"
                style={{ color: palette.danger, fontSize: 14.5 }}
              >
                {updateError}
              </Text>
            ) : null}
            {updatePhase === "available" && updateInfo ? (
              <Button
                onPress={downloadUpdate}
                className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
                style={{ backgroundColor: palette.gold }}
              >
                <Ionicons name="download-outline" size={18} color={palette.bgDeep} />
                <ButtonText
                  style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
                >
                  Download &amp; install v{updateInfo.version}
                </ButtonText>
              </Button>
            ) : updatePhase === "ready" || (updatePhase === "error" && updateApkUri) ? (
              <>
                <Button
                  onPress={openInstaller}
                  isDisabled={updateBusyUi}
                  className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
                  style={{ backgroundColor: palette.gold }}
                >
                  <Ionicons name="download-outline" size={18} color={palette.bgDeep} />
                  <ButtonText
                    style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
                  >
                    Open installer{updateApkVersion ? ` (v${updateApkVersion})` : ""}
                  </ButtonText>
                </Button>
                <HStack className="mt-2 items-center justify-center gap-6">
                  <Pressable
                    onPress={() => void resetUpdate(true)}
                    disabled={updateBusyUi}
                    hitSlop={10}
                  >
                    <Text style={{ color: updateBusyUi ? palette.inkFaint : palette.gold, fontSize: 14.5, textDecorationLine: "underline" }}>
                      Check again
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void resetUpdate(false)}
                    disabled={updateBusyUi}
                    hitSlop={10}
                  >
                    <Text style={{ color: updateBusyUi ? palette.inkFaint : palette.inkDim, fontSize: 14.5, textDecorationLine: "underline" }}>
                      Discard download
                    </Text>
                  </Pressable>
                </HStack>
              </>
            ) : (
              <>
              <Button
                onPress={checkUpdates}
                isDisabled={updatePhase === "checking" || updatePhase === "downloading"}
                className="mt-0.5 flex-row items-center justify-center gap-2 rounded-2xl py-3.5"
                style={{ backgroundColor: palette.gold }}
              >
                <Ionicons name="refresh-outline" size={18} color={palette.bgDeep} />
                <ButtonText
                  style={{ color: palette.bgDeep, fontSize: 16, fontWeight: "700" }}
                >
                  {updatePhase === "checking"
                    ? "Checking…"
                    : updatePhase === "downloading"
                      ? `Downloading… ${updateProgress}%`
                      : "Check for updates"}
                </ButtonText>
              </Button>
                {updatePhase === "checking" ||
                updatePhase === "downloading" ? (
                  <Pressable
                    onPress={() => void cancelUpdate()}
                    hitSlop={10}
                    className="mt-2 items-center py-2"
                  >
                    <Text style={{ color: palette.inkFaint, fontSize: 14.5, textDecorationLine: "underline" }}>
                      Cancel
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
