# Pengembangan

Prasyarat: Node.js, Python, Java 21, Android SDK, akses GitHub Packages Morphe (di konfigurasi Gradle pribadi), dan Playwright untuk tes browser.

    node --test tests/scheduler.test.cjs
    node tests/browser-smoke.cjs
    python scripts/check_target.py /path/to/GreatDay-original.apk
    ./gradlew :patches:testNativePlan :patches:verifyPatchChoices :patches:buildAndroid
    ./gradlew :patches:verifyTarget -PtargetApk=/path/to/GreatDay-original.apk

Output bundle ada di `patches/build/libs/`. Riwayat build uji sebelumnya tercatat di [CHANGELOG](../CHANGELOG.md).
