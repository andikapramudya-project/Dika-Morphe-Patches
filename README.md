<h1 align="center">Dika Patches</h1>

<p align="center">Morphe patches for GreatDay 8 — scheduled attendance that works even when the app is closed.</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.11.3-d97706?style=flat-square" />
  <img alt="Status" src="https://img.shields.io/badge/status-experimental-d97706?style=flat-square" />
  <img alt="Target" src="https://img.shields.io/badge/target-GreatDay%201.79.1-555?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-GPL--3.0-2563eb?style=flat-square" />
</p>

<p align="center">
  <a href="#patches">Patches</a> ·
  <a href="#status">Status</a> ·
  <a href="#structure">Structure</a> ·
  <a href="#build">Build</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#disclaimer">Disclaimer</a>
</p>

---

## Overview

This repository holds [Morphe](https://github.com/MorpheApp/morphe-patches-template) patch sources for GreatDay 8 (`com.greatday.app`), currently at version **0.11.3**. It adds a scheduled, semi-automatic attendance flow on top of GreatDay's own clock-in screen — no fake location, no fake network state, no fake time.

## Patches

| Patch | What it does |
| --- | --- |
| **Scheduled Attendance** | Records offline attendance on your WITA schedule, even while GreatDay is closed. |
| **Attendance Reminders** | Notifies you at your clock-in and clock-out times. |
| **Confirm Before Sending** | Holds offline attendance until you press Send. |
| **Diagnostics** | Shows detailed status and exports logs. |

## How it works

- A **Jadwal absen** (Attendance Schedule) panel lives inside GreatDay's own profile menu.
- At the scheduled time (WITA), an Android alarm fires whether or not GreatDay is open.
- **With a connection:** you only get a notification. Tap it, then press GreatDay's own attendance button.
- **Without a connection:** the real GPS fix and timestamp are captured in the background. Once GreatDay is opened, the capture is handed to GreatDay's own offline queue through its own functions.
- The whole queue stays held until **Send now** is pressed, even after the connection comes back.
- Holidays and leave days can be skipped.
- No location, time, or network state is ever faked.

## Status

| Aspect | Detail |
| --- | --- |
| Target | GreatDay 8 version 1.79.1 (build 22725), matched by six fingerprints |
| Tested | Node tests, browser tests, patch application against the reference APK, alarm and location capture on an Android 16 emulator |
| Not yet verified | A real device, queue import against a live GreatDay account, and the GreatDay server, for version 0.11.3 |

**Note:** this patch answers `OK` to the `AntiTampering.verify` signature check, because the patched APK is re-signed and the app would otherwise refuse to start. No other check is touched.

## Structure

```text
patches/          Morphe patch sources (Kotlin) and bundled JavaScript resources
native-runtime/   Background alarm, notification and location capture (Java)
tests/            Node and browser tests
scripts/          Reference-APK verification
docs/             Compatibility, development and device-test notes
patches-bundle.json   Bundle metadata for Morphe
```

## Build

**Prerequisites:** JDK 21, Android SDK Platform 36 with Build Tools 36.0.0, and access to Morphe's dependencies.

```powershell
.\gradlew.bat buildAndroid --console=plain
```

If the GitHub Packages registry asks for authentication, keep `gpr.user` and `gpr.key` in a personal Gradle configuration outside this repository, or in an environment `settings.gradle.kts` already supports. **Never commit a token.**

<details>
<summary>Testing</summary>

```sh
node --test tests/scheduler.test.cjs
node tests/browser-smoke.cjs
./gradlew :patches:testNativePlan :patches:verifyPatchChoices :patches:buildAndroid
./gradlew :patches:verifyTarget -PtargetApk=/path/to/GreatDay-original.apk
```

</details>

## Releases

Built bundles are published under [Releases](../../releases); `patches-bundle.json` points Morphe at the latest one. Update that file's `download_url` and `version` whenever a new release goes out, and if this repository is ever renamed or moved, update its `source` fields too.

## Documentation

| Document | Covers |
| --- | --- |
| [CHANGELOG.md](CHANGELOG.md) | Version history |
| [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) | Compatibility audit and target fingerprints |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Development guide |
| [docs/DEVICE_TESTS.md](docs/DEVICE_TESTS.md) | Device test checklist |

## Disclaimer

This project is not affiliated with GreatDay's developer or the Morphe project. Use it only on an application you lawfully own, and only in line with the policies and terms that apply to it, including your employer's.

## License

[GNU GPL v3](LICENSE). Notices from the Morphe template are preserved in [NOTICE](NOTICE), including restrictions on using the Morphe name in derivative versions.
