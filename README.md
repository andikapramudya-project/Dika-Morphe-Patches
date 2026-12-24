<h1 align="center">Dika Morphe Patches</h1>

<p align="center">Kumpulan patch berbasis Morphe untuk GreatDay 8.</p>

<p align="center">
  <img alt="Versi" src="https://img.shields.io/badge/versi-0.11.0-d97706?style=flat-square" />
  <img alt="Status" src="https://img.shields.io/badge/status-eksperimental-d97706?style=flat-square" />
  <img alt="Target" src="https://img.shields.io/badge/target-GreatDay%201.79.1-555?style=flat-square" />
  <img alt="Lisensi" src="https://img.shields.io/badge/lisensi-GPL--3.0-2563eb?style=flat-square" />
</p>

<p align="center">
  <a href="#status">Status</a> ·
  <a href="#struktur">Struktur</a> ·
  <a href="#build">Build</a> ·
  <a href="#dokumentasi">Dokumentasi</a> ·
  <a href="#penafian">Penafian</a>
</p>

---

## Ringkasan

Repositori ini memuat kode patch [Morphe](https://github.com/MorpheApp/morphe-patches-template) untuk aplikasi GreatDay 8 (`com.greatday.app`), versi **0.11.0**.

## Cara kerja

- Panel **Jadwal absen** ada di dalam menu profil GreatDay.
- Pada jam jadwal (WITA), alarm Android bekerja walau GreatDay tertutup.
- **Ada koneksi:** hanya notifikasi. Ketuk, lalu tekan tombol absen di halaman GreatDay.
- **Tanpa koneksi:** lokasi dan jam asli direkam di latar belakang. Saat GreatDay dibuka, rekaman dimasukkan ke antrean offline GreatDay lewat fungsi aplikasi itu sendiri.
- Seluruh antrean ditahan sampai tombol **Kirim sekarang** ditekan, juga setelah koneksi kembali.
- Tanggal libur atau cuti dapat dilewati.
- Tidak ada pemalsuan lokasi, waktu, atau status jaringan.

## Status

| Aspek | Keterangan |
| --- | --- |
| Target | APK GreatDay 8 versi 1.79.1 (22725), dicocokkan lewat enam fingerprint |
| Pengujian | Tes Node, tes browser, penerapan patch ke APK acuan, alarm dan perekaman lokasi di emulator Android 16 |
| Belum diuji | Perangkat nyata, pemasukan ke antrean dengan akun GreatDay, dan server GreatDay untuk versi 0.11.0 |

**Perhatian:** patch ini menjawab `OK` pada pemeriksaan tanda tangan `AntiTampering.verify`, karena APK hasil patch ditandatangani ulang dan aplikasi akan berhenti tanpa itu. Pemeriksaan lain tidak diubah.

## Struktur

```text
patches/          Patch Morphe (Kotlin) dan resource JavaScript
native-runtime/   Alarm, notifikasi, dan perekaman lokasi (Java)
tests/            Pengujian JavaScript dan browser
scripts/          Pemeriksaan APK target
docs/             Kompatibilitas, pengembangan, uji perangkat
patches-bundle.json   Metadata bundle untuk Morphe
```

## Build

**Prasyarat:** JDK 21, Android SDK Platform 36 dengan Build Tools 36.0.0, dan akses ke dependensi Morphe.

```powershell
.\gradlew.bat buildAndroid --console=plain
```

Bila registry GitHub Packages meminta autentikasi, simpan `gpr.user` dan `gpr.key` pada konfigurasi Gradle pribadi di luar repositori, atau lewat environment yang didukung `settings.gradle.kts`. **Jangan men-commit token.**

<details>
<summary>Pengujian</summary>

```sh
node --test tests/scheduler.test.cjs
node tests/browser-smoke.cjs
./gradlew :patches:testNativePlan :patches:verifyPatchChoices :patches:buildAndroid
./gradlew :patches:verifyTarget -PtargetApk=/path/to/GreatDay-original.apk
```

</details>

## Rilis

Rilis lokal berada di `releases/`; cocokkan SHA-256 pada `releases/SHA256SUMS.txt`. Folder ini diabaikan Git dan diunggah terpisah melalui GitHub Releases. Sesuaikan metadata sumber dan `patches-bundle.json` bila repositori dipindahkan atau dijadikan sumber Morphe baru.

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [CHANGELOG.md](CHANGELOG.md) | Riwayat perubahan |
| [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) | Audit kompatibilitas dan fingerprint target |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Panduan pengembangan |
| [docs/DEVICE_TESTS.md](docs/DEVICE_TESTS.md) | Checklist uji perangkat |

## Penafian

Proyek ini tidak berafiliasi dengan pengembang GreatDay maupun proyek Morphe. Gunakan hanya pada aplikasi yang Anda miliki secara sah dan sesuai kebijakan serta ketentuan penggunaan yang berlaku, termasuk ketentuan perusahaan Anda.

## Lisensi

[GNU GPL v3](LICENSE). Pemberitahuan dari template Morphe dipertahankan pada [NOTICE](NOTICE), termasuk pembatasan penggunaan nama Morphe pada versi turunan.
