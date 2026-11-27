# Markly

**Markly** adalah aplikasi To-Do List + Dashboard + Reminder untuk **Laptop (Windows)** dan **HP (Android)** tanpa website (100% aplikasi native offline-first).

## Fitur Utama
- **Single-Screen Dashboard + To-Do List**: Ringkasan progress harian, streak rutinitas Fixed, tugas Temporary tertunda (*Overdue*), pengingat terdekat, dan grafik konsistensi 7 hari langsung di satu layar.
- **Fixed Schedule (Rutin)**: Jadwal berulang (`Setiap Hari`, `Hari Kerja`, `Akhir Pekan`, atau `Pilih Hari`). Otomatis reset tiap hari baru tanpa menghapus histori dashboard/streak.
- **Temporary Scheduled ("Completion Lock")**: Tugas terjadwal di tanggal tertentu yang **tombol hapusnya terkunci** sampai ditandai **"Sudah dikerjakan"** (bisa di-edit/reschedule kapan saja, dan otomatis *carry-over* jika tertunda). Mode kunci dapat dikustomisasi di **Pengaturan**.
- **Reminder Lintas Perangkat**:
  - **Windows**: Berjalan di latar belakang lewat **System Tray**, notifikasi native Windows + suara alarm.
  - **Android**: Menggunakan **AlarmManager** native dengan tombol cepat **Sudah Dikerjakan** & **Tunda 15m** langsung di notifikasi.
- **Multi-User & Real-Time Cloud Sync**:
  - Mendukung **Profil Lokal Multi-User** (offline) dan **Cloud Account** via **Supabase** (Auth + RLS + Realtime Sync antar Laptop & HP).
- **Dark Mode Default + Light Mode Toggle**.
- **Auto-Update Aplikasi**: Melalui **GitHub Releases** untuk Windows (`.exe`) dan Android (`.apk`).

## Perintah Penting
- Jalankan di Laptop (Dev): `npm start`
- Build Installer Windows (`.exe`): `npm run build:win`
- Build APK Android (`.apk`): `npm run build:apk`

## Setup Cloud Sync (Opsional untuk Sync Laptop ↔ HP)
1. Buat proyek gratis di [Supabase](https://supabase.com).
2. Jalankan SQL di [supabase/schema.sql](supabase/schema.sql) pada **SQL Editor** Supabase.
3. Buka **Pengaturan → Konfigurasi Cloud Sync** di Markly, lalu masukkan **Supabase Project URL** dan **Anon Key** (atau isi permanen di `app/js/config.js`).

## Setup Auto-Update (GitHub Releases)
1. Ganti `YOUR_GITHUB_USER/markly` di `package.json` dan `app/js/config.js` dengan repositori GitHub milikmu.
2. Push tag versi baru (contoh `git tag v1.0.1 && git push origin v1.0.1`), maka GitHub Actions (`.github/workflows/release.yml`) otomatis membangun `.exe` & `.apk` dan merilisnya.

