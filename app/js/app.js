/**
 * Markly Main UI Controller
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  const Sync = global.MarklySync;
  const Reminders = global.MarklyReminders;
  const Updater = global.MarklyUpdater;

  let selectedDate = S.toLocalDateStr(new Date());
  let editingCustomDays = [1, 2, 3, 4, 5];
  let upcomingExpanded = false;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message, variant) {
    const container = $('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (variant ? ' ' + variant : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    const iconSun = $('iconSun');
    const iconMoon = $('iconMoon');
    if (iconSun && iconMoon) {
      iconSun.classList.toggle('hidden', t !== 'dark');
      iconMoon.classList.toggle('hidden', t === 'dark');
    }
  }

  function getRepeatLabel(task) {
    const rule = task.repeat_rule || 'daily';
    if (rule === 'daily') return 'Setiap Hari';
    if (rule === 'weekdays') return 'Sen – Jum';
    if (rule === 'weekends') return 'Sab – Min';
    const dayMap = { 1: 'Sen', 2: 'Sel', 3: 'Rab', 4: 'Kam', 5: 'Jum', 6: 'Sab', 0: 'Min' };
    const order = [1, 2, 3, 4, 5, 6, 0];
    const active = order.filter((d) => (task.days_of_week || []).includes(d)).map((d) => dayMap[d]);
    return active.length ? active.join(', ') : 'Custom';
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function commitStoreAndRefresh(store, opts) {
    S.saveStore(store);
    Reminders.syncNativeAlarms(store);
    renderAll();
    if (Sync.isCloudSignedIn() && (!opts || !opts.skipSync)) {
      Sync.syncNow({ silent: true, skipCallback: true });
    }
  }

  function renderDashboard(store) {
    const today = S.toLocalDateStr(new Date());
    $('selectedDateHeading').textContent = S.formatFriendlyDate(selectedDate);
    $('datePicker').value = selectedDate;

    // Week strip centered around selectedDate (-2 .. +4)
    const strip = $('weekStrip');
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    strip.innerHTML = '';
    for (let offset = -2; offset <= 4; offset++) {
      const dStr = S.addDays(selectedDate, offset);
      const dObj = S.parseLocalDate(dStr);
      const sum = S.getDaySummary(store, dStr);
      const overdueCount = dStr === today ? S.getOverdueTemporaryTasks(store, today).length : 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'week-day-btn' + (dStr === selectedDate ? ' active' : '') + (dStr === today ? ' is-today' : '');
      btn.innerHTML =
        '<span class="wd-name">' + dayNames[dObj.getDay()] + '</span>' +
        '<span class="wd-num">' + dObj.getDate() + '</span>' +
        '<span class="wd-dots">' +
        (sum.total > 0 && sum.done < sum.total ? '<span class="wd-dot pending"></span>' : '') +
        (sum.total > 0 && sum.done === sum.total ? '<span class="wd-dot done"></span>' : '') +
        (overdueCount > 0 ? '<span class="wd-dot overdue"></span>' : '') +
        '</span>';
      btn.addEventListener('click', () => {
        selectedDate = dStr;
        renderAll();
      });
      strip.appendChild(btn);
    }

    // Progress Ring
    const summary = S.getDaySummary(store, selectedDate);
    const circumference = 2 * Math.PI * 33;
    const offsetPx = circumference - (summary.percent / 100) * circumference;
    $('progressRingFill').style.strokeDashoffset = String(offsetPx);
    $('progressPercentText').textContent = summary.percent + '%';
    $('progressCountText').textContent = summary.done + ' / ' + summary.total + ' Tugas';
    $('progressSplitText').textContent =
      'Fixed ' + summary.fixedDone + '/' + summary.fixedTotal + ' • Temp ' + summary.tempDone + '/' + summary.tempTotal;

    // Streak
    const streak = S.calculateFixedStreak(store, today);
    $('streakValue').textContent = streak + ' Hari';
    $('streakSub').textContent = streak > 0 ? 'Pertahankan konsistensimu!' : 'Selesaikan Fixed hari ini';

    // Overdue Temporary
    const overdue = S.getOverdueTemporaryTasks(store, today);
    $('overdueValue').textContent = overdue.length + ' Tugas';
    $('overdueSub').textContent = overdue.length > 0 ? 'Klik untuk selesaikan' : 'Semua jadwal aman terkendali';

    // 7-day Mini Chart
    const weekly = S.getWeeklyConsistency(store, today);
    const chartEl = $('miniChart');
    chartEl.innerHTML = '';
    let sumPct = 0;
    let activeDays = 0;
    weekly.forEach((day) => {
      if (day.total > 0) {
        sumPct += day.percent;
        activeDays++;
      }
      const col = document.createElement('div');
      col.className = 'chart-col';
      col.title = day.date + ': ' + day.percent + '%';
      col.innerHTML =
        '<div class="chart-bar-wrap"><div class="chart-bar" style="height:' + day.percent + '%"></div></div>' +
        '<span class="chart-day">' + day.label + '</span>';
      chartEl.appendChild(col);
    });
    const avg = activeDays > 0 ? Math.round(sumPct / activeDays) : 0;
    $('weeklyAvgText').textContent = avg + '% rata-rata';
  }

  function updateNextReminderDisplay(nextItem) {
    const valEl = $('nextReminderValue');
    const subEl = $('nextReminderSub');
    if (!valEl || !subEl) return;
    if (!nextItem) {
      valEl.textContent = '--:--';
      subEl.textContent = 'Tidak ada pengingat aktif';
      return;
    }
    valEl.textContent = nextItem.timeStr;
    subEl.textContent = S.formatShortDate(nextItem.dateStr) + ' • ' + nextItem.task.title;
  }

  function buildTaskCard(task, opts) {
    const store = opts.store;
    const isFixed = task.category === 'fixed';
    const isDone = opts.isDone;
    const isSkipped = opts.isSkipped;
    const isOverdue = Boolean(opts.isOverdue);
    const lockAllowed = isFixed || S.canDeleteTemporaryTask(task, store.settings);

    const card = document.createElement('div');
    card.className =
      'task-card' +
      (isDone || isSkipped ? ' is-done' : '') +
      (isOverdue ? ' is-overdue' : '');

    const prioClass = task.priority === 'high' ? 'prio-high' : task.priority === 'medium' ? 'prio-medium' : '';
    const prioChip = task.priority && task.priority !== 'low' ? '<span class="chip ' + prioClass + '">' + task.priority.toUpperCase() + '</span>' : '';
    const remChip = task.reminder_enabled && task.reminder_time ? '<span class="chip reminder">⏰ ' + escapeHtml(task.reminder_time) + '</span>' : '';
    const scheduleChip = isFixed
      ? '<span class="chip">↻ ' + escapeHtml(getRepeatLabel(task)) + '</span>'
      : '<span class="chip ' + (isOverdue ? 'overdue' : '') + '">' + (isOverdue ? 'Tertunda • ' : '📅 ') + escapeHtml(S.formatShortDate(task.scheduled_date)) + '</span>';

    const statusChip = isDone
      ? '<span class="chip done-tag">Sudah dikerjakan</span>'
      : isSkipped
        ? '<span class="chip">Dilewati hari ini</span>'
        : !isFixed && !lockAllowed
          ? '<span class="chip lock-chip">🔒 Terkunci sampai selesai</span>'
          : '';

    card.innerHTML =
      '<button type="button" class="task-check" title="Tandai selesai">' + (isDone ? '✓' : isSkipped ? '–' : '') + '</button>' +
      '<div class="task-body">' +
      '  <div class="task-title">' + escapeHtml(task.title) + '</div>' +
      (task.notes ? '<div class="task-notes">' + escapeHtml(task.notes) + '</div>' : '') +
      '  <div class="task-meta">' + scheduleChip + remChip + prioChip + statusChip + '</div>' +
      '</div>' +
      '<div class="task-actions">' +
      (isFixed ? '<button type="button" class="task-act-btn btn-skip" title="Skip hari ini">⏭</button>' : '') +
      '<button type="button" class="task-act-btn btn-edit" title="' + (isFixed ? 'Edit rutinitas' : 'Edit / Reschedule') + '">✎</button>' +
      '<button type="button" class="task-act-btn ' + (lockAllowed ? 'delete-unlocked' : 'delete-locked') + '" title="' + (lockAllowed ? 'Hapus tugas' : 'Terkunci: selesaikan dulu untuk menghapus') + '">' + (lockAllowed ? '🗑' : '🔒') + '</button>' +
      '</div>';

    // Check toggle
    card.querySelector('.task-check').addEventListener('click', () => {
      const freshStore = S.loadStore();
      if (isFixed) {
        S.toggleFixedStatus(freshStore, task.id, selectedDate, 'done', Sync.isCloudSignedIn());
      } else {
        S.toggleTemporaryDone(freshStore, task.id, Sync.isCloudSignedIn());
      }
      Reminders.cancelTaskSnooze(task.id);
      commitStoreAndRefresh(freshStore);
    });

    // Skip today (Fixed only)
    const skipBtn = card.querySelector('.btn-skip');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => {
        const freshStore = S.loadStore();
        S.toggleFixedStatus(freshStore, task.id, selectedDate, 'skipped', Sync.isCloudSignedIn());
        Reminders.cancelTaskSnooze(task.id);
        commitStoreAndRefresh(freshStore);
      });
    }

    // Edit / Reschedule
    card.querySelector('.btn-edit').addEventListener('click', () => {
      openTaskModal(task.category, task);
    });

    // Delete (enforces temporary lock rule!)
    card.querySelector('.delete-unlocked, .delete-locked').addEventListener('click', () => {
      const freshStore = S.loadStore();
      const res = S.deleteTask(freshStore, task.id, Sync.isCloudSignedIn());
      if (!res.ok && res.reason === 'locked_until_done') {
        showToast('Terkunci! Tandai "Sudah dikerjakan" dulu sebelum menghapus.', 'warn');
        return;
      }
      if (res.ok) {
        Reminders.cancelTaskSnooze(task.id);
        commitStoreAndRefresh(freshStore);
        showToast('Tugas dihapus.', 'success');
      }
    });

    return card;
  }

  function renderLists(store) {
    const today = S.toLocalDateStr(new Date());

    // 1. Fixed List
    const fixedTasks = S.getFixedTasksForDate(store, selectedDate, selectedDate >= today);
    $('fixedCountPill').textContent = String(fixedTasks.length);
    const fixedList = $('fixedList');
    fixedList.innerHTML = '';

    if (fixedTasks.length === 0) {
      fixedList.innerHTML = '<div class="empty-state">Tidak ada jadwal Fixed untuk tanggal ini. Klik <strong>+ Fixed</strong> untuk membuat rutinitas harianmu.</div>';
    } else {
      fixedTasks.forEach((task) => {
        const log = S.getFixedLog(store, task.id, selectedDate);
        fixedList.appendChild(
          buildTaskCard(task, {
            store: store,
            isDone: Boolean(log && log.status === 'done'),
            isSkipped: Boolean(log && log.status === 'skipped')
          })
        );
      });
    }

    // 2. Temporary List Policy Note
    const mode = store.settings.temporary_lock_mode;
    $('tempLockPolicyNote').textContent =
      mode === 'strict'
        ? 'Terkunci sampai status "Sudah dikerjakan" • bisa reschedule kapan saja'
        : mode === 'per_task'
          ? 'Mode custom per tugas • tugas terkunci hanya bisa dihapus setelah selesai'
          : 'Mode bebas • tugas dapat dihapus kapan saja';

    // 3. Overdue Carry-Over (shown when viewing today or earlier/future? Always show when viewing today so user never forgets!)
    const overdue = S.getOverdueTemporaryTasks(store, today);
    const overdueSec = $('overdueSection');
    const overdueList = $('overdueList');
    overdueList.innerHTML = '';
    if (selectedDate === today && overdue.length > 0) {
      overdueSec.classList.remove('hidden');
      $('overduePill').textContent = String(overdue.length);
      overdue.forEach((t) => {
        overdueList.appendChild(buildTaskCard(t, { store: store, isDone: false, isOverdue: true }));
      });
    } else {
      overdueSec.classList.add('hidden');
    }

    // 4. Temporary for Selected Date
    const tempTasks = S.getTemporaryTasksForDate(store, selectedDate);
    $('tempCountPill').textContent = String(tempTasks.length);
    const tempList = $('tempList');
    tempList.innerHTML = '';

    if (tempTasks.length === 0) {
      tempList.innerHTML = '<div class="empty-state">Belum ada tugas Temporary di tanggal ini. Klik <strong>+ Temporary</strong> untuk menjadwalkan.</div>';
    } else {
      tempTasks.forEach((t) => {
        tempList.appendChild(
          buildTaskCard(t, {
            store: store,
            isDone: Boolean(t.is_done),
            isOverdue: !t.is_done && t.scheduled_date < today
          })
        );
      });
    }

    // 5. Upcoming 7 Days Preview
    const upcoming = S.getUpcomingTemporaryTasks(store, selectedDate, 7);
    $('upcomingCountPill').textContent = String(upcoming.length);
    const upcomingList = $('upcomingList');
    upcomingList.innerHTML = '';
    upcomingList.classList.toggle('hidden', !upcomingExpanded);
    if (upcoming.length === 0) {
      upcomingList.innerHTML = '<div class="empty-state">Tidak ada jadwal mendatang dalam 7 hari ke depan.</div>';
    } else {
      upcoming.forEach((t) => {
        upcomingList.appendChild(buildTaskCard(t, { store: store, isDone: Boolean(t.is_done) }));
      });
    }
  }

  function renderAllFixedManageModal() {
    const store = S.loadStore();
    const listEl = $('allFixedList');
    listEl.innerHTML = '';
    const allFixed = S.getActiveTasks(store).filter((t) => t.category === 'fixed');
    if (allFixed.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Belum ada rutinitas Fixed sama sekali.</div>';
      return;
    }
    allFixed.forEach((task) => {
      const card = document.createElement('div');
      card.className = 'task-card' + (task.is_paused ? ' is-done' : '');
      card.innerHTML =
        '<div class="task-body">' +
        '  <div class="task-title">' + escapeHtml(task.title) + (task.is_paused ? ' <span class="chip">Dijeda</span>' : '') + '</div>' +
        '  <div class="task-meta"><span class="chip">↻ ' + escapeHtml(getRepeatLabel(task)) + '</span>' +
        (task.reminder_enabled && task.reminder_time ? '<span class="chip reminder">⏰ ' + escapeHtml(task.reminder_time) + '</span>' : '') +
        '  </div>' +
        '</div>' +
        '<div class="task-actions">' +
        '  <button type="button" class="btn btn-soft btn-xs btn-pause">' + (task.is_paused ? 'Aktifkan' : 'Jeda') + '</button>' +
        '  <button type="button" class="task-act-btn btn-edit-f" title="Edit">✎</button>' +
        '  <button type="button" class="task-act-btn delete-unlocked btn-del-f" title="Hapus">🗑</button>' +
        '</div>';

      card.querySelector('.btn-pause').addEventListener('click', () => {
        const fresh = S.loadStore();
        S.upsertTask(fresh, { id: task.id, is_paused: !task.is_paused }, Sync.isCloudSignedIn());
        commitStoreAndRefresh(fresh);
        renderAllFixedManageModal();
      });
      card.querySelector('.btn-edit-f').addEventListener('click', () => {
        closeModal('manageFixedModal');
        openTaskModal('fixed', task);
      });
      card.querySelector('.btn-del-f').addEventListener('click', () => {
        const fresh = S.loadStore();
        S.deleteTask(fresh, task.id, Sync.isCloudSignedIn());
        commitStoreAndRefresh(fresh);
        renderAllFixedManageModal();
      });
      listEl.appendChild(card);
    });
  }

  function renderAccountModal() {
    const activeKey = S.getActiveAccountKey();
    const profiles = S.getProfiles();
    const isCloud = Sync.isCloudSignedIn();
    const user = Sync.getCurrentUser();

    if (isCloud && user) {
      $('accModeTitle').textContent = user.email;
      $('accModeSub').textContent = 'Cloud Sync aktif — data terisolasi & tersinkron real-time';
      $('btnForceSync').classList.remove('hidden');
    } else {
      const p = profiles.find((x) => x.id === activeKey) || profiles[0];
      $('accModeTitle').textContent = 'Profil Lokal: ' + (p ? p.name : 'Personal');
      $('accModeSub').textContent = 'Data offline di perangkat ini (terpisah per profil)';
      $('btnForceSync').classList.add('hidden');
    }

    const chipsWrap = $('localProfilesList');
    chipsWrap.innerHTML = '';
    profiles.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'profile-chip' + (!isCloud && activeKey === p.id ? ' active' : '');
      btn.textContent = p.name;
      btn.addEventListener('click', async () => {
        if (Sync.isCloudSignedIn()) {
          await Sync.signOut();
        }
        S.setActiveAccountKey(p.id);
        Reminders.resetAccountReminders();
        renderAll();
        renderAccountModal();
        showToast('Pindah ke profil "' + p.name + '"', 'success');
      });
      chipsWrap.appendChild(btn);
    });

    const configured = Sync.isConfigured();
    $('cloudNotConfiguredBox').classList.toggle('hidden', configured);
    $('cloudSignedOutBox').classList.toggle('hidden', !configured || isCloud);
    $('cloudSignedInBox').classList.toggle('hidden', !configured || !isCloud);
    if (isCloud && user) {
      $('cloudUserEmail').textContent = user.email;
    }
  }

  function updateAccountHeaderPill(syncState) {
    const dot = $('syncDot');
    const label = $('accountLabel');
    if (!dot || !label) return;

    if (Sync.isCloudSignedIn()) {
      const u = Sync.getCurrentUser();
      label.textContent = u && u.email ? u.email.split('@')[0] : 'Cloud Sync';
      dot.className = 'status-dot ' + (syncState && syncState.status ? syncState.status : 'synced');
    } else {
      const activeKey = S.getActiveAccountKey();
      const p = S.getProfiles().find((x) => x.id === activeKey);
      label.textContent = p ? p.name : 'Personal';
      dot.className = 'status-dot local';
    }
  }

  function setTaskModalCategory(cat) {
    const isFixed = cat === 'fixed';
    $('taskCategoryInput').value = isFixed ? 'fixed' : 'temporary';
    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-cat') === (isFixed ? 'fixed' : 'temporary'));
    });
    $('fixedFields').classList.toggle('hidden', !isFixed);
    $('temporaryFields').classList.toggle('hidden', isFixed);
    $('taskScheduledDate').required = !isFixed;
  }

  function syncCustomDayChips() {
    document.querySelectorAll('#customDaysWrap .day-chip').forEach((btn) => {
      const d = Number(btn.getAttribute('data-day'));
      btn.classList.toggle('active', editingCustomDays.includes(d));
    });
  }

  function openTaskModal(defaultCategory, existingTask) {
    const store = S.loadStore();
    const isEdit = Boolean(existingTask);
    $('taskModalTitle').textContent = isEdit ? 'Edit / Reschedule Tugas' : 'Tambah Tugas Baru';
    $('taskIdInput').value = isEdit ? existingTask.id : '';
    $('taskTitleInput').value = isEdit ? existingTask.title : '';
    $('taskNotesInput').value = isEdit ? existingTask.notes || '' : '';
    $('taskPriorityInput').value = isEdit ? existingTask.priority || 'medium' : 'medium';

    const remOn = isEdit ? Boolean(existingTask.reminder_enabled) : false;
    $('taskReminderEnabled').checked = remOn;
    $('taskReminderTime').disabled = !remOn;
    $('taskReminderTime').value = isEdit && existingTask.reminder_time ? existingTask.reminder_time : '09:00';

    const cat = isEdit ? existingTask.category : (defaultCategory || 'temporary');
    setTaskModalCategory(cat);

    // Disable switching category when editing an existing task
    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => {
      btn.disabled = isEdit;
    });

    $('taskRepeatRule').value = isEdit ? existingTask.repeat_rule || 'daily' : 'daily';
    editingCustomDays = isEdit && Array.isArray(existingTask.days_of_week) ? existingTask.days_of_week.slice() : [1, 2, 3, 4, 5];
    $('customDaysWrap').classList.toggle('hidden', $('taskRepeatRule').value !== 'custom');
    syncCustomDayChips();

    $('taskScheduledDate').value = isEdit && existingTask.scheduled_date ? existingTask.scheduled_date : selectedDate;

    const lockMode = store.settings.temporary_lock_mode;
    $('perTaskLockRow').classList.toggle('hidden', lockMode !== 'per_task');
    $('strictLockInfo').classList.toggle('hidden', lockMode === 'unlocked');
    $('taskLockUntilDone').checked = isEdit ? Boolean(existingTask.lock_until_done) : true;

    openModal('taskModal');
    setTimeout(() => $('taskTitleInput').focus(), 40);
  }

  function openSettingsModal() {
    const store = S.loadStore();
    const creds = S.getCloudCreds();
    $('settingTempLockMode').value = store.settings.temporary_lock_mode;
    $('settingAutoCleanDone').checked = Boolean(store.settings.auto_clean_done_temporary);
    $('settingSoundEnabled').checked = Boolean(store.settings.sound_enabled);
    $('settingSnoozeMinutes').value = String(store.settings.snooze_minutes || 15);
    $('settingLaunchOnBoot').checked = Boolean(store.settings.launch_on_boot);
    $('settingSupabaseUrl').value = creds.supabaseUrl;
    $('settingSupabaseKey').value = creds.supabaseAnonKey;
    $('settingGithubRepo').value = creds.githubRepo;
    $('currentVersionInfo').textContent = 'Versi terpasang: v' + Updater.getInstalledVersion();
    $('desktopStartupRow').classList.toggle('hidden', !global.electronAPI);
    openModal('settingsModal');
  }

  function renderAll() {
    const store = S.loadStore();
    applyTheme(store.settings.theme);
    renderDashboard(store);
    renderLists(store);
    updateAccountHeaderPill();
  }

  function bindEvents() {
    // Electron titlebar controls
    if (global.electronAPI) {
      $('desktopTitlebar').classList.remove('hidden');
      $('titlebarVersion').textContent = 'v' + Updater.getInstalledVersion();
      $('btnWinMin').addEventListener('click', () => global.electronAPI.minimizeWindow());
      $('btnWinMax').addEventListener('click', () => global.electronAPI.maximizeWindow());
      $('btnWinClose').addEventListener('click', () => global.electronAPI.closeWindow());
    }

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close')));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // Theme toggle
    $('btnThemeToggle').addEventListener('click', () => {
      const store = S.loadStore();
      store.settings.theme = store.settings.theme === 'dark' ? 'light' : 'dark';
      if (Sync.isCloudSignedIn()) S.queueOutbox(store, { type: 'upsert_settings' });
      commitStoreAndRefresh(store);
    });

    // Date navigation
    $('btnPrevDay').addEventListener('click', () => {
      selectedDate = S.addDays(selectedDate, -1);
      renderAll();
    });
    $('btnNextDay').addEventListener('click', () => {
      selectedDate = S.addDays(selectedDate, 1);
      renderAll();
    });
    $('btnToday').addEventListener('click', () => {
      selectedDate = S.toLocalDateStr(new Date());
      renderAll();
    });
    $('datePicker').addEventListener('change', (e) => {
      if (e.target.value) {
        selectedDate = e.target.value;
        renderAll();
      }
    });

    // Mobile tabs
    document.querySelectorAll('.mobile-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.mobile-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        document.querySelector('.lists-grid').setAttribute('data-active-tab', tab.getAttribute('data-tab'));
      });
    });

    // Overdue stat card scroll
    $('cardOverdueStat').addEventListener('click', () => {
      selectedDate = S.toLocalDateStr(new Date());
      renderAll();
      const sec = $('overdueSection');
      if (sec && !sec.classList.contains('hidden')) {
        sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    // Add task buttons
    $('btnAddFixed').addEventListener('click', () => openTaskModal('fixed'));
    $('btnAddTemp').addEventListener('click', () => openTaskModal('temporary'));

    // Manage fixed modal
    $('btnManageFixed').addEventListener('click', () => {
      renderAllFixedManageModal();
      openModal('manageFixedModal');
    });

    // Clear done temporary
    $('btnClearDoneTemp').addEventListener('click', () => {
      const store = S.loadStore();
      const removed = S.clearDoneTemporaryTasks(store, null, Sync.isCloudSignedIn());
      if (removed === 0) {
        showToast('Tidak ada tugas Temporary yang berstatus "Sudah dikerjakan".', 'warn');
        return;
      }
      commitStoreAndRefresh(store);
      showToast(removed + ' tugas selesai dibersihkan.', 'success');
    });

    // Toggle upcoming
    $('btnToggleUpcoming').addEventListener('click', () => {
      upcomingExpanded = !upcomingExpanded;
      $('upcomingList').classList.toggle('hidden', !upcomingExpanded);
    });

    // Task Modal internals
    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!btn.disabled) setTaskModalCategory(btn.getAttribute('data-cat'));
      });
    });

    $('taskReminderEnabled').addEventListener('change', (e) => {
      $('taskReminderTime').disabled = !e.target.checked;
    });

    $('taskRepeatRule').addEventListener('change', (e) => {
      $('customDaysWrap').classList.toggle('hidden', e.target.value !== 'custom');
    });

    document.querySelectorAll('#customDaysWrap .day-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const d = Number(chip.getAttribute('data-day'));
        if (editingCustomDays.includes(d)) {
          if (editingCustomDays.length > 1) {
            editingCustomDays = editingCustomDays.filter((x) => x !== d);
          }
        } else {
          editingCustomDays.push(d);
        }
        syncCustomDayChips();
      });
    });

    $('taskForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const store = S.loadStore();
      const id = $('taskIdInput').value || undefined;
      const category = $('taskCategoryInput').value;
      const reminderOn = $('taskReminderEnabled').checked;

      const payload = {
        id: id,
        category: category,
        title: $('taskTitleInput').value.trim(),
        notes: $('taskNotesInput').value.trim(),
        priority: $('taskPriorityInput').value,
        reminder_enabled: reminderOn,
        reminder_time: reminderOn ? $('taskReminderTime').value : null,
        repeat_rule: $('taskRepeatRule').value,
        days_of_week: editingCustomDays.slice(),
        scheduled_date: category === 'temporary' ? $('taskScheduledDate').value : null,
        lock_until_done: $('taskLockUntilDone').checked
      };

      if (!payload.title) return;
      S.upsertTask(store, payload, Sync.isCloudSignedIn());
      commitStoreAndRefresh(store);
      closeModal('taskModal');
      showToast(id ? 'Tugas diperbarui.' : 'Tugas ditambahkan.', 'success');
    });

    // Account modal
    $('btnAccountPill').addEventListener('click', () => {
      renderAccountModal();
      openModal('accountModal');
    });

    $('btnCreateLocalProfile').addEventListener('click', async () => {
      const name = $('newLocalProfileInput').value.trim();
      if (!name) return;
      if (Sync.isCloudSignedIn()) await Sync.signOut();
      const p = S.createProfile(name);
      if (p) {
        $('newLocalProfileInput').value = '';
        S.setActiveAccountKey(p.id);
        Reminders.resetAccountReminders();
        renderAll();
        renderAccountModal();
        showToast('Profil "' + p.name + '" dibuat.', 'success');
      }
    });

    $('btnForceSync').addEventListener('click', async () => {
      const ok = await Sync.syncNow();
      showToast(ok ? 'Sinkronisasi berhasil.' : 'Gagal sinkronisasi, cek koneksi.', ok ? 'success' : 'warn');
    });

    $('btnCloudSignIn').addEventListener('click', async () => {
      try {
        await Sync.signIn($('authEmailInput').value.trim(), $('authPasswordInput').value);
        Reminders.resetAccountReminders();
        closeModal('accountModal');
        showToast('Berhasil masuk & sinkronisasi!', 'success');
      } catch (err) {
        showToast(err.message || 'Login gagal', 'warn');
      }
    });

    $('btnCloudSignUp').addEventListener('click', async () => {
      try {
        await Sync.signUp($('authEmailInput').value.trim(), $('authPasswordInput').value);
        showToast('Akun terdaftar! Cek email verifikasi atau langsung masuk.', 'success');
      } catch (err) {
        showToast(err.message || 'Registrasi gagal', 'warn');
      }
    });

    $('btnCloudSignOut').addEventListener('click', async () => {
      await Sync.signOut();
      Reminders.resetAccountReminders();
      renderAccountModal();
      showToast('Keluar dari akun cloud.', 'success');
    });

    // Settings modal
    $('btnOpenSettings').addEventListener('click', openSettingsModal);

    $('btnTestReminder').addEventListener('click', () => {
      Reminders.testAlert();
    });

    $('btnCheckUpdateNow').addEventListener('click', async () => {
      const res = await Updater.checkNow(true);
      if (res && res.message) {
        showToast(res.message, res.status === 'error' ? 'warn' : 'success');
      }
    });

    $('btnSaveSettings').addEventListener('click', async () => {
      const store = S.loadStore();
      store.settings.temporary_lock_mode = $('settingTempLockMode').value;
      store.settings.auto_clean_done_temporary = $('settingAutoCleanDone').checked;
      store.settings.sound_enabled = $('settingSoundEnabled').checked;
      store.settings.snooze_minutes = Number($('settingSnoozeMinutes').value || 15);
      store.settings.launch_on_boot = $('settingLaunchOnBoot').checked;

      if (global.electronAPI && typeof global.electronAPI.setLaunchOnBoot === 'function') {
        global.electronAPI.setLaunchOnBoot(store.settings.launch_on_boot);
      }

      const prevCreds = S.getCloudCreds();
      const nextCreds = {
        supabaseUrl: $('settingSupabaseUrl').value.trim(),
        supabaseAnonKey: $('settingSupabaseKey').value.trim(),
        githubRepo: $('settingGithubRepo').value.trim()
      };
      S.saveCloudCreds(nextCreds);

      if (Sync.isCloudSignedIn()) {
        S.queueOutbox(store, { type: 'upsert_settings' });
      }
      commitStoreAndRefresh(store);

      if (prevCreds.supabaseUrl !== nextCreds.supabaseUrl || prevCreds.supabaseAnonKey !== nextCreds.supabaseAnonKey) {
        await Sync.init({
          onDataUpdated: () => {
            Reminders.syncNativeAlarms(S.loadStore());
            renderAll();
          },
          onStatusChanged: updateAccountHeaderPill
        });
      }

      closeModal('settingsModal');
      showToast('Pengaturan disimpan.', 'success');
    });

    // Manual JSON Export / Import
    $('btnExportBackup').addEventListener('click', () => {
      const store = S.loadStore();
      const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'markly-backup-' + S.toLocalDateStr(new Date()) + '.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    $('inputImportBackup').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (!Array.isArray(parsed.tasks)) throw new Error('Format backup tidak valid');
          const store = S.loadStore();
          store.tasks = parsed.tasks;
          store.taskLogs = parsed.taskLogs || {};
          if (parsed.settings) store.settings = Object.assign({}, store.settings, parsed.settings);
          commitStoreAndRefresh(store);
          closeModal('settingsModal');
          showToast('Backup berhasil diimpor!', 'success');
        } catch (err) {
          showToast('Gagal impor backup: ' + err.message, 'warn');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  async function bootstrap() {
    const store = S.loadStore();
    S.runAutoCleanDoneTemporary(store, false);
    S.saveStore(store);

    bindEvents();
    renderAll();

    Reminders.init({
      onMarkDone: (taskId, dateStr) => {
        const fresh = S.loadStore();
        const t = S.getActiveTasks(fresh).find((x) => x.id === taskId);
        if (!t) return;
        if (t.category === 'fixed') {
          S.toggleFixedStatus(fresh, t.id, dateStr || S.toLocalDateStr(new Date()), 'done', Sync.isCloudSignedIn());
        } else if (!t.is_done) {
          S.toggleTemporaryDone(fresh, t.id, Sync.isCloudSignedIn());
        }
        commitStoreAndRefresh(fresh);
        showToast('Mantap! Tugas ditandai selesai.', 'success');
      },
      onSnooze: (mins) => {
        showToast('Reminder ditunda ' + mins + ' menit.', 'success');
      },
      onNextReminderChanged: updateNextReminderDisplay
    });

    Updater.init();

    await Sync.init({
      onDataUpdated: () => {
        const latest = S.loadStore();
        S.runAutoCleanDoneTemporary(latest, Sync.isCloudSignedIn());
        S.saveStore(latest);
        Reminders.syncNativeAlarms(latest);
        renderAll();
      },
      onStatusChanged: updateAccountHeaderPill
    });

    // Auto-refresh date view when midnight passes
    let lastKnownToday = S.toLocalDateStr(new Date());
    setInterval(() => {
      const nowToday = S.toLocalDateStr(new Date());
      if (nowToday !== lastKnownToday) {
        lastKnownToday = nowToday;
        selectedDate = nowToday;
        const fresh = S.loadStore();
        S.runAutoCleanDoneTemporary(fresh, Sync.isCloudSignedIn());
        commitStoreAndRefresh(fresh);
      }
    }, 30000);
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);

