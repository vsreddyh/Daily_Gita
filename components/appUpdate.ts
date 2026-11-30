import { APP_VERSION, APP_BUILD_NUMBER } from "./version";
import {
  cacheDirectory,
  createDownloadResumable,
  deleteAsync,
  getContentUriAsync,
} from "expo-file-system/legacy";
import { startActivityAsync } from "expo-intent-launcher";

const OWNER = "vsreddyh";
const REPO = "Daily_Gita";
const API_URL = `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`;

export interface UpdateInfo {
  version: string;
  apkUrl: string;
  notes: string;
}

export type UpdateCheck =
  | { status: "latest" }
  | { status: "available"; info: UpdateInfo }
  | { status: "error"; message: string };

function parseVersion(v: string): number[] {
  return v
    .replace(/^[vV]/, "")
    .split(".")
    .map((part: string): number => {
      const n = Number(part.replace(/[^0-9]/g, ""));
      return Number.isInteger(n) ? n : 0;
    });
}

/** Numeric per-segment compare: -1 if a<b, 0 if equal, 1 if a>b. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}

export function currentVersion(): string {
  return APP_VERSION;
}

export async function checkForUpdate(
  init?: { signal?: AbortSignal; deviceAbi?: string | null },
): Promise<UpdateCheck> {
  try {
    const res = await fetch(API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: init?.signal,
    });
    if (!res.ok) {
      return { status: "error", message: `GitHub API ${res.status}` };
    }
    const json = (await res.json()) as {
      tag_name?: unknown;
      body?: unknown;
      assets?: unknown;
    };
    const tagRaw = json.tag_name;
    const tag =
      typeof tagRaw === "string" || typeof tagRaw === "number"
        ? String(tagRaw).replace(/^[vV]/, "")
        : "";
    const rawAssets: unknown[] = Array.isArray(json.assets)
      ? json.assets
      : [];
    interface ReleaseAsset {
      name: string;
      browser_download_url: string;
    }
    const apkAssets: ReleaseAsset[] = [];
    for (const a of rawAssets) {
      if (typeof a !== "object" || a === null) continue;
      const rec = a as { name?: unknown; browser_download_url?: unknown };
      if (
        typeof rec.name === "string" &&
        /\.apk$/i.test(rec.name) &&
        typeof rec.browser_download_url === "string"
      ) {
        apkAssets.push({
          name: rec.name,
          browser_download_url: rec.browser_download_url,
        });
      }
    }
    // Prefer the device's ABI split, fall back to the universal APK.
    // Anything else (plain names, stray APKs, AAB-only releases) is a
    // packaging mistake - surface it instead of downloading it.
    const abi = (init?.deviceAbi ?? "").toLowerCase();
    const esc = (value: string): string =>
      value.replace(/[^a-zA-Z0-9_-]/g, (c: string): string => `\\${c}`);
    const abiRe = abi
      ? new RegExp(`^app-release-vc\\d+-${esc(abi)}\\.apk$`, "i")
      : null;
    const apk =
      (abiRe && apkAssets.find((a: ReleaseAsset): boolean => abiRe.test(a.name))) ||
      apkAssets.find((a: ReleaseAsset): boolean => /^app-release-vc\d+-universal\.apk$/i.test(a.name));
    if (!tag) {
      return { status: "error", message: "No tag in latest release" };
    }
    const tagNewer = compareVersions(tag, currentVersion()) > 0;
    if (!tagNewer) {
      return { status: "latest" };
    }
    // Only versioned per-ABI or universal assets are accepted. Anything
    // else (plain names, stray APKs, AAB-only releases) is a packaging
    // mistake — surface it instead of downloading whatever .apk exists.
    if (!apk) {
      return {
        status: "error",
        message: `Release v${tag} has no installable APK (expected app-release-vcN-${abi || "<abi>"}.apk or app-release-vcN-universal.apk)`,
      };
    }
    // app-release-vc<N>[-<abi>].apk requires versionCode >= N. A tag bump
    // without a versionCode bump is an operator error: report it instead
    // of calling it "latest" or downloading an uninstallable APK.
    const vcMatch = /vc(\d+)/i.exec(apk.name);
    const requiredVc = vcMatch ? Number(vcMatch[1]) : null;
    if (requiredVc !== null && APP_BUILD_NUMBER === null) {
      return {
        status: "error",
        message: "Cannot verify installability: unknown local build number",
      };
    }
    if (
      requiredVc !== null &&
      APP_BUILD_NUMBER !== null &&
      APP_BUILD_NUMBER >= requiredVc
    ) {
      return {
        status: "error",
        message: `Release v${tag} is misconfigured: versionCode was not increased (needs > ${APP_BUILD_NUMBER})`,
      };
    }
    return {
      status: "available",
      info: {
        version: tag,
        apkUrl: apk.browser_download_url,
        notes: typeof json.body === "string" ? json.body : "",
      },
    };
  } catch (e) {
    return {
      status: "error",
      message: e instanceof Error ? e.message : "Check failed",
    };
  }
}

/**
 * Serializes every cache-file mutation — deletes and whole downloads, all
 * targeting the single gita-update.apk path — so no delete can land
 * mid-write regardless of how call sites await (or don't await) each
 * other. Rejections never break the chain (callers still see their own).
 */
let cacheQueue: Promise<unknown> = Promise.resolve();

function enqueueCacheOp<T>(fn: () => Promise<T>): Promise<T> {
  const result = cacheQueue.then(fn, fn);
  cacheQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Best-effort delete of a previously downloaded update APK. */
export function clearCachedApk(): Promise<void> {
  return enqueueCacheOp(async () => {
    try {
      if (!cacheDirectory) return;
      await deleteAsync(`${cacheDirectory}gita-update.apk`, {
        idempotent: true,
      });
    } catch {
      // Cache cleanup must never block the update flow.
    }
  });
}

export interface DownloadHandle {
  done: Promise<string>;
  cancel: () => Promise<void>;
}

/** Cancellable download; use `cancel` for the UI Cancel path. */
export function beginDownload(
  apkUrl: string,
  onProgress: (written: number, total: number) => void,
): DownloadHandle {
  if (!cacheDirectory) {
    return {
      done: Promise.reject(new Error("No cache directory available")),
      cancel: () => Promise.resolve(),
    };
  }
  const dest = `${cacheDirectory}gita-update.apk`;
  const task = createDownloadResumable(apkUrl, dest, {}, (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }): void => {
    onProgress(p.totalBytesWritten, p.totalBytesExpectedToWrite);
  });
  let cancelled = false;
  const done = enqueueCacheOp(async (): Promise<string> => {
    if (cancelled) throw new Error("Download cancelled");
    const result = await task.downloadAsync();
    if (!result || result.status !== 200) {
      throw new Error(`Download failed (${result?.status ?? "?"})`);
    }
    return result.uri;
  });
  // Swallow late rejections after a user cancel so they never surface
  // as unhandled errors.
  done.catch(() => {});
  return {
    done,
    cancel: async (): Promise<void> => {
      cancelled = true;
      try {
        await task.cancelAsync();
      } catch {
        // Not started or already settled — the queued body sees the flag.
      }
    },
  };
}

export async function installApk(apkUri: string): Promise<void> {
  const contentUri = await getContentUriAsync(apkUri);
  // FLAG_GRANT_READ_URI_PERMISSION so the system installer can read it.
  await startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    flags: 1,
    type: "application/vnd.android.package-archive",
  });
}
