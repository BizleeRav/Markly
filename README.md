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
