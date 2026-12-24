# Checklist perangkat 0.11.1

Sudah lulus di emulator Android 16: perekaman dengan aplikasi mati dan tanpa internet, notifikasi saja saat online, dan perekaman setelah reboot. Belum ada yang diuji di perangkat nyata.

1. **Sebelum menekan Kirim**, hapus catatan sisa build uji dari daftar offline GreatDay.
2. Tekan **Izinkan** di halaman Jadwal absen sampai peringatan hilang (lokasi presisi, lokasi sepanjang waktu, notifikasi, Alarm & pengingat, GPS).
3. Poco/Xiaomi: aktifkan Autostart dan Battery saver: No restrictions.
4. Mode pesawat (GPS tetap aktif), tutup aplikasi, tunggu jadwal: muncul notifikasi "direkam".
5. Buka GreatDay: catatan masuk daftar offline dengan jam yang sama, dan tetap tertahan sampai Kirim.
6. Periksa di server bahwa jam dan lokasi yang diterima benar.
7. Online: hanya notifikasi; tombol absen GreatDay mengirim.
8. Doze semalaman, restart, dan tanggal libur.
