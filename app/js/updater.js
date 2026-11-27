/**
 * Markly Auto-Updater (Windows Electron + Android APK via GitHub Releases)
 */
(function (global) {
  'use strict';

  const S = global.MarklyStorage;
  let pendingUpdate = null; // { type: 'electron' | 'android' | 'external', version, url }

  function parseSemver(ver) {
    return String(ver || '0.0.0')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  }

  function isNewerVersion(remoteVer, localVer) {
    const r = parseSemver(remoteVer);
    const l = parseSemver(localVer);
    const len = Math.max(r.length, l.length);
    for (let i = 0; i < len; i++) {
      const rv = r[i] || 0;
      const lv = l[i] || 0;
      if (rv > lv) return true;
      if (rv < lv) return false;
    }
    return false;
  }

  function getInstalledVersion() {
    if (global.MarklyAndroid && typeof global.MarklyAndroid.getAppVersion === 'function') {
      try {
        return global.MarklyAndroid.getAppVersion() || global.MARKLY_CONFIG.appVersion;
      } catch (e) {}
    }
    return (global.MARKLY_CONFIG && global.MARKLY_CONFIG.appVersion) || '1.0.0';
  }

  function showBanner(text, applyLabel, updateObj) {
    pendingUpdate = updateObj;
    const banner = document.getElementById('updateBanner');
    const textEl = document.getElementById('updateBannerText');
    const btnApply = document.getElementById('btnApplyUpdate');
    if (!banner || !textEl || !btnApply) return;
    textEl.textContent = text;
    btnApply.textContent = applyLabel || 'Update Sekarang';
    banner.classList.remove('hidden');
  }

  async function checkGithubRelease(manual) {
    const creds = S.getCloudCreds();
    const repo = creds.githubRepo;
    if (!repo || repo.includes('YOUR_GITHUB_USER')) {
      if (manual) {
        return { status: 'unconfigured', message: 'Isi GitHub Repo (owner/repo) di Pengaturan untuk cek update.' };
      }
      return { status: 'unconfigured' };
    }

    try {
      const res = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) {
        if (manual) return { status: 'none', message: 'Belum ada rilis di GitHub (' + res.status + ').' };
        return { status: 'none' };
      }
      const release = await res.json();
      const latestVer = String(release.tag_name || '').replace(/^v/i, '');
      const currentVer = getInstalledVersion();

      if (!latestVer || !isNewerVersion(latestVer, currentVer)) {
        return { status: 'up_to_date', message: 'Markly sudah versi terbaru (v' + currentVer + ').' };
      }

      const assets = Array.isArray(release.assets) ? release.assets : [];
      const isAndroid = Boolean(global.MarklyAndroid && global.MarklyAndroid.isAndroidApp && global.MarklyAndroid.isAndroidApp());

      if (isAndroid) {
        const apkAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.apk'));
        if (apkAsset && apkAsset.browser_download_url) {
          showBanner('Markly v' + latestVer + ' tersedia untuk Android!', 'Download & Install', {
            type: 'android',
            version: latestVer,
            url: apkAsset.browser_download_url
          });
          return { status: 'available', version: latestVer };
        }
      } else {
        const exeAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
        showBanner('Markly v' + latestVer + ' tersedia!', 'Buka Rilis', {
          type: 'external',
          version: latestVer,
          url: (exeAsset && exeAsset.browser_download_url) || release.html_url
        });
        return { status: 'available', version: latestVer };
      }
      return { status: 'none', message: 'Rilis v' + latestVer + ' ditemukan, file installer belum tersedia.' };
    } catch (err) {
      return { status: 'error', message: 'Gagal cek update: ' + (err.message || err) };
    }
  }

  async function checkNow(manual) {
    if (global.electronAPI && typeof global.electronAPI.checkForUpdates === 'function') {
      try {
        const res = await global.electronAPI.checkForUpdates();
        if (res && res.handled) {
          return res;
        }
      } catch (e) {}
    }
    return await checkGithubRelease(manual);
  }

  function init() {
    const btnApply = document.getElementById('btnApplyUpdate');
    const btnDismiss = document.getElementById('btnDismissUpdate');
    const banner = document.getElementById('updateBanner');

    if (btnApply) {
      btnApply.addEventListener('click', () => {
        if (!pendingUpdate) return;
        if (pendingUpdate.type === 'electron' && global.electronAPI) {
          global.electronAPI.restartAndInstallUpdate();
        } else if (pendingUpdate.type === 'android' && global.MarklyAndroid) {
          global.MarklyAndroid.downloadAndInstallUpdate(pendingUpdate.url);
        } else if (pendingUpdate.url) {
          global.open(pendingUpdate.url, '_blank');
        }
      });
    }
    if (btnDismiss && banner) {
      btnDismiss.addEventListener('click', () => banner.classList.add('hidden'));
    }

    // Electron native updater events
    if (global.electronAPI) {
      if (typeof global.electronAPI.onUpdateAvailable === 'function') {
        global.electronAPI.onUpdateAvailable((info) => {
          showBanner('Mengunduh Markly v' + (info && info.version ? info.version : 'terbaru') + '...', 'Siapkan...', {
            type: 'info'
          });
        });
      }
      if (typeof global.electronAPI.onUpdateDownloaded === 'function') {
        global.electronAPI.onUpdateDownloaded((info) => {
          showBanner('Markly v' + (info && info.version ? info.version : 'terbaru') + ' siap dipasang!', 'Restart & Update', {
            type: 'electron'
          });
        });
      }
    }

    // Quiet background check 5s after startup
    setTimeout(() => {
      checkNow(false).catch(() => {});
    }, 5000);
  }

  global.MarklyUpdater = {
    init,
    checkNow,
    getInstalledVersion
  };
})(window);

