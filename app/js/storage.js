/**
 * Markly Offline-First Storage, Multi-User Profile Isolation & Business Logic
 */
(function (global) {
  'use strict';

  const PROFILES_KEY = 'markly_profiles_v1';
  const ACTIVE_ACCOUNT_KEY = 'markly_active_account_v1';
  const DEVICE_ID_KEY = 'markly_device_id_v1';
  const CLOUD_CREDS_KEY = 'markly_cloud_creds_v1';
  const FIRED_REMINDERS_PREFIX = 'markly_fired_v1_';
  const DATA_PREFIX = 'markly_data_v1_';

  const DEFAULT_SETTINGS = {
    theme: 'dark',
    language: 'id',
    custom_name: '',
    custom_avatar: '',
    temporary_lock_mode: 'strict', // 'strict' | 'per_task' | 'unlocked'
    auto_clean_done_temporary: false,
    sound_enabled: true,
    snooze_minutes: 15,
    launch_on_boot: false
  };

  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function toLocalDateStr(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function parseLocalDate(dateStr) {
    const parts = String(dateStr).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 0, 0, 0, 0);
  }

  function addDays(dateStr, delta) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + delta);
    return toLocalDateStr(d);
  }

  function getDayOfWeek(dateStr) {
    return parseLocalDate(dateStr).getDay();
  }

  function formatFriendlyDate(dateStr) {
    const today = toLocalDateStr(new Date());
    const tomorrow = addDays(today, 1);
    const yesterday = addDays(today, -1);
    const d = parseLocalDate(dateStr);
    const I = global.MarklyI18n;
    const dayNames = I ? I.getDayNames() : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const monthNames = I ? I.getMonthNames() : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const base = dayNames[d.getDay()] + ', ' + d.getDate() + ' ' + monthNames[d.getMonth()] + ' ' + d.getFullYear();
    if (dateStr === today) return (I ? I.t('today') : 'Hari Ini') + ' • ' + base;
    if (dateStr === tomorrow) return (I ? I.t('tomorrow') : 'Besok') + ' • ' + base;
    if (dateStr === yesterday) return (I ? I.t('yesterday') : 'Kemarin') + ' • ' + base;
    return base;
  }

  function formatShortDate(dateStr) {
    const today = toLocalDateStr(new Date());
    const I = global.MarklyI18n;
    if (dateStr === today) return I ? I.t('today') : 'Hari Ini';
    if (dateStr === addDays(today, 1)) return I ? I.t('tomorrow') : 'Besok';
    if (dateStr === addDays(today, -1)) return I ? I.t('yesterday') : 'Kemarin';
    const d = parseLocalDate(dateStr);
    const monthNames = I ? I.getMonthNames() : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return d.getDate() + ' ' + monthNames[d.getMonth()];
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error('Storage write failed:', e);
    }
  }

  function getProfiles() {
    let profiles = readJson(PROFILES_KEY, null);
    if (!Array.isArray(profiles) || profiles.length === 0) {
      profiles = [{ id: 'local_personal', name: 'Personal' }];
      writeJson(PROFILES_KEY, profiles);
    }
    return profiles;
  }

  function createProfile(name) {
    const clean = String(name || '').trim().slice(0, 30);
    if (!clean) return null;
    const profiles = getProfiles();
    const id = 'local_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const profile = { id: id, name: clean };
    profiles.push(profile);
    writeJson(PROFILES_KEY, profiles);
    return profile;
  }

  function getActiveAccountKey() {
    const saved = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
    if (saved) return saved;
    const first = getProfiles()[0].id;
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, first);
    return first;
  }

  function setActiveAccountKey(key) {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, key);
  }

  function getCloudCreds() {
    const cfg = global.MARKLY_CONFIG || {};
    return {
      supabaseUrl: (cfg.supabaseUrl || '').trim(),
      supabaseAnonKey: (cfg.supabaseAnonKey || '').trim(),
      githubRepo: (cfg.githubRepo || '').trim()
    };
  }

  function saveCloudCreds(creds) {
    writeJson(CLOUD_CREDS_KEY, {
      supabaseUrl: (creds.supabaseUrl || '').trim(),
      supabaseAnonKey: (creds.supabaseAnonKey || '').trim(),
      githubRepo: (creds.githubRepo || '').trim()
    });
  }

  const LIST_COLORS = ['emerald', 'sky', 'amber', 'violet', 'rose'];

  function getEmptyStore() {
    return {
      lists: [],
      tasks: [],
      taskLogs: {},
      settings: Object.assign({}, DEFAULT_SETTINGS),
      outbox: [],
      lastSyncAt: null
    };
  }

  function loadStore(accountKey) {
    const key = accountKey || getActiveAccountKey();
    const data = readJson(DATA_PREFIX + key, null);
    if (!data || typeof data !== 'object') {
      const fresh = getEmptyStore();
      writeJson(DATA_PREFIX + key, fresh);
      return fresh;
    }
    return {
      lists: Array.isArray(data.lists) ? data.lists : [],
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      taskLogs: data.taskLogs && typeof data.taskLogs === 'object' ? data.taskLogs : {},
      settings: Object.assign({}, DEFAULT_SETTINGS, data.settings || {}),
      outbox: Array.isArray(data.outbox) ? data.outbox : [],
      lastSyncAt: data.lastSyncAt || null
    };
  }

  function createList(store, payload) {
    const title = String((payload && payload.title) || '').trim().slice(0, 60);
    if (!title) return null;
    const color = LIST_COLORS.includes(payload && payload.color) ? payload.color : LIST_COLORS[store.lists.length % LIST_COLORS.length];
    const list = {
      id: 'lst_' + generateId(),
      title: title,
      color: color,
      created_at: new Date().toISOString()
    };
    store.lists.push(list);
    return list;
  }

  function updateList(store, listId, payload) {
    const idx = store.lists.findIndex((l) => l.id === listId);
    if (idx === -1) return null;
    const title = payload && payload.title !== undefined ? String(payload.title).trim().slice(0, 60) : store.lists[idx].title;
    if (!title) return null;
    const color = payload && LIST_COLORS.includes(payload.color) ? payload.color : store.lists[idx].color;
    store.lists[idx] = Object.assign({}, store.lists[idx], { title: title, color: color });
    return store.lists[idx];
  }

  function deleteList(store, listId, isCloudActive) {
    const listTasks = getActiveTasks(store).filter((t) => t.list_id === listId);
    const hasLocked = listTasks.some((t) => t.category === 'temporary' && !canDeleteTemporaryTask(t, store.settings));
    if (hasLocked) {
      return { ok: false, reason: 'has_locked_tasks' };
    }
    const now = new Date().toISOString();
    store.tasks = store.tasks.map((t) => {
      if (!t.deleted_at && t.list_id === listId) {
        if (isCloudActive) {
          queueOutbox(store, { type: 'upsert_task', taskId: t.id });
        }
        return Object.assign({}, t, { deleted_at: now, updated_at: now });
      }
      return t;
    });
    store.lists = store.lists.filter((l) => l.id !== listId);
    return { ok: true };
  }

  function ensureListsForExistingTasks(store) {
    const active = getActiveTasks(store);
    if (active.length === 0) return false;
    let changed = false;
    if (!Array.isArray(store.lists)) {
      store.lists = [];
      changed = true;
    }
    if (store.lists.length === 0) {
      const I = global.MarklyI18n;
      createList(store, {
        title: I ? I.t('default_list_title') : 'Daftar Saya',
        color: 'emerald'
      });
      changed = true;
    }
    const validIds = new Set(store.lists.map((l) => l.id));
    const fallbackId = store.lists[0].id;
    store.tasks.forEach((t) => {
      if (!t.deleted_at && (!t.list_id || !validIds.has(t.list_id))) {
        t.list_id = fallbackId;
        changed = true;
      }
    });
    return changed;
  }

  function getListTitle(store, listId) {
    const found = Array.isArray(store.lists) ? store.lists.find((l) => l.id === listId) : null;
    return found ? found.title : 'Markly';
  }

  function packNotesWithListId(notes, listId) {
    const clean = String(notes || '');
    if (!listId) return clean;
    return '[[list:' + listId + ']]\n' + clean;
  }

  function unpackNotesWithListId(rawNotes) {
    const text = String(rawNotes || '');
    const m = text.match(/^\[\[list:([^\]]+)\]\]\r?\n?/);
    if (!m) {
      return { listId: null, cleanNotes: text };
    }
    return {
      listId: m[1].trim(),
      cleanNotes: text.slice(m[0].length)
    };
  }

  function saveStore(store, accountKey) {
    const key = accountKey || getActiveAccountKey();
    writeJson(DATA_PREFIX + key, store);
  }

  function queueOutbox(store, entry) {
    store.outbox.push(Object.assign({ queued_at: new Date().toISOString() }, entry));
  }

  function isFixedScheduledOnDate(task, dateStr, ignoreCreatedBoundary) {
    if (!task || task.deleted_at || task.category !== 'fixed' || task.is_paused) return false;
    if (!ignoreCreatedBoundary && task.created_at) {
      const createdDate = toLocalDateStr(new Date(task.created_at));
      if (dateStr < createdDate) return false;
    }
    const dow = getDayOfWeek(dateStr);
    const rule = task.repeat_rule || 'daily';
    if (rule === 'daily') return true;
    if (rule === 'weekdays') return dow >= 1 && dow <= 5;
    if (rule === 'weekends') return dow === 0 || dow === 6;
    if (rule === 'custom') {
      const days = Array.isArray(task.days_of_week) ? task.days_of_week : [];
      return days.includes(dow);
    }
    return false;
  }

  function getFixedLog(store, taskId, dateStr) {
    return store.taskLogs[taskId + '_' + dateStr] || null;
  }

  function canDeleteTemporaryTask(task, settings) {
    if (!task || task.category !== 'temporary') return true;
    const mode = (settings && settings.temporary_lock_mode) || 'strict';
    if (mode === 'unlocked') return true;
    if (mode === 'per_task') {
      return !task.lock_until_done || Boolean(task.is_done);
    }
    // 'strict' default: only deletable once status is done ("Sudah dikerjakan")
    return Boolean(task.is_done);
  }

  function upsertTask(store, payload, isCloudActive) {
    const now = new Date().toISOString();
    let task;
    if (payload.id) {
      const idx = store.tasks.findIndex((t) => t.id === payload.id);
      if (idx === -1) return null;
      task = Object.assign({}, store.tasks[idx], payload, { updated_at: now });
      store.tasks[idx] = task;
    } else {
      task = {
        id: generateId(),
        list_id: payload.list_id || (store.lists[0] && store.lists[0].id) || null,
        title: String(payload.title || '').trim(),
        notes: String(payload.notes || '').trim(),
        category: payload.category === 'fixed' ? 'fixed' : 'temporary',
        priority: payload.priority || 'medium',
        reminder_enabled: Boolean(payload.reminder_enabled && payload.reminder_time),
        reminder_time: payload.reminder_time || null,
        repeat_rule: payload.repeat_rule || 'daily',
        days_of_week: Array.isArray(payload.days_of_week) ? payload.days_of_week : [0, 1, 2, 3, 4, 5, 6],
        is_paused: Boolean(payload.is_paused),
        scheduled_date: payload.category === 'fixed' ? null : (payload.scheduled_date || toLocalDateStr(new Date())),
        is_done: Boolean(payload.is_done),
        completed_at: payload.is_done ? now : null,
        lock_until_done: payload.lock_until_done !== undefined ? Boolean(payload.lock_until_done) : true,
        created_at: now,
        updated_at: now,
        deleted_at: null
      };
      store.tasks.push(task);
    }
    if (isCloudActive) {
      queueOutbox(store, { type: 'upsert_task', taskId: task.id });
    }
    return task;
  }

  function toggleFixedStatus(store, taskId, dateStr, targetStatus, isCloudActive) {
    const logId = taskId + '_' + dateStr;
    const now = new Date().toISOString();
    const existing = store.taskLogs[logId];

    if (existing && existing.status === targetStatus) {
      delete store.taskLogs[logId];
      if (isCloudActive) {
        queueOutbox(store, { type: 'delete_log', logId: logId });
      }
      return null;
    }

    const logObj = {
      id: logId,
      task_id: taskId,
      log_date: dateStr,
      status: targetStatus, // 'done' | 'skipped'
      completed_at: now,
      updated_at: now
    };
    store.taskLogs[logId] = logObj;
    if (isCloudActive) {
      queueOutbox(store, { type: 'upsert_log', logId: logId });
    }
    return logObj;
  }

  function toggleTemporaryDone(store, taskId, isCloudActive) {
    const idx = store.tasks.findIndex((t) => t.id === taskId && !t.deleted_at);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    const current = store.tasks[idx];
    const nextDone = !current.is_done;
    const updated = Object.assign({}, current, {
      is_done: nextDone,
      completed_at: nextDone ? now : null,
      updated_at: now
    });
    store.tasks[idx] = updated;
    if (isCloudActive) {
      queueOutbox(store, { type: 'upsert_task', taskId: updated.id });
    }
    return updated;
  }

  function deleteTask(store, taskId, isCloudActive) {
    const idx = store.tasks.findIndex((t) => t.id === taskId && !t.deleted_at);
    if (idx === -1) return { ok: false, reason: 'not_found' };
    const task = store.tasks[idx];
    if (task.category === 'temporary' && !canDeleteTemporaryTask(task, store.settings)) {
      return { ok: false, reason: 'locked_until_done' };
    }
    const now = new Date().toISOString();
    store.tasks[idx] = Object.assign({}, task, {
      deleted_at: now,
      updated_at: now
    });
    if (isCloudActive) {
      queueOutbox(store, { type: 'upsert_task', taskId: task.id });
    }
    return { ok: true, task: store.tasks[idx] };
  }

  function clearDoneTemporaryTasks(store, listId, isCloudActive) {
    const now = new Date().toISOString();
    let count = 0;
    store.tasks = store.tasks.map((t) => {
      if (t.deleted_at || t.category !== 'temporary' || !t.is_done) return t;
      if (!listId || t.list_id === listId) {
        count++;
        if (isCloudActive) {
          queueOutbox(store, { type: 'upsert_task', taskId: t.id });
        }
        return Object.assign({}, t, { deleted_at: now, updated_at: now });
      }
      return t;
    });
    return count;
  }

  function runAutoCleanDoneTemporary(store, isCloudActive) {
    if (!store.settings.auto_clean_done_temporary) return 0;
    const today = toLocalDateStr(new Date());
    const now = new Date().toISOString();
    let cleaned = 0;
    store.tasks = store.tasks.map((t) => {
      if (t.deleted_at || t.category !== 'temporary' || !t.is_done) return t;
      const doneDate = t.completed_at ? toLocalDateStr(new Date(t.completed_at)) : t.scheduled_date;
      if (t.scheduled_date < today && doneDate < today) {
        cleaned++;
        if (isCloudActive) {
          queueOutbox(store, { type: 'upsert_task', taskId: t.id });
        }
        return Object.assign({}, t, { deleted_at: now, updated_at: now });
      }
      return t;
    });
    return cleaned;
  }

  function getActiveTasks(store) {
    return store.tasks.filter((t) => !t.deleted_at);
  }

  function getFixedTasksForDate(store, dateStr, isViewingTodayOrFuture) {
    return getActiveTasks(store)
      .filter((t) => isFixedScheduledOnDate(t, dateStr, isViewingTodayOrFuture))
      .sort((a, b) => comparePriorityAndTime(a, b));
  }

  function getTemporaryTasksForDate(store, dateStr) {
    return getActiveTasks(store)
      .filter((t) => t.category === 'temporary' && t.scheduled_date === dateStr)
      .sort((a, b) => Number(a.is_done) - Number(b.is_done) || comparePriorityAndTime(a, b));
  }

  function getOverdueTemporaryTasks(store, referenceDateStr) {
    return getActiveTasks(store)
      .filter((t) => t.category === 'temporary' && !t.is_done && t.scheduled_date && t.scheduled_date < referenceDateStr)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || comparePriorityAndTime(a, b));
  }

  function getUpcomingTemporaryTasks(store, fromDateStr, daysAhead) {
    const maxDate = addDays(fromDateStr, daysAhead || 7);
    return getActiveTasks(store)
      .filter((t) => t.category === 'temporary' && t.scheduled_date > fromDateStr && t.scheduled_date <= maxDate)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || comparePriorityAndTime(a, b));
  }

  function getTasksForListOnDate(store, listId, dateStr) {
    const today = toLocalDateStr(new Date());
    const result = [];
    const seenIds = new Set();

    // 1. Overdue one-time tasks in this list when viewing today
    if (dateStr === today) {
      getOverdueTemporaryTasks(store, today)
        .filter((t) => t.list_id === listId)
        .forEach((t) => {
          seenIds.add(t.id);
          result.push({ task: t, isDone: false, isSkipped: false, isOverdue: true });
        });
    }

    // 2. Repeating tasks scheduled for dateStr
    getFixedTasksForDate(store, dateStr, dateStr >= today)
      .filter((t) => t.list_id === listId)
      .forEach((t) => {
        const log = getFixedLog(store, t.id, dateStr);
        result.push({
          task: t,
          isDone: Boolean(log && log.status === 'done'),
          isSkipped: Boolean(log && log.status === 'skipped'),
          isOverdue: false
        });
      });

    // 3. One-time tasks scheduled for dateStr
    getTemporaryTasksForDate(store, dateStr)
      .filter((t) => t.list_id === listId && !seenIds.has(t.id))
      .forEach((t) => {
        result.push({
          task: t,
          isDone: Boolean(t.is_done),
          isSkipped: false,
          isOverdue: !t.is_done && t.scheduled_date < today
        });
      });

    // Sort: overdue first, then pending sorted by time/priority, then done/skipped
    return result.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      const aDone = Number(a.isDone || a.isSkipped);
      const bDone = Number(b.isDone || b.isSkipped);
      if (aDone !== bDone) return aDone - bDone;
      return comparePriorityAndTime(a.task, b.task);
    });
  }

  function comparePriorityAndTime(a, b) {
    const prioWeight = { high: 0, medium: 1, low: 2 };
    const ta = a.reminder_enabled && a.reminder_time ? a.reminder_time : '99:99';
    const tb = b.reminder_enabled && b.reminder_time ? b.reminder_time : '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    return (prioWeight[a.priority] ?? 1) - (prioWeight[b.priority] ?? 1);
  }

  function getDaySummary(store, dateStr) {
    const today = toLocalDateStr(new Date());
    const fixed = getFixedTasksForDate(store, dateStr, dateStr >= today);
    let fixedDone = 0;
    let fixedActiveCount = 0;
    for (const f of fixed) {
      const log = getFixedLog(store, f.id, dateStr);
      if (log && log.status === 'skipped') continue;
      fixedActiveCount++;
      if (log && log.status === 'done') fixedDone++;
    }

    const temp = getTemporaryTasksForDate(store, dateStr);
    const tempDone = temp.filter((t) => t.is_done).length;
    const total = fixedActiveCount + temp.length;
    const done = fixedDone + tempDone;
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      total: total,
      done: done,
      fixedTotal: fixedActiveCount,
      fixedDone: fixedDone,
      tempTotal: temp.length,
      tempDone: tempDone,
      percent: percent
    };
  }

  function calculateFixedStreak(store, todayStr) {
    let streak = 0;
    for (let offset = 0; offset < 365; offset++) {
      const d = addDays(todayStr, -offset);
      const scheduled = getFixedTasksForDate(store, d, offset === 0);
      if (scheduled.length === 0) continue;

      const active = scheduled.filter((t) => {
        const log = getFixedLog(store, t.id, d);
        return !(log && log.status === 'skipped');
      });
      if (active.length === 0) continue;

      const allDone = active.every((t) => {
        const log = getFixedLog(store, t.id, d);
        return log && log.status === 'done';
      });

      if (allDone) {
        streak++;
      } else if (offset === 0) {
        // Today is still in progress; keep counting from yesterday
        continue;
      } else {
        break;
      }
    }
    return streak;
  }

  function getWeeklyConsistency(store, endDateStr) {
    const I = global.MarklyI18n;
    const dayNames = I ? I.getDayNames() : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const result = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(endDateStr, -i);
      const summary = getDaySummary(store, d);
      result.push({
        date: d,
        label: dayNames[getDayOfWeek(d)],
        percent: summary.percent,
        total: summary.total
      });
    }
    return result;
  }

  function getFiredMap(accountKey) {
    return readJson(FIRED_REMINDERS_PREFIX + (accountKey || getActiveAccountKey()), {});
  }

  function setFiredMap(map, accountKey) {
    // Prune older than 3 days to keep localStorage tidy
    const cutoff = addDays(toLocalDateStr(new Date()), -3);
    const cleaned = {};
    for (const [k, v] of Object.entries(map || {})) {
      if (v && v >= cutoff) cleaned[k] = v;
    }
    writeJson(FIRED_REMINDERS_PREFIX + (accountKey || getActiveAccountKey()), cleaned);
  }

  function getDeviceId() {
    let devId = localStorage.getItem(DEVICE_ID_KEY);
    if (!devId) {
      devId = 'DEV-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      localStorage.setItem(DEVICE_ID_KEY, devId);
    }
    return devId;
  }

  global.MarklyStorage = {
    DEFAULT_SETTINGS,
    LIST_COLORS,
    generateId,
    getDeviceId,
    toLocalDateStr,
    parseLocalDate,
    addDays,
    getDayOfWeek,
    formatFriendlyDate,
    formatShortDate,
    getProfiles,
    createProfile,
    getActiveAccountKey,
    setActiveAccountKey,
    getCloudCreds,
    saveCloudCreds,
    loadStore,
    saveStore,
    createList,
    updateList,
    deleteList,
    ensureListsForExistingTasks,
    getListTitle,
    packNotesWithListId,
    unpackNotesWithListId,
    queueOutbox,
    isFixedScheduledOnDate,
    getFixedLog,
    canDeleteTemporaryTask,
    upsertTask,
    toggleFixedStatus,
    toggleTemporaryDone,
    deleteTask,
    clearDoneTemporaryTasks,
    runAutoCleanDoneTemporary,
    getActiveTasks,
    getFixedTasksForDate,
    getTemporaryTasksForDate,
    getOverdueTemporaryTasks,
    getUpcomingTemporaryTasks,
    getTasksForListOnDate,
    getDaySummary,
    calculateFixedStreak,
    getWeeklyConsistency,
    getFiredMap,
    setFiredMap
  };
})(window);

