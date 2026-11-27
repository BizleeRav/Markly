/**
 * Markly Reminder Engine
 * - Evaluates Fixed & Temporary reminders
 * - Plays gentle Web Audio chime
 * - Dispatches Electron Windows notifications & Android AlarmManager exact alarms
 * - Cancels alarms across devices when a task is checked done
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  let intervalId = null;
  let activeTaskRef = null;
  let audioCtx = null;
  let snoozedMap = {}; // taskId -> triggerEpochMs
  let callbacks = {
    onMarkDone: null,
    onSnooze: null,
    onNextReminderChanged: null
  };

  function hashToInt(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h) % 2000000000;
  }

  function playChime() {
    try {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6 warm chime
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.55);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.6);
      });
    } catch (e) {}
  }

  function getPendingRemindersForWindow(store) {
    const now = new Date();
    const today = S.toLocalDateStr(now);
    const tomorrow = S.addDays(today, 1);
    const items = [];

    // Fixed tasks for today and tomorrow
    [today, tomorrow].forEach((dateStr) => {
      const fixed = S.getFixedTasksForDate(store, dateStr, true);
      for (const task of fixed) {
        if (!task.reminder_enabled || !task.reminder_time) continue;
        const log = S.getFixedLog(store, task.id, dateStr);
        if (log && (log.status === 'done' || log.status === 'skipped')) continue;

        const [hh, mm] = task.reminder_time.split(':').map(Number);
        const dt = S.parseLocalDate(dateStr);
        dt.setHours(hh || 0, mm || 0, 0, 0);
        items.push({
          key: task.id + '_' + dateStr + '_' + task.reminder_time,
          notifId: hashToInt(task.id + '_' + dateStr),
          task: task,
          dateStr: dateStr,
          timeStr: task.reminder_time,
          triggerAt: dt.getTime(),
          tag: 'FIXED SCHEDULE'
        });
      }
    });

    // Temporary tasks for today & tomorrow (that are NOT done yet)
    for (const task of S.getActiveTasks(store)) {
      if (task.category !== 'temporary' || task.is_done) continue;
      if (!task.reminder_enabled || !task.reminder_time || !task.scheduled_date) continue;
      if (task.scheduled_date < today || task.scheduled_date > tomorrow) continue;

      const [hh, mm] = task.reminder_time.split(':').map(Number);
      const dt = S.parseLocalDate(task.scheduled_date);
      dt.setHours(hh || 0, mm || 0, 0, 0);
      items.push({
        key: task.id + '_' + task.scheduled_date + '_' + task.reminder_time,
        notifId: hashToInt(task.id + '_' + task.scheduled_date),
        task: task,
        dateStr: task.scheduled_date,
        timeStr: task.reminder_time,
        triggerAt: dt.getTime(),
        tag: 'TEMPORARY'
      });
    }

    // Snoozed tasks
    for (const [taskId, snoozeTs] of Object.entries(snoozedMap)) {
      const task = S.getActiveTasks(store).find((t) => t.id === taskId);
      if (!task) continue;
      if (task.category === 'temporary' && task.is_done) continue;
      if (task.category === 'fixed') {
        const log = S.getFixedLog(store, task.id, today);
        if (log && (log.status === 'done' || log.status === 'skipped')) continue;
      }
      const d = new Date(snoozeTs);
      const hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      items.push({
        key: 'snooze_' + task.id + '_' + snoozeTs,
        notifId: hashToInt('snooze_' + task.id),
        task: task,
        dateStr: S.toLocalDateStr(d),
        timeStr: hhmm,
        triggerAt: snoozeTs,
        tag: 'SNOOZED'
      });
    }

    items.sort((a, b) => a.triggerAt - b.triggerAt);
    return items;
  }

  function syncNativeAlarms(store) {
    const items = getPendingRemindersForWindow(store);
    const nowMs = Date.now();
    const upcoming = items.filter((item) => item.triggerAt > nowMs - 5000);

    // Android Native AlarmManager bridge
    if (global.MarklyAndroid && typeof global.MarklyAndroid.cancelAllReminders === 'function') {
      try {
        global.MarklyAndroid.cancelAllReminders();
        for (const item of upcoming.slice(0, 40)) {
          if (item.triggerAt > nowMs) {
            const body = (item.tag === 'FIXED SCHEDULE' ? 'Rutinitas: ' : 'Terjadwal: ') + item.task.title;
            global.MarklyAndroid.scheduleReminder(
              item.notifId,
              item.task.id,
              'Markly • ' + item.timeStr,
              body,
              item.triggerAt
            );
          }
        }
      } catch (e) {
        console.warn('[Reminders] Android bridge error:', e);
      }
    }

    // Electron Tray Summary
    const nextFuture = items.find((item) => item.triggerAt >= nowMs);
    if (global.electronAPI && typeof global.electronAPI.updateTraySummary === 'function') {
      global.electronAPI.updateTraySummary(
        nextFuture
          ? { title: nextFuture.task.title, time: nextFuture.timeStr, date: nextFuture.dateStr }
          : null
      );
    }

    if (typeof callbacks.onNextReminderChanged === 'function') {
      callbacks.onNextReminderChanged(nextFuture || null);
    }
  }

  function triggerAlert(item, store) {
    activeTaskRef = item;

    if (store.settings.sound_enabled) {
      playChime();
    }

    const title = '⏰ ' + item.task.title;
    const body = (item.task.notes ? item.task.notes + ' • ' : '') + item.tag + ' (' + item.timeStr + ')';

    if (global.electronAPI && typeof global.electronAPI.showNotification === 'function') {
      global.electronAPI.showNotification({
        title: title,
        body: body,
        taskId: item.task.id
      });
    } else if ('Notification' in global && Notification.permission === 'granted') {
      try {
        new Notification(title, { body: body });
      } catch (e) {}
    }

    showInAppBanner(item);
  }

  function showInAppBanner(item) {
    const modal = document.getElementById('activeReminderModal');
    if (!modal) return;
    document.getElementById('remToastTag').textContent = item.tag + ' • ' + item.timeStr;
    document.getElementById('remToastTitle').textContent = item.task.title;
    document.getElementById('remToastSub').textContent = item.task.notes || 'Klik Selesai setelah kamu mengerjakannya.';
    modal.classList.remove('hidden');
  }

  function hideInAppBanner() {
    const modal = document.getElementById('activeReminderModal');
    if (modal) modal.classList.add('hidden');
    activeTaskRef = null;
  }

  function tick() {
    const store = S.loadStore();
    const items = getPendingRemindersForWindow(store);
    const nowMs = Date.now();
    const fired = S.getFiredMap();
    let changed = false;

    for (const item of items) {
      // Trigger if within [triggerAt, triggerAt + 90 seconds] and not already fired
      if (nowMs >= item.triggerAt && nowMs - item.triggerAt <= 90000 && !fired[item.key]) {
        fired[item.key] = item.dateStr;
        changed = true;
        if (item.key.startsWith('snooze_')) {
          delete snoozedMap[item.task.id];
        }
        triggerAlert(item, store);
        break;
      }
    }

    if (changed) {
      S.setFiredMap(fired);
    }

    const nextFuture = items.find((i) => i.triggerAt >= nowMs);
    if (typeof callbacks.onNextReminderChanged === 'function') {
      callbacks.onNextReminderChanged(nextFuture || null);
    }
  }

  function snoozeTask(taskId, minutes) {
    const store = S.loadStore();
    const mins = Number(minutes || store.settings.snooze_minutes || 15);
    snoozedMap[taskId] = Date.now() + mins * 60 * 1000;
    hideInAppBanner();
    syncNativeAlarms(store);
    return mins;
  }

  function cancelTaskSnooze(taskId) {
    if (snoozedMap[taskId]) {
      delete snoozedMap[taskId];
    }
  }

  function resetAccountReminders() {
    snoozedMap = {};
    hideInAppBanner();
    if (global.MarklyAndroid && typeof global.MarklyAndroid.cancelAllReminders === 'function') {
      try {
        global.MarklyAndroid.cancelAllReminders();
      } catch (e) {}
    }
    syncNativeAlarms(S.loadStore());
  }

  function testAlert() {
    const store = S.loadStore();
    triggerAlert(
      {
        key: 'test_' + Date.now(),
        task: { id: 'test', title: 'Tes Pengingat Markly', notes: 'Notifikasi & alarm siap digunakan!' },
        timeStr: new Date().toTimeString().slice(0, 5),
        tag: 'TEST REMINDER'
      },
      store
    );
  }

  function init(opts) {
    callbacks = Object.assign(callbacks, opts || {});

    const btnDone = document.getElementById('btnRemMarkDone');
    const btnSnooze = document.getElementById('btnRemSnooze');
    const btnDismiss = document.getElementById('btnRemDismiss');

    if (btnDone) {
      btnDone.addEventListener('click', () => {
        if (activeTaskRef && typeof callbacks.onMarkDone === 'function') {
          const ref = activeTaskRef;
          hideInAppBanner();
          callbacks.onMarkDone(ref.task.id, ref.dateStr);
        } else {
          hideInAppBanner();
        }
      });
    }
    if (btnSnooze) {
      btnSnooze.addEventListener('click', () => {
        if (activeTaskRef) {
          const mins = snoozeTask(activeTaskRef.task.id);
          if (typeof callbacks.onSnooze === 'function') callbacks.onSnooze(mins);
        } else {
          hideInAppBanner();
        }
      });
    }
    if (btnDismiss) {
      btnDismiss.addEventListener('click', hideInAppBanner);
    }

    // Android notification quick action hook
    global.__marklyHandleNotificationAction = function (action, taskId) {
      if (!taskId) return;
      if (action === 'done' && typeof callbacks.onMarkDone === 'function') {
        callbacks.onMarkDone(taskId, S.toLocalDateStr(new Date()));
      } else if (action === 'snooze') {
        const mins = snoozeTask(taskId);
        if (typeof callbacks.onSnooze === 'function') callbacks.onSnooze(mins);
      }
    };

    if (intervalId) clearInterval(intervalId);
    intervalId = setInterval(tick, 10000);
    syncNativeAlarms(S.loadStore());
    tick();
  }

  global.MarklyReminders = {
    init,
    syncNativeAlarms,
    resetAccountReminders,
    cancelTaskSnooze,
    snoozeTask,
    testAlert
  };
})(window);

