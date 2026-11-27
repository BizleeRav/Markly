/**
 * Markly v1.1.0 UI Controller — Desktop Sidebar + Mobile Native Bottom-Nav Experience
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
  let activeMobileTab = 'today';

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
    setTimeout(() => el.remove(), 3200);
  }

  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    document.querySelectorAll('.icon-sun').forEach((el) => el.classList.toggle('hidden', t !== 'dark'));
    document.querySelectorAll('.icon-moon').forEach((el) => el.classList.toggle('hidden', t === 'dark'));
  }

  function getRepeatLabel(task) {
    const rule = task.repeat_rule || 'daily';
    if (rule === 'daily') return 'Harian';
    if (rule === 'weekdays') return 'Sen–Jum';
    if (rule === 'weekends') return 'Sab–Min';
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

  function renderWeekStrips(store, today) {
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const desktopStrip = $('weekStrip');
    const mobileStrip = $('mobileWeekStrip');
    if (desktopStrip) desktopStrip.innerHTML = '';
    if (mobileStrip) mobileStrip.innerHTML = '';

    for (let offset = -2; offset <= 4; offset++) {
      const dStr = S.addDays(selectedDate, offset);
      const dObj = S.parseLocalDate(dStr);
      const sum = S.getDaySummary(store, dStr);
      const overdueCount = dStr === today ? S.getOverdueTemporaryTasks(store, today).length : 0;

      const dotHtml =
        (sum.total > 0 && sum.done < sum.total ? '<span class="wd-dot pending"></span>' : '') +
        (sum.total > 0 && sum.done === sum.total ? '<span class="wd-dot done"></span>' : '') +
        (overdueCount > 0 ? '<span class="wd-dot overdue"></span>' : '');

      const cls = 'week-day-btn' + (dStr === selectedDate ? ' active' : '') + (dStr === today ? ' is-today' : '');

      if (desktopStrip) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = cls;
        btn.innerHTML = '<span>' + dayNames[dObj.getDay()] + ' ' + dObj.getDate() + '</span>' + dotHtml;
        btn.addEventListener('click', () => { selectedDate = dStr; renderAll(); });
        desktopStrip.appendChild(btn);
      }

      if (mobileStrip) {
        const mBtn = document.createElement('button');
        mBtn.type = 'button';
        mBtn.className = cls;
        mBtn.innerHTML = '<span>' + dayNames[dObj.getDay()] + '</span><span class="wd-num">' + dObj.getDate() + '</span><span>' + dotHtml + '</span>';
        mBtn.addEventListener('click', () => { selectedDate = dStr; renderAll(); });
        mobileStrip.appendChild(mBtn);
      }
    }
  }

  function renderMiniChart(containerEl, weekly) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    weekly.forEach((day) => {
      const col = document.createElement('div');
      col.className = 'chart-col';
      col.title = day.date + ': ' + day.percent + '%';
      col.innerHTML =
        '<div class="chart-bar-wrap"><div class="chart-bar" style="height:' + day.percent + '%"></div></div>' +
        '<span class="chart-day">' + day.label + '</span>';
      containerEl.appendChild(col);
    });
  }

  function renderDashboard(store) {
    const today = S.toLocalDateStr(new Date());
    const friendly = S.formatFriendlyDate(selectedDate);
    $('selectedDateHeading').textContent = friendly;
    $('mobileDateSubtitle').textContent = friendly;
    $('datePicker').value = selectedDate;

    renderWeekStrips(store, today);

    const summary = S.getDaySummary(store, selectedDate);
    const streak = S.calculateFixedStreak(store, today);
    const overdue = S.getOverdueTemporaryTasks(store, today);
    const weekly = S.getWeeklyConsistency(store, today);

    let sumPct = 0;
    let activeDays = 0;
    weekly.forEach((d) => {
      if (d.total > 0) { sumPct += d.percent; activeDays++; }
    });
    const avg = activeDays > 0 ? Math.round(sumPct / activeDays) : 0;

    // Desktop Sidebar Overview
    $('sidebarPercentText').textContent = summary.percent + '%';
    $('sidebarProgressFill').style.width = summary.percent + '%';
    $('sidebarCountText').textContent = summary.done + ' / ' + summary.total + ' selesai (F ' + summary.fixedDone + '/' + summary.fixedTotal + ' • T ' + summary.tempDone + '/' + summary.tempTotal + ')';
    $('sidebarStreakValue').textContent = streak + ' Hari';
    $('sidebarOverdueValue').textContent = String(overdue.length);
    $('sidebarWeeklyAvg').textContent = avg + '%';
    renderMiniChart($('sidebarMiniChart'), weekly);

    // Mobile Summary Strip & Stats Tab
    $('mobileProgressPill').textContent = summary.percent + '% • ' + summary.done + '/' + summary.total;
    const mOverduePill = $('mobileOverduePill');
    mOverduePill.textContent = overdue.length + ' tertunda';
    mOverduePill.classList.toggle('hidden', overdue.length === 0);

    const circumference = 2 * Math.PI * 33;
    const offsetPx = circumference - (summary.percent / 100) * circumference;
    $('mobileRingFill').style.strokeDashoffset = String(offsetPx);
    $('mobileRingText').textContent = summary.percent + '%';
    $('mobileProgressCount').textContent = summary.done + ' / ' + summary.total + ' Tugas';
    $('mobileProgressSplit').textContent = 'Fixed ' + summary.fixedDone + '/' + summary.fixedTotal + ' • Temp ' + summary.tempDone + '/' + summary.tempTotal;
    $('mobileStreakValue').textContent = streak + ' Hari';
    $('mobileOverdueValue').textContent = overdue.length + ' Tugas';
    $('mobileWeeklyAvg').textContent = avg + '% rata-rata';
    renderMiniChart($('mobileMiniChart'), weekly);
  }

  function updateNextReminderDisplay(nextItem) {
    const timeText = nextItem ? nextItem.timeStr : '--:--';
    const subText = nextItem ? S.formatShortDate(nextItem.dateStr) + ' • ' + nextItem.task.title : 'Tidak ada pengingat';
    if ($('sidebarNextRemValue')) $('sidebarNextRemValue').textContent = timeText;
    if ($('sidebarNextRemSub')) $('sidebarNextRemSub').textContent = subText;
    if ($('mobileRemPill')) $('mobileRemPill').textContent = nextItem ? '⏰ ' + timeText : '--:--';
    if ($('mobileNextRemValue')) $('mobileNextRemValue').textContent = timeText;
    if ($('mobileNextRemSub')) $('mobileNextRemSub').textContent = subText;
  }

  function buildTaskCard(task, opts) {
    const store = opts.store;
    const isFixed = task.category === 'fixed';
    const isDone = opts.isDone;
    const isSkipped = opts.isSkipped;
    const isOverdue = Boolean(opts.isOverdue);
    const lockAllowed = isFixed || S.canDeleteTemporaryTask(task, store.settings);

    const card = document.createElement('div');
    card.className = 'task-card' + (isDone || isSkipped ? ' is-done' : '') + (isOverdue ? ' is-overdue' : '');

    const prioChip = task.priority === 'high' ? '<span class="chip prio-high">PENTING</span>' : '';
    const remChip = task.reminder_enabled && task.reminder_time ? '<span class="chip reminder">⏰ ' + escapeHtml(task.reminder_time) + '</span>' : '';
    const scheduleChip = isFixed
      ? '<span class="chip">↻ ' + escapeHtml(getRepeatLabel(task)) + '</span>'
      : '<span class="chip ' + (isOverdue ? 'overdue' : '') + '">' + (isOverdue ? 'Tertunda • ' : '') + escapeHtml(S.formatShortDate(task.scheduled_date)) + '</span>';

    const statusChip = isDone
      ? '<span class="chip done-tag">Selesai</span>'
      : isSkipped
        ? '<span class="chip">Dilewati</span>'
        : '';

    card.innerHTML =
      '<button type="button" class="task-check" title="Selesai">' + (isDone ? '✓' : isSkipped ? '–' : '') + '</button>' +
      '<div class="task-body">' +
      '  <div class="task-title">' + escapeHtml(task.title) + '</div>' +
      (task.notes ? '<div class="task-notes">' + escapeHtml(task.notes) + '</div>' : '') +
      '  <div class="task-meta">' + scheduleChip + remChip + prioChip + statusChip + '</div>' +
      '</div>' +
      '<div class="task-actions">' +
      (isFixed ? '<button type="button" class="task-act-btn btn-skip" title="Skip hari ini">⏭</button>' : '') +
      '<button type="button" class="task-act-btn btn-edit" title="Edit">✎</button>' +
      '<button type="button" class="task-act-btn ' + (lockAllowed ? 'delete-unlocked' : 'delete-locked') + '" title="' + (lockAllowed ? 'Hapus' : 'Terkunci sampai selesai') + '">' + (lockAllowed ? '🗑' : '🔒') + '</button>' +
      '</div>';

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

    const skipBtn = card.querySelector('.btn-skip');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => {
        const freshStore = S.loadStore();
        S.toggleFixedStatus(freshStore, task.id, selectedDate, 'skipped', Sync.isCloudSignedIn());
        Reminders.cancelTaskSnooze(task.id);
        commitStoreAndRefresh(freshStore);
      });
    }

    card.querySelector('.btn-edit').addEventListener('click', () => openTaskModal(task.category, task));

    card.querySelector('.delete-unlocked, .delete-locked').addEventListener('click', () => {
      const freshStore = S.loadStore();
      const res = S.deleteTask(freshStore, task.id, Sync.isCloudSignedIn());
      if (!res.ok && res.reason === 'locked_until_done') {
        showToast('Selesaikan dulu sebelum menghapus.', 'warn');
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

    const fixedTasks = S.getFixedTasksForDate(store, selectedDate, selectedDate >= today);
    $('fixedCountPill').textContent = String(fixedTasks.length);
    const fixedList = $('fixedList');
    fixedList.innerHTML = '';

    if (fixedTasks.length === 0) {
      fixedList.innerHTML = '<div class="empty-state">Belum ada rutinitas Fixed hari ini.</div>';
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

    const overdue = S.getOverdueTemporaryTasks(store, today);
    const overdueSec = $('overdueSection');
    const overdueList = $('overdueList');
    overdueList.innerHTML = '';
    if (selectedDate === today && overdue.length > 0) {
      overdueSec.classList.remove('hidden');
      $('overduePill').textContent = String(overdue.length);
      overdue.forEach((t) => overdueList.appendChild(buildTaskCard(t, { store: store, isDone: false, isOverdue: true })));
    } else {
      overdueSec.classList.add('hidden');
    }

    const tempTasks = S.getTemporaryTasksForDate(store, selectedDate);
    $('tempCountPill').textContent = String(tempTasks.length);
    const tempList = $('tempList');
    tempList.innerHTML = '';

    if (tempTasks.length === 0) {
      tempList.innerHTML = '<div class="empty-state">Tidak ada jadwal Temporary di tanggal ini.</div>';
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

    const upcoming = S.getUpcomingTemporaryTasks(store, selectedDate, 7);
    $('upcomingCountPill').textContent = String(upcoming.length);
    const upcomingList = $('upcomingList');
    upcomingList.innerHTML = '';
    upcomingList.classList.toggle('hidden', !upcomingExpanded);
    if (upcoming.length === 0) {
      upcomingList.innerHTML = '<div class="empty-state">Tidak ada jadwal mendatang.</div>';
    } else {
      upcoming.forEach((t) => upcomingList.appendChild(buildTaskCard(t, { store: store, isDone: Boolean(t.is_done) })));
    }
  }

  function renderAvatar(el, info, fallbackLetter) {
    if (!el) return;
    const letter = (fallbackLetter || 'P').slice(0, 1).toUpperCase();
    if (info && info.avatarUrl) {
      el.innerHTML = '';
      const img = document.createElement('img');
      img.src = info.avatarUrl;
      img.alt = letter;
      img.onerror = function () {
        el.textContent = letter;
      };
      el.appendChild(img);
    } else {
      el.textContent = letter;
    }
  }

  function updateAccountIndicators(syncState) {
    const dotClass = 'status-dot ' + (syncState && syncState.status ? syncState.status : (Sync.isCloudSignedIn() ? 'synced' : 'local'));
    if ($('syncDot')) $('syncDot').className = dotClass;
    if ($('mobileSyncDot')) $('mobileSyncDot').className = dotClass;

    if (Sync.isCloudSignedIn()) {
      const info = Sync.getUserDisplayInfo();
      const name = (info && info.name) || 'Akun Cloud';
      if ($('accountLabel')) $('accountLabel').textContent = name;
      if ($('accountSubLabel')) $('accountSubLabel').textContent = (info && info.email) || 'Tersinkron';
      renderAvatar($('accountAvatar'), info, name);
      renderAvatar($('mobileAccountAvatar'), info, name);
    } else {
      const activeKey = S.getActiveAccountKey();
      const p = S.getProfiles().find((x) => x.id === activeKey);
      const name = p ? p.name : 'Personal';
      if ($('accountLabel')) $('accountLabel').textContent = name;
      if ($('accountSubLabel')) $('accountSubLabel').textContent = 'Lokal • ' + S.getDeviceId();
      renderAvatar($('accountAvatar'), null, name);
      renderAvatar($('mobileAccountAvatar'), null, name);
    }
  }

  function renderAccountModal() {
    const activeKey = S.getActiveAccountKey();
    const profiles = S.getProfiles();
    const isCloud = Sync.isCloudSignedIn();
    const info = Sync.getUserDisplayInfo();

    $('deviceIdBadge').textContent = S.getDeviceId();

    if (isCloud && info) {
      $('accModeTitle').textContent = info.name;
      $('accModeSub').textContent = info.email + ' • Sinkron otomatis';
      renderAvatar($('accModalAvatar'), info, info.name);
      $('btnForceSync').classList.remove('hidden');
    } else {
      const p = profiles.find((x) => x.id === activeKey) || profiles[0];
      const name = p ? p.name : 'Personal';
      $('accModeTitle').textContent = name;
      $('accModeSub').textContent = 'Perangkat ini (' + S.getDeviceId() + ')';
      renderAvatar($('accModalAvatar'), null, name);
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
        if (Sync.isCloudSignedIn()) await Sync.signOut();
        S.setActiveAccountKey(p.id);
        Reminders.resetAccountReminders();
        renderAll();
        renderAccountModal();
        showToast('Profil "' + p.name + '" aktif.', 'success');
      });
      chipsWrap.appendChild(btn);
    });

    const configured = Sync.isConfigured();
    $('cloudNotConfiguredBox').classList.toggle('hidden', configured);
    $('cloudSignedOutBox').classList.toggle('hidden', !configured || isCloud);
    $('cloudSignedInBox').classList.toggle('hidden', !configured || !isCloud);
    if (isCloud && info) {
      $('cloudUserEmail').textContent = info.email;
    } else if (configured && !isCloud) {
      const recent = Sync.getLastCloudUser();
      const chip = $('recentCloudChip');
      if (chip) {
        if (recent && recent.email) {
          chip.classList.remove('hidden');
          $('recentCloudName').textContent = recent.name || recent.email.split('@')[0];
          $('recentCloudEmail').textContent = recent.email;
          renderAvatar($('recentCloudAvatar'), recent, recent.name || recent.email);
        } else {
          chip.classList.add('hidden');
        }
      }
    }
  }

  function renderAllFixedManageModal() {
    const store = S.loadStore();
    const listEl = $('allFixedList');
    listEl.innerHTML = '';
    const allFixed = S.getActiveTasks(store).filter((t) => t.category === 'fixed');
    if (allFixed.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Belum ada rutinitas Fixed.</div>';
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
        '<div class="task-actions" style="opacity:1">' +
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
      btn.classList.toggle('active', editingCustomDays.includes(Number(btn.getAttribute('data-day'))));
    });
  }

  function openTaskModal(defaultCategory, existingTask) {
    const store = S.loadStore();
    const isEdit = Boolean(existingTask);
    $('taskModalTitle').textContent = isEdit ? 'Edit Tugas' : 'Tugas Baru';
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
    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => { btn.disabled = isEdit; });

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
    $('currentVersionInfo').textContent = 'v' + Updater.getInstalledVersion();
    $('desktopStartupRow').classList.toggle('hidden', !global.electronAPI);
    openModal('settingsModal');
  }

  function setMobileTab(tab) {
    activeMobileTab = tab;
    const canvas = document.querySelector('.main-canvas');
    if (canvas) canvas.setAttribute('data-mobile-tab', tab);
    document.querySelectorAll('.bottom-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-mtab') === tab);
    });
    const titles = { today: 'Markly', fixed: 'Fixed Schedule', temporary: 'Temporary', stats: 'Statistik' };
    if ($('mobileHeaderTitle')) $('mobileHeaderTitle').textContent = titles[tab] || 'Markly';
  }

  function renderAll() {
    const store = S.loadStore();
    applyTheme(store.settings.theme);
    renderDashboard(store);
    renderLists(store);
    updateAccountIndicators();
  }

  function toggleTheme() {
    const store = S.loadStore();
    store.settings.theme = store.settings.theme === 'dark' ? 'light' : 'dark';
    if (Sync.isCloudSignedIn()) S.queueOutbox(store, { type: 'upsert_settings' });
    commitStoreAndRefresh(store);
  }

  function bindEvents() {
    if (global.electronAPI) {
      $('desktopTitlebar').classList.remove('hidden');
      $('titlebarVersion').textContent = 'v' + Updater.getInstalledVersion();
      $('btnWinMin').addEventListener('click', () => global.electronAPI.minimizeWindow());
      $('btnWinMax').addEventListener('click', () => global.electronAPI.maximizeWindow());
      $('btnWinClose').addEventListener('click', () => global.electronAPI.closeWindow());
    }

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close')));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.classList.add('hidden'); });
    });

    $('btnThemeToggle').addEventListener('click', toggleTheme);
    $('btnThemeToggleMobile').addEventListener('click', toggleTheme);

    $('btnPrevDay').addEventListener('click', () => { selectedDate = S.addDays(selectedDate, -1); renderAll(); });
    $('btnNextDay').addEventListener('click', () => { selectedDate = S.addDays(selectedDate, 1); renderAll(); });
    $('btnToday').addEventListener('click', () => { selectedDate = S.toLocalDateStr(new Date()); renderAll(); });
    $('datePicker').addEventListener('change', (e) => { if (e.target.value) { selectedDate = e.target.value; renderAll(); } });

    document.querySelectorAll('.bottom-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMobileTab(btn.getAttribute('data-mtab')));
    });

    $('btnMobileFab').addEventListener('click', () => {
      openTaskModal(activeMobileTab === 'fixed' ? 'fixed' : 'temporary');
    });

    $('sidebarOverdueRow').addEventListener('click', () => {
      selectedDate = S.toLocalDateStr(new Date());
      renderAll();
      const sec = $('overdueSection');
      if (sec && !sec.classList.contains('hidden')) sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    $('btnAddFixed').addEventListener('click', () => openTaskModal('fixed'));
    $('btnAddTemp').addEventListener('click', () => openTaskModal('temporary'));

    $('btnManageFixed').addEventListener('click', () => {
      renderAllFixedManageModal();
      openModal('manageFixedModal');
    });

    $('btnClearDoneTemp').addEventListener('click', () => {
      const store = S.loadStore();
      const removed = S.clearDoneTemporaryTasks(store, null, Sync.isCloudSignedIn());
      if (removed === 0) {
        showToast('Belum ada tugas selesai untuk dibersihkan.', 'warn');
        return;
      }
      commitStoreAndRefresh(store);
      showToast(removed + ' tugas dibersihkan.', 'success');
    });

    $('btnToggleUpcoming').addEventListener('click', () => {
      upcomingExpanded = !upcomingExpanded;
      $('upcomingList').classList.toggle('hidden', !upcomingExpanded);
    });

    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => { if (!btn.disabled) setTaskModalCategory(btn.getAttribute('data-cat')); });
    });
    $('taskReminderEnabled').addEventListener('change', (e) => { $('taskReminderTime').disabled = !e.target.checked; });
    $('taskRepeatRule').addEventListener('change', (e) => { $('customDaysWrap').classList.toggle('hidden', e.target.value !== 'custom'); });
    document.querySelectorAll('#customDaysWrap .day-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const d = Number(chip.getAttribute('data-day'));
        if (editingCustomDays.includes(d)) {
          if (editingCustomDays.length > 1) editingCustomDays = editingCustomDays.filter((x) => x !== d);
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

    const openAcc = () => { renderAccountModal(); openModal('accountModal'); };
    $('btnAccountPill').addEventListener('click', openAcc);
    $('btnMobileAccount').addEventListener('click', openAcc);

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
      showToast(ok ? 'Tersinkron.' : 'Gagal sync, cek koneksi.', ok ? 'success' : 'warn');
    });

    if ($('recentCloudChip')) {
      $('recentCloudChip').addEventListener('click', () => {
        const recent = Sync.getLastCloudUser();
        if (!recent) return;
        $('authEmailInput').value = recent.email || '';
        if ($('authNameInput')) $('authNameInput').value = recent.name || '';
        $('authPasswordInput').focus();
      });
    }

    if ($('formCloudQuickLogin')) {
      $('formCloudQuickLogin').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('btnCloudQuickSubmit');
        const email = $('authEmailInput').value.trim();
        const password = $('authPasswordInput').value;
        const name = $('authNameInput') ? $('authNameInput').value.trim() : '';
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Memproses...';
        }
        try {
          const res = await Sync.smartSignInOrUp(email, password, name);
          if (res.mode === 'confirm_needed') {
            showToast('Akun dibuat! Matikan Confirm Email di Supabase atau cek inbox.', 'warn');
          } else {
            Reminders.resetAccountReminders();
            closeModal('accountModal');
            showToast('Tersambung & tersinkron!', 'success');
          }
        } catch (err) {
          showToast(err.message || 'Login gagal', 'warn');
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = 'Masuk & Sinkronkan';
          }
        }
      });
    }

    $('btnCloudSignOut').addEventListener('click', async () => {
      await Sync.signOut();
      Reminders.resetAccountReminders();
      renderAccountModal();
      showToast('Keluar akun.', 'success');
    });

    $('btnOpenSettings').addEventListener('click', openSettingsModal);
    $('btnOpenSettingsMobile').addEventListener('click', openSettingsModal);
    $('btnTestReminder').addEventListener('click', () => Reminders.testAlert());

    $('btnCheckUpdateNow').addEventListener('click', async () => {
      const res = await Updater.checkNow(true);
      if (res && res.message) showToast(res.message, res.status === 'error' ? 'warn' : 'success');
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

      if (Sync.isCloudSignedIn()) S.queueOutbox(store, { type: 'upsert_settings' });
      commitStoreAndRefresh(store);

      if (prevCreds.supabaseUrl !== nextCreds.supabaseUrl || prevCreds.supabaseAnonKey !== nextCreds.supabaseAnonKey) {
        await Sync.init({
          onDataUpdated: () => {
            Reminders.syncNativeAlarms(S.loadStore());
            renderAll();
          },
          onStatusChanged: updateAccountIndicators
        });
      }
      closeModal('settingsModal');
      showToast('Disimpan.', 'success');
    });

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
          if (!Array.isArray(parsed.tasks)) throw new Error('File tidak valid');
          const store = S.loadStore();
          store.tasks = parsed.tasks;
          store.taskLogs = parsed.taskLogs || {};
          if (parsed.settings) store.settings = Object.assign({}, store.settings, parsed.settings);
          commitStoreAndRefresh(store);
          closeModal('settingsModal');
          showToast('Backup diimpor.', 'success');
        } catch (err) {
          showToast('Gagal impor: ' + err.message, 'warn');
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
        showToast('Tugas selesai!', 'success');
      },
      onSnooze: (mins) => showToast('Ditunda ' + mins + ' menit.', 'success'),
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
        if (!$('accountModal').classList.contains('hidden')) {
          renderAccountModal();
        }
      },
      onStatusChanged: (state) => {
        updateAccountIndicators(state);
        if (!$('accountModal').classList.contains('hidden')) {
          renderAccountModal();
        }
      }
    });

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
