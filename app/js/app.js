/**
 * Markly v1.3.0 UI Controller
 * - User-created Custom Lists (free custom titles & colors)
 * - Branded delete confirmation modal ("Apakah Anda yakin untuk menghapusnya?")
 * - Desktop 2-pane sidebar & Mobile 3-tab native bottom-nav
 * - Edit Profile + Bilingual ID/EN
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  const I = global.MarklyI18n;
  const Sync = global.MarklySync;
  const Reminders = global.MarklyReminders;
  const Updater = global.MarklyUpdater;

  let selectedDate = S.toLocalDateStr(new Date());
  let editingCustomDays = [1, 2, 3, 4, 5];
  let activeMobileTab = 'today';
  let activeMobileListFilter = 'all';
  let editingListColor = 'emerald';
  let draftAvatarDataUrl = undefined;
  let pendingConfirmAction = null;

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
    if (rule === 'daily') return I.t('repeat_daily');
    if (rule === 'weekdays') return I.t('repeat_weekdays');
    if (rule === 'weekends') return I.t('repeat_weekends');
    const days = I.getDayNames();
    const order = [1, 2, 3, 4, 5, 6, 0];
    const active = order.filter((d) => (task.days_of_week || []).includes(d)).map((d) => days[d]);
    return active.length ? active.join(', ') : I.t('repeat_custom');
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function showConfirmDialog(opts) {
    $('confirmTitle').textContent = opts.title || I.t('confirm_delete_task_title');
    $('confirmMessage').textContent = opts.message || I.t('confirm_delete_msg');
    const badge = $('confirmItemBadge');
    if (opts.itemText) {
      badge.textContent = opts.itemText;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
    pendingConfirmAction = opts.onConfirm || null;
    openModal('confirmModal');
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
    const dayNames = I.getDayNames();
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

    $('sidebarPercentText').textContent = summary.percent + '%';
    $('sidebarProgressFill').style.width = summary.percent + '%';
    $('sidebarCountText').textContent = I.t('done_summary', { done: summary.done, total: summary.total });
    $('sidebarStreakValue').textContent = I.t('streak_days', { count: streak });
    $('sidebarOverdueValue').textContent = String(overdue.length);
    $('sidebarWeeklyAvg').textContent = avg + '%';
    renderMiniChart($('sidebarMiniChart'), weekly);

    $('mobileProgressPill').textContent = summary.percent + '% • ' + summary.done + '/' + summary.total;
    const mOverduePill = $('mobileOverduePill');
    mOverduePill.textContent = I.t('m_pill_overdue', { count: overdue.length });
    mOverduePill.classList.toggle('hidden', overdue.length === 0);

    const circumference = 2 * Math.PI * 33;
    const offsetPx = circumference - (summary.percent / 100) * circumference;
    $('mobileRingFill').style.strokeDashoffset = String(offsetPx);
    $('mobileRingText').textContent = summary.percent + '%';
    $('mobileProgressCount').textContent = I.t('tasks_count', { done: summary.done, total: summary.total });
    $('mobileStreakValue').textContent = I.t('streak_days', { count: streak });
    $('mobileOverdueValue').textContent = I.t('overdue_tasks', { count: overdue.length });
    $('mobileWeeklyAvg').textContent = I.t('avg_pct', { pct: avg });
    renderMiniChart($('mobileMiniChart'), weekly);
  }

  function updateNextReminderDisplay(nextItem) {
    const timeText = nextItem ? nextItem.timeStr : '--:--';
    const subText = nextItem ? S.formatShortDate(nextItem.dateStr) + ' • ' + nextItem.task.title : I.t('no_reminder');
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

    const remChip = task.reminder_enabled && task.reminder_time ? '<span class="chip reminder">⏰ ' + escapeHtml(task.reminder_time) + '</span>' : '';
    const scheduleChip = isFixed
      ? '<span class="chip">↻ ' + escapeHtml(getRepeatLabel(task)) + '</span>'
      : '<span class="chip ' + (isOverdue ? 'overdue' : '') + '">' + (isOverdue ? I.t('overdue_label') + ' • ' : '') + escapeHtml(S.formatShortDate(task.scheduled_date)) + '</span>';

    const listBadge = opts.showListBadge
      ? '<span class="chip">' + escapeHtml(S.getListTitle(store, task.list_id)) + '</span>'
      : '';

    const statusChip = isDone
      ? '<span class="chip done-tag">' + I.t('status_done') + '</span>'
      : isSkipped
        ? '<span class="chip">' + I.t('status_skipped') + '</span>'
        : '';

    card.innerHTML =
      '<button type="button" class="task-check" title="' + I.t('status_done') + '">' + (isDone ? '✓' : isSkipped ? '–' : '') + '</button>' +
      '<div class="task-body">' +
      '  <div class="task-title">' + escapeHtml(task.title) + '</div>' +
      (task.notes ? '<div class="task-notes">' + escapeHtml(task.notes) + '</div>' : '') +
      '  <div class="task-meta">' + listBadge + scheduleChip + remChip + statusChip + '</div>' +
      '</div>' +
      '<div class="task-actions">' +
      (isFixed ? '<button type="button" class="task-act-btn btn-skip" title="' + I.t('btn_skip_today') + '">⏭</button>' : '') +
      '<button type="button" class="task-act-btn btn-edit" title="' + I.t('btn_edit') + '">✎</button>' +
      '<button type="button" class="task-act-btn ' + (lockAllowed ? 'delete-unlocked' : 'delete-locked') + '" title="' + (lockAllowed ? I.t('btn_delete') : I.t('delete_locked_tip')) + '">' + (lockAllowed ? '🗑' : '🔒') + '</button>' +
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

    card.querySelector('.btn-edit').addEventListener('click', () => openTaskModal(task.category, task, task.list_id));

    card.querySelector('.delete-unlocked, .delete-locked').addEventListener('click', () => {
      const freshStore = S.loadStore();
      if (task.category === 'temporary' && !S.canDeleteTemporaryTask(task, freshStore.settings)) {
        showToast(I.t('toast_locked_delete'), 'warn');
        return;
      }
      showConfirmDialog({
        title: I.t('confirm_delete_task_title'),
        message: I.t('confirm_delete_msg'),
        itemText: task.title,
        onConfirm: () => {
          const latestStore = S.loadStore();
          const res = S.deleteTask(latestStore, task.id, Sync.isCloudSignedIn());
          if (res.ok) {
            Reminders.cancelTaskSnooze(task.id);
            commitStoreAndRefresh(latestStore);
            showToast(I.t('toast_deleted'), 'success');
          }
        }
      });
    });

    return card;
  }

  function renderMobileFilterStrip(store) {
    const strip = $('mobileListFilter');
    if (!strip) return;
    strip.innerHTML = '';

    if (activeMobileListFilter !== 'all' && !store.lists.some((l) => l.id === activeMobileListFilter)) {
      activeMobileListFilter = 'all';
    }

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'filter-chip' + (activeMobileListFilter === 'all' ? ' active' : '');
    allBtn.textContent = I.t('all_lists');
    allBtn.addEventListener('click', () => {
      activeMobileListFilter = 'all';
      renderLists(S.loadStore());
    });
    strip.appendChild(allBtn);

    store.lists.forEach((list) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-chip' + (activeMobileListFilter === list.id ? ' active' : '');
      btn.innerHTML = '<span class="list-dot ' + escapeHtml(list.color || 'emerald') + '"></span><span>' + escapeHtml(list.title) + '</span>';
      btn.addEventListener('click', () => {
        activeMobileListFilter = list.id;
        renderLists(S.loadStore());
      });
      strip.appendChild(btn);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'filter-chip';
    addBtn.textContent = '+ ' + I.t('new_list');
    addBtn.addEventListener('click', () => openListModal(null));
    strip.appendChild(addBtn);
  }

  function renderLists(store) {
    if (S.ensureListsForExistingTasks(store)) {
      S.saveStore(store);
    }
    renderMobileFilterStrip(store);

    const grid = $('customListsGrid');
    grid.innerHTML = '';

    if (store.lists.length === 0) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'empty-lists-hero';
      emptyBox.innerHTML =
        '<p>' + I.t('empty_no_lists') + '</p>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnEmptyCreateList">+ ' + I.t('new_list') + '</button>';
      emptyBox.querySelector('#btnEmptyCreateList').addEventListener('click', () => openListModal(null));
      grid.appendChild(emptyBox);
    } else {
      const isNarrow = global.innerWidth <= 860;
      const visibleLists = isNarrow && activeMobileListFilter !== 'all'
        ? store.lists.filter((l) => l.id === activeMobileListFilter)
        : store.lists;

      visibleLists.forEach((list) => {
        const items = S.getTasksForListOnDate(store, list.id, selectedDate);
        const col = document.createElement('div');
        col.className = 'list-column';

        col.innerHTML =
          '<div class="col-header">' +
          '  <div class="col-title-row">' +
          '    <span class="list-dot ' + escapeHtml(list.color || 'emerald') + '"></span>' +
          '    <h2>' + escapeHtml(list.title) + '</h2>' +
          '    <span class="count-pill">' + items.length + '</span>' +
          '  </div>' +
          '  <div class="col-actions">' +
          '    <button type="button" class="col-icon-btn btn-list-add" title="' + I.t('new_task') + '">+</button>' +
          '    <button type="button" class="col-icon-btn btn-list-clear" title="' + I.t('clear') + '">✓</button>' +
          '    <button type="button" class="col-icon-btn btn-list-edit" title="' + I.t('edit_list') + '">✎</button>' +
          '    <button type="button" class="col-icon-btn danger btn-list-del" title="' + I.t('btn_delete') + '">🗑</button>' +
          '  </div>' +
          '</div>' +
          '<div class="task-list"></div>';

        const taskContainer = col.querySelector('.task-list');
        if (items.length === 0) {
          taskContainer.innerHTML = '<div class="empty-state">' + I.t('empty_list_tasks') + '</div>';
        } else {
          items.forEach((entry) => {
            taskContainer.appendChild(buildTaskCard(entry.task, {
              store: store,
              isDone: entry.isDone,
              isSkipped: entry.isSkipped,
              isOverdue: entry.isOverdue
            }));
          });
        }

        col.querySelector('.btn-list-add').addEventListener('click', () => openTaskModal('temporary', null, list.id));
        col.querySelector('.btn-list-edit').addEventListener('click', () => openListModal(list));

        col.querySelector('.btn-list-clear').addEventListener('click', () => {
          const fresh = S.loadStore();
          const doneCount = S.getActiveTasks(fresh).filter((t) => t.list_id === list.id && t.category === 'temporary' && t.is_done).length;
          if (doneCount === 0) {
            showToast(I.t('toast_nothing_to_clear'), 'warn');
            return;
          }
          showConfirmDialog({
            title: I.t('confirm_clear_title'),
            message: I.t('confirm_delete_msg'),
            itemText: list.title + ' (' + doneCount + ')',
            onConfirm: () => {
              const latest = S.loadStore();
              const removed = S.clearDoneTemporaryTasks(latest, list.id, Sync.isCloudSignedIn());
              commitStoreAndRefresh(latest);
              showToast(I.t('toast_cleared', { count: removed }), 'success');
            }
          });
        });

        col.querySelector('.btn-list-del').addEventListener('click', () => {
          const fresh = S.loadStore();
          const hasLocked = S.getActiveTasks(fresh).some(
            (t) => t.list_id === list.id && t.category === 'temporary' && !S.canDeleteTemporaryTask(t, fresh.settings)
          );
          if (hasLocked) {
            showToast(I.t('toast_list_has_locked'), 'warn');
            return;
          }
          showConfirmDialog({
            title: I.t('confirm_delete_list_title'),
            message: I.t('confirm_delete_msg'),
            itemText: list.title,
            onConfirm: () => {
              const latest = S.loadStore();
              const res = S.deleteList(latest, list.id, Sync.isCloudSignedIn());
              if (!res.ok) {
                showToast(I.t('toast_list_has_locked'), 'warn');
                return;
              }
              if (Sync.isCloudSignedIn()) Sync.syncCustomLists(latest.lists);
              commitStoreAndRefresh(latest);
              showToast(I.t('toast_list_deleted'), 'success');
            }
          });
        });

        grid.appendChild(col);
      });
    }

    renderMobileUpcoming(store);
  }

  function renderMobileUpcoming(store) {
    const today = S.toLocalDateStr(new Date());
    const overdue = S.getOverdueTemporaryTasks(store, today);
    const upcoming = S.getUpcomingTemporaryTasks(store, selectedDate, 7);

    if ($('mUpcomingOverduePill')) $('mUpcomingOverduePill').textContent = String(overdue.length);
    if ($('mUpcomingCountPill')) $('mUpcomingCountPill').textContent = String(upcoming.length);

    const mOverdueList = $('mOverdueList');
    if (mOverdueList) {
      mOverdueList.innerHTML = '';
      if (overdue.length === 0) {
        mOverdueList.innerHTML = '<div class="empty-state">' + I.t('empty_overdue') + '</div>';
      } else {
        overdue.forEach((t) => mOverdueList.appendChild(buildTaskCard(t, { store: store, isDone: false, isOverdue: true, showListBadge: true })));
      }
    }

    const mUpcomingList = $('mUpcomingList');
    if (mUpcomingList) {
      mUpcomingList.innerHTML = '';
      if (upcoming.length === 0) {
        mUpcomingList.innerHTML = '<div class="empty-state">' + I.t('empty_upcoming') + '</div>';
      } else {
        upcoming.forEach((t) => mUpcomingList.appendChild(buildTaskCard(t, { store: store, isDone: Boolean(t.is_done), showListBadge: true })));
      }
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
      img.onerror = function () { el.textContent = letter; };
      el.appendChild(img);
    } else {
      el.textContent = letter;
    }
  }

  function getActiveIdentity(store) {
    if (Sync.isCloudSignedIn()) {
      const info = Sync.getUserDisplayInfo();
      return {
        name: (info && info.name) || 'User',
        sub: (info && info.email) || I.t('synced_auto'),
        avatarUrl: (info && info.avatarUrl) || '',
        isCloud: true
      };
    }
    const name = (store && store.settings && store.settings.custom_name) || I.t('local_account');
    const avatarUrl = (store && store.settings && store.settings.custom_avatar) || '';
    return {
      name: name,
      sub: I.t('offline_device'),
      avatarUrl: avatarUrl,
      isCloud: false
    };
  }

  function updateAccountIndicators(syncState) {
    const store = S.loadStore();
    const id = getActiveIdentity(store);
    const dotClass = 'status-dot ' + (syncState && syncState.status ? syncState.status : (id.isCloud ? 'synced' : 'local'));
    if ($('syncDot')) $('syncDot').className = dotClass;
    if ($('mobileSyncDot')) $('mobileSyncDot').className = dotClass;
    if ($('accountLabel')) $('accountLabel').textContent = id.name;
    if ($('accountSubLabel')) $('accountSubLabel').textContent = id.sub;
    renderAvatar($('accountAvatar'), id, id.name);
    renderAvatar($('mobileAccountAvatar'), id, id.name);
  }

  function renderAccountModal() {
    const store = S.loadStore();
    const id = getActiveIdentity(store);
    const isCloud = id.isCloud;

    $('accModeTitle').textContent = id.name;
    $('accModeSub').textContent = isCloud ? id.sub + ' • ' + I.t('synced_auto') : id.sub;
    renderAvatar($('accModalAvatar'), id, id.name);
    $('btnForceSync').classList.toggle('hidden', !isCloud);

    $('inputProfileName').value = id.name;
    const previewAvatar = draftAvatarDataUrl !== undefined ? { avatarUrl: draftAvatarDataUrl } : id;
    renderAvatar($('editProfileAvatarPreview'), previewAvatar, id.name);
    $('btnRemoveAvatar').classList.toggle('hidden', !previewAvatar.avatarUrl);

    const configured = Sync.isConfigured();
    $('cloudNotConfiguredBox').classList.toggle('hidden', configured);
    $('cloudSignedOutBox').classList.toggle('hidden', !configured || isCloud);
    $('cloudSignedInBox').classList.toggle('hidden', !configured || !isCloud);

    if (isCloud) {
      $('cloudConnectedText').textContent = I.t('cloud_connected_msg', { email: id.sub });
    } else if (configured) {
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
      listEl.innerHTML = '<div class="empty-state">' + I.t('empty_all_fixed') + '</div>';
      return;
    }
    allFixed.forEach((task) => {
      const card = document.createElement('div');
      card.className = 'task-card' + (task.is_paused ? ' is-done' : '');
      card.innerHTML =
        '<div class="task-body">' +
        '  <div class="task-title">' + escapeHtml(task.title) + (task.is_paused ? ' <span class="chip">' + I.t('status_paused') + '</span>' : '') + '</div>' +
        '  <div class="task-meta"><span class="chip">' + escapeHtml(S.getListTitle(store, task.list_id)) + '</span><span class="chip">↻ ' + escapeHtml(getRepeatLabel(task)) + '</span>' +
        (task.reminder_enabled && task.reminder_time ? '<span class="chip reminder">⏰ ' + escapeHtml(task.reminder_time) + '</span>' : '') +
        '  </div>' +
        '</div>' +
        '<div class="task-actions" style="opacity:1">' +
        '  <button type="button" class="btn btn-soft btn-xs btn-pause">' + (task.is_paused ? I.t('btn_activate') : I.t('btn_pause')) + '</button>' +
        '  <button type="button" class="task-act-btn btn-edit-f" title="' + I.t('btn_edit') + '">✎</button>' +
        '  <button type="button" class="task-act-btn delete-unlocked btn-del-f" title="' + I.t('btn_delete') + '">🗑</button>' +
        '</div>';

      card.querySelector('.btn-pause').addEventListener('click', () => {
        const fresh = S.loadStore();
        S.upsertTask(fresh, { id: task.id, is_paused: !task.is_paused }, Sync.isCloudSignedIn());
        commitStoreAndRefresh(fresh);
        renderAllFixedManageModal();
      });
      card.querySelector('.btn-edit-f').addEventListener('click', () => {
        closeModal('manageFixedModal');
        openTaskModal('fixed', task, task.list_id);
      });
      card.querySelector('.btn-del-f').addEventListener('click', () => {
        showConfirmDialog({
          title: I.t('confirm_delete_task_title'),
          message: I.t('confirm_delete_msg'),
          itemText: task.title,
          onConfirm: () => {
            const fresh = S.loadStore();
            S.deleteTask(fresh, task.id, Sync.isCloudSignedIn());
            commitStoreAndRefresh(fresh);
            renderAllFixedManageModal();
            showToast(I.t('toast_deleted'), 'success');
          }
        });
      });
      listEl.appendChild(card);
    });
  }

  function syncListColorSwatches() {
    document.querySelectorAll('#listColorPicker .color-swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-color') === editingListColor);
    });
  }

  function openListModal(existingList) {
    const isEdit = Boolean(existingList);
    $('listModalTitle').textContent = isEdit ? I.t('edit_list') : I.t('new_list');
    $('listIdInput').value = isEdit ? existingList.id : '';
    $('listTitleInput').value = isEdit ? existingList.title : '';
    editingListColor = isEdit && existingList.color ? existingList.color : 'emerald';
    syncListColorSwatches();
    openModal('listModal');
    setTimeout(() => $('listTitleInput').focus(), 40);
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
    const names = I.getDayNames();
    document.querySelectorAll('#customDaysWrap .day-chip').forEach((btn) => {
      const d = Number(btn.getAttribute('data-day'));
      btn.textContent = names[d];
      btn.classList.toggle('active', editingCustomDays.includes(d));
    });
  }

  function syncReminderBox(enabled) {
    const box = $('reminderTimeBox');
    const hint = $('remHintText');
    if (box) box.classList.toggle('hidden', !enabled);
    if (hint) hint.classList.toggle('hidden', enabled);
    syncQuickTimePills();
  }

  function syncQuickDatePills() {
    const val = $('taskScheduledDate').value;
    const today = S.toLocalDateStr(new Date());
    const tomorrow = S.addDays(today, 1);
    const nextWeek = S.addDays(today, 7);
    document.querySelectorAll('#quickDatePills .quick-pill').forEach((btn) => {
      const key = btn.getAttribute('data-qdate');
      const target = key === 'today' ? today : key === 'tomorrow' ? tomorrow : nextWeek;
      btn.classList.toggle('active', val === target);
    });
  }

  function syncQuickTimePills() {
    const val = $('taskReminderTime').value;
    document.querySelectorAll('#quickTimePills .quick-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-qtime') === val);
    });
  }

  function openTaskModal(defaultCategory, existingTask, preferredListId) {
    const store = S.loadStore();
    const isEdit = Boolean(existingTask);
    $('taskModalTitle').textContent = isEdit ? I.t('modal_task_edit') : I.t('modal_task_new');
    $('taskIdInput').value = isEdit ? existingTask.id : '';
    $('taskTitleInput').value = isEdit ? existingTask.title : '';
    $('taskNotesInput').value = isEdit ? existingTask.notes || '' : '';

    const listSelect = $('taskListSelect');
    const selectField = $('taskListSelectField');
    const inlineField = $('taskInlineNewListField');
    const inlineInput = $('taskInlineNewListInput');

    if (store.lists.length === 0) {
      selectField.classList.add('hidden');
      inlineField.classList.remove('hidden');
      inlineInput.value = '';
      inlineInput.required = true;
    } else {
      selectField.classList.remove('hidden');
      inlineField.classList.add('hidden');
      inlineInput.required = false;
      listSelect.innerHTML = '';
      store.lists.forEach((l) => {
        const opt = document.createElement('option');
        opt.value = l.id;
        opt.textContent = l.title;
        listSelect.appendChild(opt);
      });
      const targetList = (isEdit && existingTask.list_id) || preferredListId || store.lists[0].id;
      listSelect.value = store.lists.some((l) => l.id === targetList) ? targetList : store.lists[0].id;
    }

    const remOn = isEdit ? Boolean(existingTask.reminder_enabled) : false;
    $('taskReminderEnabled').checked = remOn;
    $('taskReminderTime').value = isEdit && existingTask.reminder_time ? existingTask.reminder_time : '09:00';
    syncReminderBox(remOn);

    const cat = isEdit ? existingTask.category : (defaultCategory || 'temporary');
    setTaskModalCategory(cat);
    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => { btn.disabled = isEdit; });

    $('taskRepeatRule').value = isEdit ? existingTask.repeat_rule || 'daily' : 'daily';
    editingCustomDays = isEdit && Array.isArray(existingTask.days_of_week) ? existingTask.days_of_week.slice() : [1, 2, 3, 4, 5];
    $('customDaysWrap').classList.toggle('hidden', $('taskRepeatRule').value !== 'custom');
    syncCustomDayChips();

    $('taskScheduledDate').value = isEdit && existingTask.scheduled_date ? existingTask.scheduled_date : selectedDate;
    syncQuickDatePills();
    const lockMode = store.settings.temporary_lock_mode;
    $('perTaskLockRow').classList.toggle('hidden', lockMode !== 'per_task');
    $('strictLockInfo').classList.toggle('hidden', lockMode === 'unlocked');
    $('taskLockUntilDone').checked = isEdit ? Boolean(existingTask.lock_until_done) : true;

    openModal('taskModal');
    setTimeout(() => $('taskTitleInput').focus(), 40);
  }

  function openSettingsModal() {
    const store = S.loadStore();
    $('settingLanguage').value = store.settings.language === 'en' ? 'en' : 'id';
    $('settingTempLockMode').value = store.settings.temporary_lock_mode;
    $('settingAutoCleanDone').checked = Boolean(store.settings.auto_clean_done_temporary);
    $('settingSoundEnabled').checked = Boolean(store.settings.sound_enabled);
    $('settingSnoozeMinutes').value = String(store.settings.snooze_minutes || 15);
    $('settingLaunchOnBoot').checked = Boolean(store.settings.launch_on_boot);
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
    const titles = {
      today: 'Markly',
      upcoming: I.t('upcoming_tab'),
      stats: I.t('stats')
    };
    if ($('mobileHeaderTitle')) $('mobileHeaderTitle').textContent = titles[tab] || 'Markly';
  }

  function renderAll() {
    const store = S.loadStore();
    I.setLang(store.settings.language || 'id');
    I.applyDomTranslations(document);
    applyTheme(store.settings.theme);
    renderDashboard(store);
    renderLists(store);
    updateAccountIndicators();
    syncCustomDayChips();
    setMobileTab(activeMobileTab);
  }

  function toggleTheme() {
    const store = S.loadStore();
    store.settings.theme = store.settings.theme === 'dark' ? 'light' : 'dark';
    if (Sync.isCloudSignedIn()) S.queueOutbox(store, { type: 'upsert_settings' });
    commitStoreAndRefresh(store);
  }

  function compressAvatarFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read error'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const size = 160;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          const sx = Math.floor((img.width - minSide) / 2);
          const sy = Math.floor((img.height - minSide) / 2);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function handleAvatarInput(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    compressAvatarFile(file)
      .then((dataUrl) => {
        draftAvatarDataUrl = dataUrl;
        const name = $('inputProfileName').value.trim() || 'P';
        renderAvatar($('editProfileAvatarPreview'), { avatarUrl: dataUrl }, name);
        $('btnRemoveAvatar').classList.remove('hidden');
      })
      .catch(() => showToast(I.t('toast_avatar_too_big'), 'warn'))
      .finally(() => { e.target.value = ''; });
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

    $('btnConfirmOk').addEventListener('click', () => {
      const fn = pendingConfirmAction;
      pendingConfirmAction = null;
      closeModal('confirmModal');
      if (typeof fn === 'function') fn();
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
      const preferred = activeMobileListFilter !== 'all' ? activeMobileListFilter : null;
      openTaskModal('temporary', null, preferred);
    });

    $('sidebarOverdueRow').addEventListener('click', () => {
      selectedDate = S.toLocalDateStr(new Date());
      renderAll();
      const firstOverdue = document.querySelector('.task-card.is-overdue');
      if (firstOverdue) firstOverdue.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    $('btnAddList').addEventListener('click', () => openListModal(null));
    $('btnAddTask').addEventListener('click', () => openTaskModal('temporary', null, null));

    $('btnManageFixed').addEventListener('click', () => {
      renderAllFixedManageModal();
      openModal('manageFixedModal');
    });

    document.querySelectorAll('#listColorPicker .color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingListColor = btn.getAttribute('data-color');
        syncListColorSwatches();
      });
    });

    $('listForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const store = S.loadStore();
      const id = $('listIdInput').value;
      const title = $('listTitleInput').value.trim();
      if (!title) return;
      if (id) {
        S.updateList(store, id, { title: title, color: editingListColor });
      } else {
        S.createList(store, { title: title, color: editingListColor });
      }
      S.saveStore(store);
      if (Sync.isCloudSignedIn()) Sync.syncCustomLists(store.lists);
      renderAll();
      closeModal('listModal');
      showToast(I.t('toast_list_saved'), 'success');
    });

    document.querySelectorAll('#categorySegmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => { if (!btn.disabled) setTaskModalCategory(btn.getAttribute('data-cat')); });
    });
    $('taskReminderEnabled').addEventListener('change', (e) => {
      syncReminderBox(e.target.checked);
    });
    [$('taskReminderTime'), $('taskScheduledDate')].forEach((pickerEl) => {
      if (!pickerEl) return;
      pickerEl.addEventListener('click', () => {
        if (typeof pickerEl.showPicker === 'function') {
          try { pickerEl.showPicker(); } catch (err) {}
        }
      });
    });
    $('taskReminderTime').addEventListener('change', syncQuickTimePills);
    $('taskScheduledDate').addEventListener('change', syncQuickDatePills);

    document.querySelectorAll('#quickDatePills .quick-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const today = S.toLocalDateStr(new Date());
        const key = btn.getAttribute('data-qdate');
        $('taskScheduledDate').value = key === 'today' ? today : key === 'tomorrow' ? S.addDays(today, 1) : S.addDays(today, 7);
        syncQuickDatePills();
      });
    });

    document.querySelectorAll('#quickTimePills .quick-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('taskReminderTime').value = btn.getAttribute('data-qtime');
        syncQuickTimePills();
      });
    });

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
      let listId = $('taskListSelect').value;
      let listsUpdated = false;
      if (store.lists.length === 0) {
        const inlineTitle = $('taskInlineNewListInput').value.trim() || I.t('default_list_title');
        const created = S.createList(store, { title: inlineTitle, color: 'emerald' });
        listId = created ? created.id : null;
        listsUpdated = true;
      }

      const id = $('taskIdInput').value || undefined;
      const category = $('taskCategoryInput').value;
      const reminderOn = $('taskReminderEnabled').checked;
      const payload = {
        id: id,
        list_id: listId,
        category: category,
        title: $('taskTitleInput').value.trim(),
        notes: $('taskNotesInput').value.trim(),
        priority: 'medium',
        reminder_enabled: reminderOn,
        reminder_time: reminderOn ? $('taskReminderTime').value : null,
        repeat_rule: $('taskRepeatRule').value,
        days_of_week: editingCustomDays.slice(),
        scheduled_date: category === 'temporary' ? $('taskScheduledDate').value : null,
        lock_until_done: $('taskLockUntilDone').checked
      };
      if (!payload.title) return;
      S.upsertTask(store, payload, Sync.isCloudSignedIn());
      if (listsUpdated && Sync.isCloudSignedIn()) Sync.syncCustomLists(store.lists);
      commitStoreAndRefresh(store);
      closeModal('taskModal');
      showToast(id ? I.t('toast_updated') : I.t('toast_added'), 'success');
    });

    const openAcc = () => {
      draftAvatarDataUrl = undefined;
      renderAccountModal();
      openModal('accountModal');
    };
    $('btnAccountPill').addEventListener('click', openAcc);
    $('btnMobileAccount').addEventListener('click', openAcc);

    $('inputProfileAvatar').addEventListener('change', handleAvatarInput);
    $('inputProfileAvatarBtn').addEventListener('change', handleAvatarInput);

    $('btnRemoveAvatar').addEventListener('click', () => {
      draftAvatarDataUrl = '';
      const name = $('inputProfileName').value.trim() || 'P';
      renderAvatar($('editProfileAvatarPreview'), null, name);
      $('btnRemoveAvatar').classList.add('hidden');
    });

    $('btnSaveProfile').addEventListener('click', async () => {
      const btn = $('btnSaveProfile');
      const newName = $('inputProfileName').value.trim();
      btn.disabled = true;
      try {
        if (Sync.isCloudSignedIn()) {
          const updates = { name: newName };
          if (draftAvatarDataUrl !== undefined) updates.avatarUrl = draftAvatarDataUrl;
          await Sync.updateUserProfile(updates);
        } else {
          const store = S.loadStore();
          store.settings.custom_name = newName;
          if (draftAvatarDataUrl !== undefined) store.settings.custom_avatar = draftAvatarDataUrl;
          S.saveStore(store);
        }
        draftAvatarDataUrl = undefined;
        renderAll();
        renderAccountModal();
        showToast(I.t('toast_profile_saved'), 'success');
      } catch (err) {
        showToast(err.message || I.t('toast_avatar_too_big'), 'warn');
      } finally {
        btn.disabled = false;
      }
    });

    $('btnForceSync').addEventListener('click', async () => {
      const ok = await Sync.syncNow();
      showToast(ok ? I.t('toast_synced') : I.t('toast_sync_failed'), ok ? 'success' : 'warn');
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
          btn.textContent = I.t('btn_processing');
        }
        try {
          const res = await Sync.smartSignInOrUp(email, password, name);
          if (res.mode === 'confirm_needed') {
            showToast(I.t('toast_confirm_needed'), 'warn');
          } else {
            Reminders.resetAccountReminders();
            closeModal('accountModal');
            showToast(I.t('toast_login_ok'), 'success');
          }
        } catch (err) {
          showToast(err.message || I.t('toast_login_fail'), 'warn');
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = I.t('btn_login_sync');
          }
        }
      });
    }

    $('btnCloudSignOut').addEventListener('click', async () => {
      await Sync.signOut();
      Reminders.resetAccountReminders();
      draftAvatarDataUrl = undefined;
      renderAccountModal();
      showToast(I.t('toast_signed_out'), 'success');
    });

    $('btnOpenSettings').addEventListener('click', openSettingsModal);
    $('btnOpenSettingsMobile').addEventListener('click', openSettingsModal);
    $('btnTestReminder').addEventListener('click', () => Reminders.testAlert());

    $('btnCheckUpdateNow').addEventListener('click', async () => {
      const res = await Updater.checkNow(true);
      if (res && res.message) showToast(res.message, res.status === 'error' ? 'warn' : 'success');
    });

    $('settingLanguage').addEventListener('change', (e) => {
      const lang = e.target.value === 'en' ? 'en' : 'id';
      const store = S.loadStore();
      store.settings.language = lang;
      S.saveStore(store);
      renderAll();
    });

    $('btnSaveSettings').addEventListener('click', async () => {
      const store = S.loadStore();
      const lang = $('settingLanguage').value === 'en' ? 'en' : 'id';
      store.settings.language = lang;
      store.settings.temporary_lock_mode = $('settingTempLockMode').value;
      store.settings.auto_clean_done_temporary = $('settingAutoCleanDone').checked;
      store.settings.sound_enabled = $('settingSoundEnabled').checked;
      store.settings.snooze_minutes = Number($('settingSnoozeMinutes').value || 15);
      store.settings.launch_on_boot = $('settingLaunchOnBoot').checked;

      if (global.electronAPI && typeof global.electronAPI.setLaunchOnBoot === 'function') {
        global.electronAPI.setLaunchOnBoot(store.settings.launch_on_boot);
      }

      if (Sync.isCloudSignedIn()) {
        S.queueOutbox(store, { type: 'upsert_settings' });
        Sync.updateUserProfile({ language: lang }).catch(() => {});
      }
      commitStoreAndRefresh(store);
      closeModal('settingsModal');
      showToast(I.t('toast_saved'), 'success');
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
          if (!Array.isArray(parsed.tasks)) throw new Error('Invalid file');
          const store = S.loadStore();
          store.lists = Array.isArray(parsed.lists) ? parsed.lists : [];
          store.tasks = parsed.tasks;
          store.taskLogs = parsed.taskLogs || {};
          if (parsed.settings) store.settings = Object.assign({}, store.settings, parsed.settings);
          S.ensureListsForExistingTasks(store);
          commitStoreAndRefresh(store);
          closeModal('settingsModal');
          showToast(I.t('toast_import_ok'), 'success');
        } catch (err) {
          showToast(I.t('toast_import_fail', { err: err.message }), 'warn');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    global.addEventListener('resize', () => renderLists(S.loadStore()));
  }

  async function bootstrap() {
    const store = S.loadStore();
    S.runAutoCleanDoneTemporary(store, false);
    S.ensureListsForExistingTasks(store);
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
        showToast(I.t('toast_done'), 'success');
      },
      onSnooze: (mins) => showToast(I.t('toast_snoozed', { mins: mins }), 'success'),
      onNextReminderChanged: updateNextReminderDisplay
    });

    Updater.init();

    await Sync.init({
      onDataUpdated: () => {
        const latest = S.loadStore();
        S.runAutoCleanDoneTemporary(latest, Sync.isCloudSignedIn());
        S.ensureListsForExistingTasks(latest);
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
