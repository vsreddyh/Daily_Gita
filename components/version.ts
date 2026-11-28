import Constants from "expo-constants";
import * as Application from "expo-application";

/**
 * Single source of truth for the app version, used for BOTH display and
 * update comparison so the two can never disagree. Prefers the native
 * build version; falls back to the bundled Expo config (dev) and "?" only
 * when neither is available.
 *
 * Release checklist (all three must move together): app.json `version`,
 * android versionName/versionCode, and the v* git tag.
 */
export function appVersion(): string {
  return (
    Application.nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    "?"
  );
}

export const APP_VERSION: string = appVersion();
