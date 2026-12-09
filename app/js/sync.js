/**
 * Markly Multi-User Cloud Sync Engine
 * - Supabase Auth (Google 1-Click OAuth + Email/Password)
 * - Row Level Security isolation per account
 * - Realtime cross-device sync (Laptop <-> Android) + Offline Outbox
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  const LAST_CLOUD_USER_KEY = 'markly_last_cloud_user_v1';
  let client = null;
  let currentUser = null;
  let realtimeChannel = null;
  let syncInProgress = false;
  let onDataUpdatedCb = null;
  let onStatusChangedCb = null;
  let listenersBound = false;

  function emitStatus(status, detail) {
    if (typeof onStatusChangedCb === 'function') {
      onStatusChangedCb({ status: status, detail: detail || '', user: currentUser });
    }
  }

  function isConfigured() {
    const creds = S.getCloudCreds();
    return Boolean(
      creds.supabaseUrl &&
      creds.supabaseAnonKey &&
      global.supabase &&
      typeof global.supabase.createClient === 'function'
    );
  }

  function getOAuthRedirectUrl() {
    const cfg = global.MARKLY_CONFIG || {};
    if (global.electronAPI && global.electronAPI.isElectron) {
      return cfg.desktopOAuthRedirect || 'http://127.0.0.1:43821/auth/callback';
    }
    if (global.MarklyAndroid && global.MarklyAndroid.isAndroidApp && global.MarklyAndroid.isAndroidApp()) {
      return cfg.androidOAuthRedirect || 'markly://auth-callback';
    }
    return global.location.href.split('#')[0].split('?')[0];
  }

  async function handleAuthCallbackUrl(callbackUrl) {
    if (!client || !callbackUrl) return false;
    try {
      const parsed = new URL(callbackUrl);
      const errMsg = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
      if (errMsg) {
        emitStatus('offline', errMsg);
        return false;
      }

      const code = parsed.searchParams.get('code');
      if (code) {
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error) throw error;
        return true;
      }

      if (parsed.hash && parsed.hash.length > 1) {
        const hashParams = new URLSearchParams(parsed.hash.slice(1));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error } = await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
          if (error) throw error;
          return true;
        }
      }
    } catch (err) {
      console.warn('[Sync] OAuth callback failed:', err);
      emitStatus('offline', 'Login Google gagal');
    }
    return false;
  }

  function bindGlobalAuthListeners() {
    if (listenersBound) return;
    listenersBound = true;

    if (global.electronAPI && typeof global.electronAPI.onOAuthCallback === 'function') {
      global.electronAPI.onOAuthCallback((url) => {
        handleAuthCallbackUrl(url);
      });
    }

    global.__marklyHandleAuthCallback = function (url) {
      handleAuthCallbackUrl(url);
    };
  }

  async function init(callbacks) {
    onDataUpdatedCb = callbacks && callbacks.onDataUpdated;
    onStatusChangedCb = callbacks && callbacks.onStatusChanged;
    bindGlobalAuthListeners();

    if (!isConfigured()) {
      client = null;
      currentUser = null;
      emitStatus('local', 'Perangkat Lokal');
      return;
    }

    const creds = S.getCloudCreds();
    try {
      client = global.supabase.createClient(creds.supabaseUrl, creds.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          flowType: 'pkce'
        }
      });

      const { data } = await client.auth.getSession();
      if (data && data.session && data.session.user) {
        await handleSignedInUser(data.session.user);
      } else {
        currentUser = null;
        emitStatus('local', 'Cloud siap');
      }

      client.auth.onAuthStateChange(async (event, session) => {
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session && session.user) {
          const prevId = currentUser ? currentUser.id : null;
          if (prevId !== session.user.id) {
            await handleSignedInUser(session.user);
          } else {
            currentUser = session.user;
          }
        } else if (event === 'SIGNED_OUT') {
          await handleSignedOut();
        }
      });
    } catch (err) {
      console.warn('[Sync] Supabase init failed:', err);
      emitStatus('offline', 'Gagal konek ke Supabase');
    }
  }

  function saveLastCloudUser(user) {
    if (!user || !user.email) return;
    try {
      const meta = user.user_metadata || {};
      const email = user.email;
      const name = meta.full_name || meta.name || email.split('@')[0];
      const avatarUrl = meta.avatar_url || meta.picture || '';
      localStorage.setItem(LAST_CLOUD_USER_KEY, JSON.stringify({ email: email, name: name, avatarUrl: avatarUrl }));
    } catch (e) {}
  }

  function getLastCloudUser() {
    try {
      const raw = localStorage.getItem(LAST_CLOUD_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  async function handleSignedInUser(user) {
    currentUser = user;
    saveLastCloudUser(user);
    const meta = user.user_metadata || {};
    const accountKey = 'cloud_' + user.id;
    S.setActiveAccountKey(accountKey);
    const st = S.loadStore(accountKey);
    let touched = false;
    if (meta.language === 'en' || meta.language === 'id') {
      st.settings.language = meta.language;
      touched = true;
    }
    if (Array.isArray(meta.custom_lists)) {
      const mergedMap = new Map();
      meta.custom_lists.forEach((l) => { if (l && l.id) mergedMap.set(l.id, l); });
      st.lists.forEach((l) => { if (l && l.id && !mergedMap.has(l.id)) mergedMap.set(l.id, l); });
      st.lists = Array.from(mergedMap.values());
      touched = true;
    }
    if (touched) S.saveStore(st, accountKey);
    emitStatus('syncing', user.email);
    await syncNow();
    subscribeRealtime(user.id);
  }

  async function handleSignedOut() {
    unsubscribeRealtime();
    currentUser = null;
    const firstProfile = S.getProfiles()[0].id;
    S.setActiveAccountKey(firstProfile);
    emitStatus('local', 'Perangkat Lokal');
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

  async function signInWithGoogle() {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const redirectTo = getOAuthRedirectUrl();
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account'
        }
      }
    });
    if (error) throw error;
    if (!data || !data.url) throw new Error('URL login Google tidak diterima.');

    if (global.electronAPI && typeof global.electronAPI.startGoogleOAuth === 'function') {
      await global.electronAPI.startGoogleOAuth(data.url);
    } else if (global.MarklyAndroid && typeof global.MarklyAndroid.openExternalUrl === 'function') {
      global.MarklyAndroid.openExternalUrl(data.url);
    } else {
      global.open(data.url, '_blank');
    }
    return true;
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

  async function smartSignInOrUp(email, password, displayName) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Masukkan alamat email yang valid.');
    }
    if (cleanPass.length < 6) {
      throw new Error('Password minimal 6 karakter.');
    }

    const signInRes = await client.auth.signInWithPassword({ email: cleanEmail, password: cleanPass });
    if (!signInRes.error && signInRes.data && signInRes.data.user) {
      saveLastCloudUser(signInRes.data.user);
      return { mode: 'signin', user: signInRes.data.user };
    }

    const cleanName = String(displayName || '').trim() || cleanEmail.split('@')[0];
    const signUpRes = await client.auth.signUp({
      email: cleanEmail,
      password: cleanPass,
      options: {
        data: {
          full_name: cleanName,
          avatar_url: ''
        }
      }
    });

    if (signUpRes.error) {
      const msg = (signUpRes.error.message || '').toLowerCase();
      if (msg.includes('already registered') || msg.includes('already exists')) {
        throw new Error('Password salah untuk email ini.');
      }
      throw signUpRes.error;
    }

    if (signUpRes.data && signUpRes.data.session && signUpRes.data.user) {
      saveLastCloudUser(signUpRes.data.user);
      return { mode: 'signup', user: signUpRes.data.user };
    }

    return { mode: 'confirm_needed', user: signUpRes.data ? signUpRes.data.user : null };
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
                  notes: S.packNotesWithListId(t.notes || '', t.list_id),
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
                display_name: getUserDisplayInfo().name || '',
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

      const [tasksRes, logsRes, settingsRes, userRes] = await Promise.all([
        client.from('tasks').select('*').eq('user_id', currentUser.id),
        client.from('task_logs').select('*').eq('user_id', currentUser.id),
        client.from('user_settings').select('*').eq('user_id', currentUser.id).maybeSingle(),
        client.auth.getUser()
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (logsRes.error) throw logsRes.error;

      if (userRes && userRes.data && userRes.data.user) {
        currentUser = userRes.data.user;
        const remoteLists = currentUser.user_metadata && currentUser.user_metadata.custom_lists;
        if (Array.isArray(remoteLists)) {
          store.lists = remoteLists.slice();
        }
      }

      const mergedTasksMap = new Map();
      for (const localTask of store.tasks) {
        mergedTasksMap.set(localTask.id, localTask);
      }
      for (const remoteTask of (tasksRes.data || [])) {
        const unpacked = S.unpackNotesWithListId(remoteTask.notes);
        const normalizedRemote = Object.assign({}, remoteTask, {
          notes: unpacked.cleanNotes,
          list_id: unpacked.listId || (store.lists[0] && store.lists[0].id) || null
        });
        const local = mergedTasksMap.get(normalizedRemote.id);
        if (!local || new Date(normalizedRemote.updated_at) >= new Date(local.updated_at)) {
          mergedTasksMap.set(normalizedRemote.id, normalizedRemote);
        }
      }
      store.tasks = Array.from(mergedTasksMap.values());
      S.ensureListsForExistingTasks(store);

      const pendingDeleteLogs = new Set(store.outbox.filter((o) => o.type === 'delete_log').map((o) => o.logId));
      const pendingUpsertLogs = new Set(store.outbox.filter((o) => o.type === 'upsert_log').map((o) => o.logId));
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

  async function updateUserProfile(updates) {
    if (!client || !currentUser) return null;
    const prevMeta = currentUser.user_metadata || {};
    const nextMeta = Object.assign({}, prevMeta);
    if (updates.name !== undefined) {
      nextMeta.full_name = String(updates.name || '').trim();
    }
    if (updates.avatarUrl !== undefined) {
      nextMeta.avatar_url = updates.avatarUrl || '';
    }
    if (updates.language !== undefined) {
      nextMeta.language = updates.language === 'en' ? 'en' : 'id';
    }
    if (updates.customLists !== undefined) {
      nextMeta.custom_lists = Array.isArray(updates.customLists) ? updates.customLists : [];
    }
    const { data, error } = await client.auth.updateUser({ data: nextMeta });
    if (error) throw error;
    if (data && data.user) {
      currentUser = data.user;
      saveLastCloudUser(currentUser);
      emitStatus('synced', currentUser.email);
      if (typeof onDataUpdatedCb === 'function') onDataUpdatedCb();
    }
    return currentUser;
  }

  async function syncCustomLists(lists) {
    if (!client || !currentUser) return null;
    try {
      const prevMeta = currentUser.user_metadata || {};
      const nextMeta = Object.assign({}, prevMeta, {
        custom_lists: Array.isArray(lists) ? lists : []
      });
      const { data, error } = await client.auth.updateUser({ data: nextMeta });
      if (!error && data && data.user) {
        currentUser = data.user;
      }
    } catch (err) {
      console.warn('[Sync] syncCustomLists warning:', err);
    }
    return currentUser;
  }

  function getUserDisplayInfo() {
    if (!currentUser) return null;
    const meta = currentUser.user_metadata || {};
    const email = currentUser.email || '';
    const name = meta.full_name || meta.name || (email ? email.split('@')[0] : 'Akun Cloud');
    const avatarUrl = meta.avatar_url || meta.picture || '';
    const provider = (currentUser.app_metadata && currentUser.app_metadata.provider) || '';
    return {
      name: name,
      email: email,
      avatarUrl: avatarUrl,
      isGoogle: provider === 'google'
    };
  }

  global.MarklySync = {
    isConfigured,
    init,
    signInWithGoogle,
    signIn,
    signUp,
    smartSignInOrUp,
    getLastCloudUser,
    updateUserProfile,
    syncCustomLists,
    signOut,
    syncNow,
    isCloudSignedIn,
    getCurrentUser,
    getUserDisplayInfo
  };
})(window);
