/**
 * Markly Multi-User Cloud Sync Engine (Supabase Auth + RLS + Realtime + Offline Outbox)
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  let client = null;
  let currentUser = null;
  let realtimeChannel = null;
  let syncInProgress = false;
  let onDataUpdatedCb = null;
  let onStatusChangedCb = null;

  function emitStatus(status, detail) {
    if (typeof onStatusChangedCb === 'function') {
      onStatusChangedCb({ status: status, detail: detail || '', user: currentUser });
    }
  }

  function isConfigured() {
    const creds = S.getCloudCreds();
    return Boolean(creds.supabaseUrl && creds.supabaseAnonKey && global.supabase && typeof global.supabase.createClient === 'function');
  }

  async function init(callbacks) {
    onDataUpdatedCb = callbacks && callbacks.onDataUpdated;
    onStatusChangedCb = callbacks && callbacks.onStatusChanged;

    if (!isConfigured()) {
      client = null;
      currentUser = null;
      emitStatus('local', 'Local Profile');
      return;
    }

    const creds = S.getCloudCreds();
    try {
      client = global.supabase.createClient(creds.supabaseUrl, creds.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });

      const { data } = await client.auth.getSession();
      if (data && data.session && data.session.user) {
        await handleSignedInUser(data.session.user);
      } else {
        currentUser = null;
        emitStatus('local', 'Cloud siap (belum login)');
      }

      client.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session && session.user) {
          await handleSignedInUser(session.user);
        } else if (event === 'SIGNED_OUT') {
          await handleSignedOut();
        }
      });
    } catch (err) {
      console.warn('[Sync] Supabase init failed:', err);
      emitStatus('offline', 'Gagal konek ke Supabase');
    }
  }

  async function handleSignedInUser(user) {
    currentUser = user;
    S.setActiveAccountKey('cloud_' + user.id);
    emitStatus('syncing', user.email);
    await syncNow();
    subscribeRealtime(user.id);
  }

  async function handleSignedOut() {
    unsubscribeRealtime();
    currentUser = null;
    const firstProfile = S.getProfiles()[0].id;
    S.setActiveAccountKey(firstProfile);
    emitStatus('local', 'Local Profile');
    if (typeof onDataUpdatedCb === 'function') onDataUpdatedCb();
  }

  function subscribeRealtime(userId) {
    unsubscribeRealtime();
    if (!client) return;
    try {
      realtimeChannel = client
        .channel('markly-sync-' + userId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: 'user_id=eq.' + userId }, () => {
          syncNow({ silent: true });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'task_logs', filter: 'user_id=eq.' + userId }, () => {
          syncNow({ silent: true });
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_settings', filter: 'user_id=eq.' + userId }, () => {
          syncNow({ silent: true });
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            emitStatus('synced', currentUser ? currentUser.email : 'Synced');
          }
        });
    } catch (err) {
      console.warn('[Sync] Realtime subscribe warning:', err);
    }
  }

  function unsubscribeRealtime() {
    if (realtimeChannel && client) {
      try {
        client.removeChannel(realtimeChannel);
      } catch (e) {}
    }
    realtimeChannel = null;
  }

  async function signIn(email, password) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { data, error } = await client.auth.signInWithPassword({ email: email, password: password });
    if (error) throw error;
    return data;
  }

  async function signUp(email, password) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { data, error } = await client.auth.signUp({ email: email, password: password });
    if (error) throw error;
    return data;
  }

  async function signOut() {
    if (client) {
      await client.auth.signOut();
    } else {
      await handleSignedOut();
    }
  }

  async function syncNow(opts) {
    if (!client || !currentUser || syncInProgress) return false;
    syncInProgress = true;
    const accountKey = 'cloud_' + currentUser.id;
    emitStatus('syncing', currentUser.email);

    try {
      let store = S.loadStore(accountKey);

      // 1. Flush outbox mutations first
      if (store.outbox.length > 0) {
        const remaining = [];
        for (const item of store.outbox) {
          try {
            if (item.type === 'upsert_task') {
              const t = store.tasks.find((x) => x.id === item.taskId);
              if (t) {
                const payload = {
                  id: t.id,
                  user_id: currentUser.id,
                  title: t.title,
                  notes: t.notes || '',
                  category: t.category,
                  priority: t.priority || 'medium',
                  reminder_enabled: Boolean(t.reminder_enabled),
                  reminder_time: t.reminder_time || null,
                  repeat_rule: t.repeat_rule || 'daily',
                  days_of_week: Array.isArray(t.days_of_week) ? t.days_of_week : [0, 1, 2, 3, 4, 5, 6],
                  is_paused: Boolean(t.is_paused),
                  scheduled_date: t.scheduled_date || null,
                  is_done: Boolean(t.is_done),
                  completed_at: t.completed_at || null,
                  lock_until_done: t.lock_until_done !== undefined ? Boolean(t.lock_until_done) : true,
                  created_at: t.created_at,
                  updated_at: t.updated_at,
                  deleted_at: t.deleted_at || null
                };
                const { error } = await client.from('tasks').upsert(payload, { onConflict: 'id' });
                if (error) throw error;
              }
            } else if (item.type === 'upsert_log') {
              const log = store.taskLogs[item.logId];
              if (log) {
                const { error } = await client.from('task_logs').upsert({
                  id: log.id,
                  user_id: currentUser.id,
                  task_id: log.task_id,
                  log_date: log.log_date,
                  status: log.status,
                  completed_at: log.completed_at,
                  updated_at: log.updated_at
                }, { onConflict: 'id' });
                if (error) throw error;
              }
            } else if (item.type === 'delete_log') {
              const { error } = await client.from('task_logs').delete().eq('id', item.logId).eq('user_id', currentUser.id);
              if (error) throw error;
            } else if (item.type === 'upsert_settings') {
              const st = store.settings;
              const { error } = await client.from('user_settings').upsert({
                user_id: currentUser.id,
                theme: st.theme || 'dark',
                temporary_lock_mode: st.temporary_lock_mode || 'strict',
                auto_clean_done_temporary: Boolean(st.auto_clean_done_temporary),
                sound_enabled: Boolean(st.sound_enabled),
                snooze_minutes: Number(st.snooze_minutes || 15),
                updated_at: new Date().toISOString()
              }, { onConflict: 'user_id' });
              if (error) throw error;
            }
          } catch (mutErr) {
            console.warn('[Sync] Outbox item deferred:', mutErr);
            remaining.push(item);
          }
        }
        store.outbox = remaining;
      }

      // 2. Pull remote state & merge by latest updated_at
      const [tasksRes, logsRes, settingsRes] = await Promise.all([
        client.from('tasks').select('*').eq('user_id', currentUser.id),
        client.from('task_logs').select('*').eq('user_id', currentUser.id),
        client.from('user_settings').select('*').eq('user_id', currentUser.id).maybeSingle()
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (logsRes.error) throw logsRes.error;

      const mergedTasksMap = new Map();
      for (const localTask of store.tasks) {
        mergedTasksMap.set(localTask.id, localTask);
      }
      for (const remoteTask of (tasksRes.data || [])) {
        const local = mergedTasksMap.get(remoteTask.id);
        if (!local || new Date(remoteTask.updated_at) >= new Date(local.updated_at)) {
          mergedTasksMap.set(remoteTask.id, remoteTask);
        }
      }
      store.tasks = Array.from(mergedTasksMap.values());

      // Merge task logs (remote is authoritative for deletions unless queued in outbox)
      const pendingDeleteLogs = new Set(
        store.outbox.filter((o) => o.type === 'delete_log').map((o) => o.logId)
      );
      const pendingUpsertLogs = new Set(
        store.outbox.filter((o) => o.type === 'upsert_log').map((o) => o.logId)
      );
      const mergedLogs = {};
      for (const rLog of (logsRes.data || [])) {
        if (!pendingDeleteLogs.has(rLog.id)) {
          mergedLogs[rLog.id] = rLog;
        }
      }
      for (const lId of pendingUpsertLogs) {
        if (store.taskLogs[lId]) mergedLogs[lId] = store.taskLogs[lId];
      }
      store.taskLogs = mergedLogs;

      if (settingsRes.data) {
        store.settings = Object.assign({}, store.settings, {
          theme: settingsRes.data.theme || store.settings.theme,
          temporary_lock_mode: settingsRes.data.temporary_lock_mode || store.settings.temporary_lock_mode,
          auto_clean_done_temporary: Boolean(settingsRes.data.auto_clean_done_temporary),
          sound_enabled: Boolean(settingsRes.data.sound_enabled),
          snooze_minutes: Number(settingsRes.data.snooze_minutes || store.settings.snooze_minutes || 15)
        });
      }

      store.lastSyncAt = new Date().toISOString();
      S.saveStore(store, accountKey);

      emitStatus('synced', currentUser.email);
      if (typeof onDataUpdatedCb === 'function' && (!opts || !opts.skipCallback)) {
        onDataUpdatedCb();
      }
      return true;
    } catch (err) {
      console.warn('[Sync] Sync error:', err);
      emitStatus('offline', 'Offline (tersimpan lokal)');
      return false;
    } finally {
      syncInProgress = false;
    }
  }

  function isCloudSignedIn() {
    return Boolean(client && currentUser);
  }

  function getCurrentUser() {
    return currentUser;
  }

  global.MarklySync = {
    isConfigured,
    init,
    signIn,
    signUp,
    signOut,
    syncNow,
    isCloudSignedIn,
    getCurrentUser
  };
})(window);

