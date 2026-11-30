# Release process

Single workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).
Tagged `v*` pushes build the AAB + APKs and publish the GitHub release.

## Version bump (all four move together, or versions drift)

| File | Field |
|---|---|
| `app.json` | `version` |
| `package.json` + `package-lock.json` (root entries) | `version` |
| `android/app/build.gradle` | `versionName` |
| `android/app/build.gradle` | `versionCode` — **must strictly increase every release** |

A tag-only or versionName-only bump is reported by the app as
misconfigured and uninstallable. `versionCode` never goes backwards.

## Flow

1. Branch `release/X.Y.Z` from `main`, bump, open PR, wait for CI.
2. Merge, then tag the release on `main`: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The tag run builds `bundleRelease` (splits off) then `assembleRelease`
   (splits on), renames APKs, and publishes the GitHub release.

## Published assets (per release)

| Asset | Contents |
|---|---|
| `app-release-vcN-<abi>.apk` × 4 | Per-ABI splits (arm64-v8a, armeabi-v7a, x86_64, x86) |
| `app-release-vcN-universal.apk` | All ABIs; fallback when the device ABI is unknown |
| `app-release-vcN.apk` | **Compat copy** of universal for pre-split clients (≤ v1.2.0 updaters only accept the plain name) — never remove while such installs exist |
| `app-release.aab` | App Bundle (Play / bundletool validation, not sideloaded) |

## Rules that must not break

- **Never rotate the debug signing key** once sideload updates have shipped: Android blocks cross-signature updates and strands every install.
- A release must carry **both** the per-ABI splits **and** the universal fallback — the updater prefers the ABI match and falls back to universal; splits-only strands unknown-ABI devices.
- The tag step fails loudly if any per-ABI or the universal APK is missing.
- APK splits apply to APKs only: a combined `bundleRelease assembleRelease` invocation with splits + shrinkResources fails, so the workflow builds them in separate steps (see issuetracker 402800800).

## In-app updater contract

The release must be public (not draft, not prerelease) for the updater to see it. It matches `app-release-vcN-<abi>.apk` first, then `app-release-vcN-universal.apk`, and requires `versionCode >= N` semantics per the gate in `components/appUpdate.ts`.
