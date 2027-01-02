import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform, ScrollView } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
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
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle } from "react-native-svg";
import * as Notifications from "expo-notifications";
import { useLanguage } from "../../components/LanguageContext";
import { useDB, type Language } from "../../components/SQLite";
import { readStreak } from "../../components/streak";
import { getJourney, startJourney, type JourneyState } from "../../components/journey";
import type { DailyTime } from "../../components/notifications";
import {
  MAX_DAILY_TIMES,
  readDailyTimes,
  resyncNotifications,
  scheduleTestNotification,
  writeDailyTimes,
} from "../../components/notifications";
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

function formatTime(hour24: number, minute: number): string {
  const period = hour24 < 12 ? "AM" : "PM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${period}`;
}

function JourneyRing({ progress }: { progress: number }): React.JSX.Element {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={52} height={52} viewBox="0 0 52 52" accessibilityLabel={`Journey progress ${Math.round(progress * 100)} percent`}>
      <Circle cx={26} cy={26} r={r} stroke="rgba(185, 196, 214, 0.2)" strokeWidth={5} fill="none" />
      <Circle
        cx={26}
        cy={26}
        r={r}
        stroke={palette.gold}
        strokeWidth={5}
        fill="none"
        strokeDasharray={`${c}`}
        strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
        strokeLinecap="round"
        transform="rotate(-90 26 26)"
      />
    </Svg>
  );
}

export default function Settings(): React.JSX.Element {
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const { getSetting, setSetting, getVerseForDate, getChapterOpener, tryGetSetting, trySetSetting } = useDB();

  const [streak, setStreak] = useState<number>(0);
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const JOURNEY_START_ERROR = "Couldn't start the journey. Please try again.";
  // Progress section renders section headers immediately, but the
  // destructive Start/Start-over buttons stay disabled until the first
  // load settles with a known journey state — tapping Start on an
  // unreadable settings read would overwrite real progress.
  const [progressLoaded, setProgressLoaded] = useState<boolean>(false);
  const [journeyKnown, setJourneyKnown] = useState<boolean>(false);
  // A missing streak read leaves the display at its initial 0, which is
  // only honest when the keys are confirmed absent (fresh install) — an
  // unreadable streak must not masquerade as "no streak".
  const [streakKnown, setStreakKnown] = useState<boolean>(false);

  const loadProgress = useCallback(async (): Promise<void> => {
    const s = await readStreak(tryGetSetting);
    if (s !== null) {
      setStreak(s);
      setStreakKnown(true);
    }
    const j = await getJourney(tryGetSetting);
    if (j !== undefined) {
      setJourney((prev: JourneyState | null): JourneyState | null =>
        j === null && prev !== null ? prev : j,
      );
      setJourneyKnown(true);
    }
    setProgressLoaded(true);
  }, [tryGetSetting]);

  useFocusEffect(
    useCallback((): void => {
      void loadProgress();
    }, [loadProgress]),
  );

  const openJourneyChapter = (): void => {
    void (async (): Promise<void> => {
      if (!journey || journey.finished) {
        return;
      }
      setError(null);
      // Validate first: a missing opener must not navigate.
      const v = await getChapterOpener(journey.chapter);
      if (!v) {
        setError(`Could not open Chapter ${journey.chapter}.`);
        return;
      }
      // Home counts the day after the opener displays, so a failed load
      // never consumes it and retrying resolves the same chapter.
      router.replace({
        pathname: "/",
        params: {
          chapter: String(v.chapter),
          verse: String(v.verse),
          from: "journey",
        },
      });
    })();
  };

  const beginJourney = (fresh: boolean): void => {
    Alert.alert(
      fresh ? "Start 18-day journey?" : "Start over?",
      fresh
        ? "One chapter a day for 18 days, starting with Chapter 1."
        : "This clears your current journey progress and starts over.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Start",
          onPress: (): void => {
            void (async (): Promise<void> => {
              const j = await startJourney(trySetSetting);
              if (j === null) {
                setError(JOURNEY_START_ERROR);
                return;
              }
              setError((prev: string | null): string | null =>
                prev === JOURNEY_START_ERROR ? null : prev,
              );
              setJourney(j);
            })();
          },
        },
      ],
    );
  };

  const [notifOn, setNotifOn] = useState(false);
  const [freq, setFreq] = useState("daily");
  const [dailyTimes, setDailyTimes] = useState<DailyTime[]>([]);
  const [notifLoaded, setNotifLoaded] = useState(false);
  // Bumped by every notification mutation: a slow mount read must never
  // overwrite state (or reseed defaults) after the user has acted.
  const notifGenRef = useRef(0);
  const [showTimePicker, setShowTimePicker] = useState(false);
  // iOS inline-spinner draft: wheels update this, Done persists it.
  const [draftTime, setDraftTime] = useState<Date | null>(null);
  // Picker target: null means "add new time"; a number is the index being edited.
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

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
  // can't overwrite state after unmount or after an early user mutation.
  useEffect(() => {
    let cancelled = false;
    const gen = notifGenRef.current;
    void (async (): Promise<void> => {
      try {
        const [e, f, times] = await Promise.all([
          getSetting("notif_enabled"),
          getSetting("notif_freq"),
          readDailyTimes(getSetting),
        ]);
        if (cancelled || notifGenRef.current !== gen) return;
        setNotifOn(e === "1");
        if (f === "daily" || f === "hourly") setFreq(f);
        setDailyTimes(times);
      } catch (error) {
        console.error("Error loading notification settings:", error);
      } finally {
        if (!cancelled) setNotifLoaded(true);
      }
    })();
    return (): void => {
      cancelled = true;
    };
  }, [getSetting]);

  const resync = useCallback(async () => {
    await resyncNotifications({ getSetting, setSetting, getVerseForDate });
  }, [getSetting, setSetting, getVerseForDate]);

  const closeTimePicker = (): void => {
    setShowTimePicker(false);
    setDraftTime(null);
    setEditingIndex(null);
  };

  const toggleNotif = async (value: boolean): Promise<void> => {
    notifGenRef.current += 1;
    closeTimePicker();
    if (value) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== Notifications.PermissionStatus.GRANTED) {
        Alert.alert(
          "Permission needed",
          "Allow notifications in system settings to receive the daily verse.",
        );
        return;
      }
      // Read the latest stored times after the permission prompt (state
      // captured before the await may be stale); seed the 7:00 AM default
      // only when nothing is stored so UI and schedule agree.
      const stored = await readDailyTimes(getSetting);
      if (stored.length === 0) {
        setDailyTimes(
          await writeDailyTimes(setSetting, [{ hour: 7, minute: 0 }]),
        );
      } else {
        setDailyTimes(stored);
      }
    }
    setNotifOn(value);
    await setSetting("notif_enabled", value ? "1" : "0");
    await resync();
  };

  const changeFreq = async (f: string): Promise<void> => {
    notifGenRef.current += 1;
    closeTimePicker();
    setFreq(f);
    await setSetting("notif_freq", f);
    await resync();
  };

  const commitTime = async (h: number, m: number): Promise<void> => {
    notifGenRef.current += 1;
    const idx = editingIndex;
    setEditingIndex(null);
    const next: DailyTime[] =
      idx === null
        ? [...dailyTimes, { hour: h, minute: m }]
        : dailyTimes.map((t: DailyTime, i: number): DailyTime =>
            i === idx ? { hour: h, minute: m } : t,
          );
    await writeDailyTimes(setSetting, next).then(setDailyTimes);
    await resync();
  };

  const deleteTime = (index: number): void => {
    notifGenRef.current += 1;
    // iOS's picker is inline, so it can stay open while a row is deleted.
    // Close it to avoid applying a stale editingIndex to the shortened list.
    closeTimePicker();
    if (dailyTimes.length > 1) {
      const next = dailyTimes.filter(
        (_: DailyTime, i: number): boolean => i !== index,
      );
      void (async (): Promise<void> => {
        await writeDailyTimes(setSetting, next).then(setDailyTimes);
        await resync();
      })();
      return;
    }
    // Last remaining time: confirm before turning off reminders.
    Alert.alert(
      "Delete last notification time?",
      "Deleting the last time turns off Verse reminders.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete & turn off",
          style: "destructive",
          onPress: (): void => {
            void (async (): Promise<void> => {
              await writeDailyTimes(setSetting, []);
              setDailyTimes([]);
              setNotifOn(false);
              await setSetting("notif_enabled", "0");
              await resync();
            })();
          },
        },
      ],
    );
  };

  /** Native time dialog. Android's `display="default"` is a self-closing
   * dialog: a set applies, a dismiss is a no-op. iOS's inline spinner
   * stays mounted with explicit Done/Cancel so hour *and* minute can be
   * adjusted in one session without spamming resyncs on every tick. */
  const openTimePickerEdit = (index: number): void => {
    const t = dailyTimes[index];
    if (!t) return;
    const d = new Date();
    d.setHours(t.hour, t.minute, 0, 0);
    setDraftTime(d);
    setEditingIndex(index);
    setShowTimePicker(true);
  };

  const openTimePickerAdd = (): void => {
    const d = new Date();
    d.setHours(7, 0, 0, 0);
    setDraftTime(d);
    setEditingIndex(null);
    setShowTimePicker(true);
  };

  const onAndroidTimePicked = (_event: unknown, selected?: Date): void => {
    setShowTimePicker(false);
    setDraftTime(null);
    if (selected) {
      void commitTime(selected.getHours(), selected.getMinutes());
    } else {
      setEditingIndex(null);
    }
  };

  const onAndroidTimeDismissed = (): void => {
    closeTimePicker();
  };

  const onIosTimeDraft = (_event: unknown, selected?: Date): void => {
    // Draft only: nothing persists (and no resync fires) until Done.
    if (selected) {
      setDraftTime(selected);
    }
  };

  const confirmIosTime = (): void => {
    const d = draftTime;
    setShowTimePicker(false);
    setDraftTime(null);
    if (d) {
      void commitTime(d.getHours(), d.getMinutes());
    } else {
      setEditingIndex(null);
    }
  };

  const cancelIosTime = (): void => {
    closeTimePicker();
  };

  const pickerTime = draftTime ?? new Date();
  const canAddTime = dailyTimes.length < MAX_DAILY_TIMES;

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
        ? "A test verse notification should arrive in a couple of seconds."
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
        {error !== null ? (
          <HStack
            className="mb-3 items-center gap-2 rounded-xl border p-3"
            style={{
              backgroundColor: "rgba(228, 105, 94, 0.12)",
              borderColor: "rgba(228, 105, 94, 0.4)",
            }}
          >
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={palette.danger}
            />
            <Text style={{ flex: 1, color: "#F0938A", fontSize: 14 }}>
              {error}
            </Text>
            <Pressable onPress={(): void => setError(null)} hitSlop={10}>
              <Ionicons name="close" size={18} color={palette.inkFaint} />
            </Pressable>
          </HStack>
        ) : null}
        <Text
          className="mb-1 ml-1"
          style={{ fontFamily: fonts.display, color: palette.gold, fontSize: 19, lineHeight: 28 }}
        >
          Progress
        </Text>
        <Text
          className="mb-3.5 ml-1"
          style={{ color: palette.inkFaint, fontSize: 13.5 }}
        >
          Your streak and 18-day journey live here.
        </Text>
        {progressLoaded && !journeyKnown ? (
          <Text
            className="mb-3.5 ml-1"
            style={{ color: "#F0938A", fontSize: 13.5 }}
          >
            Couldn&apos;t load your journey — reopen this tab to try again. Starting
            a journey is disabled until it loads.
          </Text>
        ) : null}
        {progressLoaded && !streakKnown ? (
          <Text
            className="mb-3.5 ml-1"
            style={{ color: "#F0938A", fontSize: 13.5 }}
          >
            Couldn&apos;t load your streak — reopen this tab to try again.
          </Text>
        ) : null}
        <Card
          className="mb-3 flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px] shadow-none"
          style={{
            backgroundColor: palette.card,
            borderColor: "rgba(183, 186, 0, 0.18)",
          }}
        >
          <Ionicons name="flame" size={26} color={palette.gold} />
          <VStack className="flex-1">
            <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "600" }}>
              {streak > 0 ? `${streak}-day streak` : "Start your streak"}
            </Text>
            <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
              {streak > 0
                ? "Open the verse of the day to keep it going."
                : "Open the verse of the day to start yours."}
            </Text>
          </VStack>
        </Card>

        {journey === null ? (
          <Card
            className="mb-3 flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px] shadow-none"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.18)",
            }}
          >
            <VStack className="flex-1">
              <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "600" }}>
                Read the whole Gita in 18 days
              </Text>
              <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
                One chapter a day, starting with Chapter 1.
              </Text>
            </VStack>
            <Pressable
              onPress={(): void => beginJourney(true)}
              accessibilityRole="button"
              accessibilityLabel="Start 18-day journey"
              disabled={!progressLoaded || !journeyKnown}
              style={{ opacity: progressLoaded && journeyKnown ? 1 : 0.4 }}
            >
              <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                Start
              </Text>
            </Pressable>
          </Card>
        ) : (
          <Card
            className="mb-3 flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-[18px] shadow-none"
            style={{
              backgroundColor: palette.card,
              borderColor: "rgba(183, 186, 0, 0.18)",
            }}
          >
            <JourneyRing progress={journey.done / journey.total} />
            <VStack className="flex-1">
              <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "600" }}>
                {journey.finished
                  ? "Journey complete — all 18 chapters"
                  : journey.done >= journey.day
                    ? `Day ${journey.day} done — see you tomorrow`
                    : `Day ${journey.day} of 18 · Chapter ${journey.chapter}`}
              </Text>
              <Text style={{ color: palette.inkDim, fontSize: 13.5, lineHeight: 20 }}>
                {journey.finished
                  ? "Start a new run whenever you like."
                  : journey.done >= journey.day
                    ? "Today's chapter is done."
                    : `${journey.done} of 18 done — keep going.`}
              </Text>
            </VStack>
            {journey.finished ? (
              <Pressable
                onPress={(): void => beginJourney(false)}
                accessibilityRole="button"
                accessibilityLabel="Start the journey over"
                disabled={!progressLoaded || !journeyKnown}
                style={{ opacity: progressLoaded && journeyKnown ? 1 : 0.4 }}
              >
                <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                  Start over
                </Text>
              </Pressable>
            ) : journey.done >= journey.day ? null : (
              <Pressable
                onPress={openJourneyChapter}
                accessibilityRole="button"
                accessibilityLabel="Continue the journey"
              >
                <Text style={{ color: palette.gold, fontSize: 15, fontWeight: "600" }}>
                  Continue
                </Text>
              </Pressable>
            )}
          </Card>
        )}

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
            disabled={!notifLoaded}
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
                  disabled={!notifLoaded}
                  className="rounded-full border-[1.5px] px-[18px] py-2.5"
                  style={{
                    opacity: notifLoaded ? 1 : 0.4,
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
                {dailyTimes.map((t: DailyTime, idx: number): React.JSX.Element => (
                  <Card
                    key={`${t.hour}:${t.minute}`}
                    className="mb-3 flex-row items-center justify-between rounded-[18px] border-[1.5px] p-[18px] shadow-none"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: "rgba(183, 186, 0, 0.18)",
                    }}
                  >
                    <HStack className="flex-1 items-center gap-2.5">
                      <Pressable
                        onPress={(): void => openTimePickerEdit(idx)}
                        accessibilityRole="button"
                        accessibilityLabel={`Notification time, ${formatTime(t.hour, t.minute)}. Change time`}
                        disabled={!notifLoaded}
                        style={{ flex: 1, opacity: notifLoaded ? 1 : 0.4 }}
                      >
                        <HStack className="items-center gap-2.5">
                          <Ionicons
                            name="time-outline"
                            size={18}
                            color={palette.gold}
                          />
                          <Text
                            style={{
                              color: palette.ink,
                              fontSize: 15.5,
                              fontWeight: "600",
                            }}
                          >
                            {formatTime(t.hour, t.minute)}
                          </Text>
                        </HStack>
                      </Pressable>
                      <Pressable
                        onPress={(): void => deleteTime(idx)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete notification at ${formatTime(t.hour, t.minute)}`}
                        disabled={!notifLoaded}
                        hitSlop={10}
                        style={{ opacity: notifLoaded ? 1 : 0.4 }}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={20}
                          color={palette.danger}
                        />
                      </Pressable>
                    </HStack>
                  </Card>
                ))}
                <Pressable
                  className="mb-3 flex-row items-center justify-center gap-2 rounded-[18px] border-[1.5px] p-[18px]"
                  style={{
                    backgroundColor: palette.card,
                    borderColor: "rgba(183, 186, 0, 0.35)",
                    opacity: notifLoaded && canAddTime ? 1 : 0.4,
                  }}
                  onPress={openTimePickerAdd}
                  accessibilityRole="button"
                  accessibilityLabel="Add notification time"
                  disabled={!notifLoaded || !canAddTime}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={20}
                    color={palette.gold}
                  />
                  <Text
                    style={{
                      color: palette.gold,
                      fontSize: 15.5,
                      fontWeight: "600",
                    }}
                  >
                    Add time
                  </Text>
                </Pressable>
                {!canAddTime ? (
                  <Text
                    className="mb-3 ml-1"
                    style={{ color: palette.inkFaint, fontSize: 13.5 }}
                  >
                    Up to {MAX_DAILY_TIMES} times a day. Delete one to add another.
                  </Text>
                ) : null}
                {showTimePicker && Platform.OS === "android" ? (
                  <DateTimePicker
                    value={pickerTime}
                    mode="time"
                    is24Hour={false}
                    display="default"
                    onValueChange={onAndroidTimePicked}
                    onDismiss={onAndroidTimeDismissed}
                  />
                ) : null}
                {showTimePicker && Platform.OS === "ios" ? (
                  <Card
                    className="mb-3 rounded-[18px] border-[1.5px] p-[14px] shadow-none"
                    style={{
                      backgroundColor: palette.card,
                      borderColor: "rgba(183, 186, 0, 0.18)",
                    }}
                  >
                    <DateTimePicker
                      value={draftTime ?? pickerTime}
                      mode="time"
                      display="spinner"
                      themeVariant="dark"
                      onValueChange={onIosTimeDraft}
                    />
                    <HStack className="mt-2 justify-end gap-2">
                      <Pressable
                        onPress={cancelIosTime}
                        accessibilityRole="button"
                        accessibilityLabel="Cancel time change"
                        hitSlop={10}
                        className="rounded-xl px-4 py-2.5"
                      >
                        <Text
                          style={{
                            color: palette.inkDim,
                            fontSize: 15,
                            fontWeight: "600",
                          }}
                        >
                          Cancel
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={confirmIosTime}
                        accessibilityRole="button"
                        accessibilityLabel="Confirm notification time"
                        hitSlop={10}
                        className="rounded-xl px-4 py-2.5"
                        style={{ backgroundColor: palette.gold }}
                      >
                        <Text
                          style={{
                            color: palette.bgDeep,
                            fontSize: 15,
                            fontWeight: "700",
                          }}
                        >
                          Done
                        </Text>
                      </Pressable>
                    </HStack>
                  </Card>
                ) : null}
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
          Starts at your verse of the day and mirrors what you&apos;re reading —
          tap refresh on the widget for a new random verse to explore.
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
