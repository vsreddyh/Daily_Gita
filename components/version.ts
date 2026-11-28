import Constants from "expo-constants";

/**
 * Single source of truth for the displayed version, read from the actual
 * build config so it can never drift from the release tag again.
 */
export const APP_VERSION: string = Constants.expoConfig?.version ?? "?";
