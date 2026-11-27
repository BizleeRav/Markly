/**
 * Markly Bilingual Localization (Indonesian 'id' & English 'en')
 */
(function (global) {
  'use strict';

  const DICT = {
    id: {
      brand_sub: 'Fokus Harian',
      today: 'Hari Ini',
      tomorrow: 'Besok',
      yesterday: 'Kemarin',
      progress: 'Progress',
      done_summary: '{done} / {total} selesai (F {fd}/{ft} • T {td}/{tt})',
      streak_label: 'Streak Rutin',
      streak_days: '{count} Hari',
      overdue_label: 'Tertunda',
      overdue_tasks: '{count} Tugas',
      reminder_label: 'Reminder',
      next_rem_label: 'Pengingat Terdekat',
      no_reminder: 'Tidak ada pengingat',
      seven_days: '7 Hari',
      seven_days_full: '7 Hari Terakhir',
      avg_pct: '{pct}% rata-rata',
      theme_btn: 'Tema',
      settings_btn: 'Atur',
      local_account: 'Akun Lokal',
      offline_device: 'Offline di perangkat ini',
      synced_auto: 'Tersinkron otomatis',
      fixed: 'Fixed',
      fixed_schedule: 'Fixed Schedule',
      temporary: 'Temporary',
      manage: 'Kelola',
      clear: 'Bersihkan',
      upcoming_7d: 'Mendatang (7 hari)',
      stats: 'Statistik',
      progress_date: 'Progress Tanggal Ini',
      tasks_count: '{done} / {total} Tugas',
      split_count: 'Fixed {fd}/{ft} • Temp {td}/{tt}',
      empty_fixed: 'Belum ada rutinitas Fixed hari ini.',
      empty_temp: 'Tidak ada jadwal Temporary di tanggal ini.',
      empty_upcoming: 'Tidak ada jadwal mendatang.',
      empty_all_fixed: 'Belum ada rutinitas Fixed.',
      repeat_daily: 'Harian',
      repeat_weekdays: 'Sen–Jum',
      repeat_weekends: 'Sab–Min',
      repeat_custom: 'Custom',
      priority_high: 'PENTING',
      status_done: 'Selesai',
      status_skipped: 'Dilewati',
      status_paused: 'Dijeda',
      btn_activate: 'Aktifkan',
      btn_pause: 'Jeda',
      btn_edit: 'Edit',
      btn_delete: 'Hapus',
      btn_skip_today: 'Skip hari ini',
      delete_locked_tip: 'Terkunci sampai selesai',
      toast_locked_delete: 'Selesaikan dulu sebelum menghapus.',
      toast_deleted: 'Tugas dihapus.',
      toast_nothing_to_clear: 'Belum ada tugas selesai untuk dibersihkan.',
      toast_cleared: '{count} tugas dibersihkan.',
      toast_updated: 'Tugas diperbarui.',
      toast_added: 'Tugas ditambahkan.',
      toast_done: 'Tugas selesai!',
      toast_snoozed: 'Ditunda {mins} menit.',
      toast_saved: 'Pengaturan disimpan.',
      toast_synced: 'Tersinkron.',
      toast_sync_failed: 'Gagal sync, cek koneksi.',
      toast_signed_out: 'Keluar akun.',
      toast_login_ok: 'Tersambung & tersinkron!',
      toast_login_fail: 'Login gagal.',
      toast_confirm_needed: 'Akun dibuat! Matikan Confirm Email di Supabase atau cek inbox.',
      toast_profile_saved: 'Profil diperbarui.',
      toast_avatar_too_big: 'Gagal memproses foto.',
      toast_import_ok: 'Backup diimpor.',
      toast_import_fail: 'Gagal impor: {err}',
      modal_task_new: 'Tugas Baru',
      modal_task_edit: 'Edit Tugas',
      label_title: 'Judul',
      ph_title: 'Judul tugas',
      label_notes: 'Catatan',
      ph_notes: 'Catatan (opsional)',
      label_priority: 'Prioritas',
      label_reminder: 'Reminder',
      label_schedule: 'Jadwal',
      repeat_opt_daily: 'Setiap Hari',
      repeat_opt_weekdays: 'Senin – Jumat',
      repeat_opt_weekends: 'Sabtu – Minggu',
      repeat_opt_custom: 'Pilih Hari',
      label_date: 'Tanggal',
      label_lock_task: 'Kunci sampai selesai',
      lock_note: 'Terkunci sampai dicentang selesai. Tetap bisa di-reschedule kapan saja.',
      btn_cancel: 'Batal',
      btn_save: 'Simpan',
      btn_close: 'Tutup',
      modal_manage_fixed: 'Kelola Fixed Schedule',
      modal_account_title: 'Profil & Akun',
      edit_profile_title: 'Edit Profil',
      ph_profile_name: 'Nama tampilan',
      btn_change_photo: 'Ganti Foto',
      btn_remove_photo: 'Hapus Foto',
      btn_save_profile: 'Simpan Profil',
      cloud_connect_title: 'Sinkron Laptop & HP',
      quick_login: 'Masuk Cepat: ',
      btn_1tap: '1-Tap',
      ph_email: 'Email Gmail',
      ph_password: 'Password / PIN (min 6)',
      ph_name_opt: 'Nama (opsional)',
      btn_login_sync: 'Masuk & Sinkronkan',
      btn_processing: 'Memproses...',
      cloud_helper: 'Gunakan email yang sama di Laptop & HP agar tugas otomatis sinkron.',
      cloud_connected_msg: 'Terhubung sebagai {email}. Data sinkron otomatis di semua perangkatmu.',
      btn_logout: 'Keluar Akun',
      modal_settings_title: 'Pengaturan',
      sec_language: 'Bahasa & Tampilan',
      label_language: 'Bahasa Aplikasi',
      sec_temp_task: 'Temporary Task',
      label_delete_rule: 'Aturan Hapus',
      opt_strict: 'Terkunci sampai selesai',
      opt_per_task: 'Pilih per tugas',
      opt_unlocked: 'Bebas hapus',
      label_autoclean: 'Auto-bersih tugas yang sudah selesai di hari berikutnya',
      sec_reminders: 'Pengingat',
      label_sound: 'Bunyi alarm saat pengingat aktif',
      label_snooze: 'Durasi Tunda',
      min_5: '5 menit',
      min_10: '10 menit',
      min_15: '15 menit',
      min_30: '30 menit',
      label_boot: 'Buka otomatis saat Windows menyala',
      btn_test_rem: 'Tes Pengingat',
      sec_update_backup: 'Update & Backup',
      btn_check_update: 'Cek Update',
      btn_export: 'Export JSON',
      btn_import: 'Import JSON',
      rem_mark_done: 'Selesai',
      rem_snooze: 'Tunda',
      rem_dismiss: 'Tutup',
      update_avail_default: 'Update baru tersedia',
      btn_update: 'Update',
      btn_later: 'Nanti',
      m_pill_overdue: '{count} tertunda',
      day_names: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
      month_names: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
    },
    en: {
      brand_sub: 'Daily Focus',
      today: 'Today',
      tomorrow: 'Tomorrow',
      yesterday: 'Yesterday',
      progress: 'Progress',
      done_summary: '{done} / {total} done (F {fd}/{ft} • T {td}/{tt})',
      streak_label: 'Habit Streak',
      streak_days: '{count} Days',
      overdue_label: 'Overdue',
      overdue_tasks: '{count} Tasks',
      reminder_label: 'Reminder',
      next_rem_label: 'Next Reminder',
      no_reminder: 'No active reminder',
      seven_days: '7 Days',
      seven_days_full: 'Last 7 Days',
      avg_pct: '{pct}% avg',
      theme_btn: 'Theme',
      settings_btn: 'Settings',
      local_account: 'Local Account',
      offline_device: 'Offline on this device',
      synced_auto: 'Auto-synced',
      fixed: 'Fixed',
      fixed_schedule: 'Fixed Schedule',
      temporary: 'Temporary',
      manage: 'Manage',
      clear: 'Clear',
      upcoming_7d: 'Upcoming (7 days)',
      stats: 'Stats',
      progress_date: 'Daily Progress',
      tasks_count: '{done} / {total} Tasks',
      split_count: 'Fixed {fd}/{ft} • Temp {td}/{tt}',
      empty_fixed: 'No Fixed routines scheduled for today.',
      empty_temp: 'No Temporary tasks for this date.',
      empty_upcoming: 'No upcoming tasks.',
      empty_all_fixed: 'No Fixed routines yet.',
      repeat_daily: 'Daily',
      repeat_weekdays: 'Mon–Fri',
      repeat_weekends: 'Sat–Sun',
      repeat_custom: 'Custom',
      priority_high: 'HIGH',
      status_done: 'Done',
      status_skipped: 'Skipped',
      status_paused: 'Paused',
      btn_activate: 'Resume',
      btn_pause: 'Pause',
      btn_edit: 'Edit',
      btn_delete: 'Delete',
      btn_skip_today: 'Skip today',
      delete_locked_tip: 'Locked until completed',
      toast_locked_delete: 'Complete this task first before deleting.',
      toast_deleted: 'Task deleted.',
      toast_nothing_to_clear: 'No completed tasks to clear.',
      toast_cleared: '{count} tasks cleared.',
      toast_updated: 'Task updated.',
      toast_added: 'Task added.',
      toast_done: 'Task completed!',
      toast_snoozed: 'Snoozed for {mins} min.',
      toast_saved: 'Settings saved.',
      toast_synced: 'Synced.',
      toast_sync_failed: 'Sync failed, check connection.',
      toast_signed_out: 'Signed out.',
      toast_login_ok: 'Connected & synced!',
      toast_login_fail: 'Sign in failed.',
      toast_confirm_needed: 'Account created! Disable Confirm Email in Supabase or check inbox.',
      toast_profile_saved: 'Profile updated.',
      toast_avatar_too_big: 'Could not process image.',
      toast_import_ok: 'Backup imported.',
      toast_import_fail: 'Import failed: {err}',
      modal_task_new: 'New Task',
      modal_task_edit: 'Edit Task',
      label_title: 'Title',
      ph_title: 'Task title',
      label_notes: 'Notes',
      ph_notes: 'Notes (optional)',
      label_priority: 'Priority',
      label_reminder: 'Reminder',
      label_schedule: 'Schedule',
      repeat_opt_daily: 'Every Day',
      repeat_opt_weekdays: 'Mon – Fri',
      repeat_opt_weekends: 'Sat – Sun',
      repeat_opt_custom: 'Custom Days',
      label_date: 'Date',
      label_lock_task: 'Lock delete until done',
      lock_note: 'Locked until marked Done. You can reschedule anytime.',
      btn_cancel: 'Cancel',
      btn_save: 'Save',
      btn_close: 'Close',
      modal_manage_fixed: 'Manage Fixed Schedule',
      modal_account_title: 'Profile & Account',
      edit_profile_title: 'Edit Profile',
      ph_profile_name: 'Display name',
      btn_change_photo: 'Change Photo',
      btn_remove_photo: 'Remove',
      btn_save_profile: 'Save Profile',
      cloud_connect_title: 'Sync Laptop & Phone',
      quick_login: 'Quick Sign-In: ',
      btn_1tap: '1-Tap',
      ph_email: 'Gmail address',
      ph_password: 'Password / PIN (min 6)',
      ph_name_opt: 'Name (optional)',
      btn_login_sync: 'Sign In & Sync',
      btn_processing: 'Connecting...',
      cloud_helper: 'Use the same email on Laptop & Phone to auto-sync tasks.',
      cloud_connected_msg: 'Connected as {email}. Tasks sync automatically across your devices.',
      btn_logout: 'Sign Out',
      modal_settings_title: 'Settings',
      sec_language: 'Language & Appearance',
      label_language: 'App Language',
      sec_temp_task: 'Temporary Task',
      label_delete_rule: 'Delete Rule',
      opt_strict: 'Lock until completed',
      opt_per_task: 'Choose per task',
      opt_unlocked: 'Always unlocked',
      label_autoclean: 'Auto-clean completed tasks the next day',
      sec_reminders: 'Reminders',
      label_sound: 'Play sound on reminder',
      label_snooze: 'Snooze Duration',
      min_5: '5 minutes',
      min_10: '10 minutes',
      min_15: '15 minutes',
      min_30: '30 minutes',
      label_boot: 'Launch when Windows starts',
      btn_test_rem: 'Test Reminder',
      sec_update_backup: 'Updates & Backup',
      btn_check_update: 'Check Update',
      btn_export: 'Export JSON',
      btn_import: 'Import JSON',
      rem_mark_done: 'Done',
      rem_snooze: 'Snooze',
      rem_dismiss: 'Dismiss',
      update_avail_default: 'New update available',
      btn_update: 'Update',
      btn_later: 'Later',
      m_pill_overdue: '{count} overdue',
      day_names: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      month_names: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    }
  };

  let currentLang = 'id';

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'id';
    if (global.document && global.document.documentElement) {
      global.document.documentElement.setAttribute('lang', currentLang);
    }
  }

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    const pack = DICT[currentLang] || DICT.id;
    let val = pack[key] !== undefined ? pack[key] : (DICT.id[key] !== undefined ? DICT.id[key] : key);
    if (typeof val === 'string' && vars) {
      for (const [k, v] of Object.entries(vars)) {
        val = val.replace(new RegExp('\\{' + k + '\\}', 'g'), String(v));
      }
    }
    return val;
  }

  function getDayNames() {
    return (DICT[currentLang] || DICT.id).day_names;
  }

  function getMonthNames() {
    return (DICT[currentLang] || DICT.id).month_names;
  }

  function applyDomTranslations(root) {
    const scope = root || global.document;
    if (!scope) return;
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });
  }

  global.MarklyI18n = {
    setLang,
    getLang,
    t,
    getDayNames,
    getMonthNames,
    applyDomTranslations
  };
})(window);

