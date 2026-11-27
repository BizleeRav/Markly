const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PROJECT_ROOT = __dirname;
const PKG = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
const APP_VERSION_NAME = PKG.version || '1.0.0';
const APP_VERSION_CODE = (() => {
  const parts = APP_VERSION_NAME.split('.').map((n) => parseInt(n, 10) || 0);
  return (parts[0] || 1) * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0);
})();

function findSdkDir() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    'C:\\Users\\Devod\\AppData\\Local\\Android\\Sdk',
    path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Android SDK directory not found. Set ANDROID_HOME.');
}

function findLatestSubdir(parentDir, prefix) {
  if (!fs.existsSync(parentDir)) return null;
  const dirs = fs
    .readdirSync(parentDir)
    .filter((name) => (!prefix || name.startsWith(prefix)) && fs.statSync(path.join(parentDir, name)).isDirectory())
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return dirs.length ? path.join(parentDir, dirs[0]) : null;
}

function findJdkBin() {
  const candidates = [
    process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : null,
    'C:\\Program Files\\Java\\jdk-11\\bin'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(path.join(bin, 'javac.exe'))) return bin;
  }
  throw new Error('JDK 11 javac.exe not found. Set JAVA_HOME.');
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const SDK_DIR = findSdkDir();
const BUILD_TOOLS = findLatestSubdir(path.join(SDK_DIR, 'build-tools'));
const PLATFORM_DIR = fs.existsSync(path.join(SDK_DIR, 'platforms', 'android-35'))
  ? path.join(SDK_DIR, 'platforms', 'android-35')
  : findLatestSubdir(path.join(SDK_DIR, 'platforms'), 'android-');
const PLATFORM_JAR = path.join(PLATFORM_DIR, 'android.jar');
const JDK_BIN = findJdkBin();

const AAPT2 = path.join(BUILD_TOOLS, 'aapt2.exe');
const D8 = path.join(BUILD_TOOLS, 'd8.bat');
const ZIPALIGN = path.join(BUILD_TOOLS, 'zipalign.exe');
const APKSIGNER = path.join(BUILD_TOOLS, 'apksigner.bat');
const JAVAC = path.join(JDK_BIN, 'javac.exe');
const KEYTOOL = path.join(JDK_BIN, 'keytool.exe');
const JAR = path.join(JDK_BIN, 'jar.exe');

const BUILD_DIR = path.join(PROJECT_ROOT, 'android-build');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const RELEASE_DIR = path.join(PROJECT_ROOT, 'release');
const ANDROID_RELEASE_DIR = path.join(PROJECT_ROOT, 'android-release');

console.log(`🚀 Building Markly v${APP_VERSION_NAME} (code ${APP_VERSION_CODE}) APK...`);

if (fs.existsSync(BUILD_DIR)) {
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
}
fs.mkdirSync(DIST_DIR, { recursive: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });
fs.mkdirSync(ANDROID_RELEASE_DIR, { recursive: true });

const pkgPath = path.join(BUILD_DIR, 'src', 'com', 'markly', 'app');
fs.mkdirSync(path.join(BUILD_DIR, 'res', 'values'), { recursive: true });
fs.mkdirSync(path.join(BUILD_DIR, 'res', 'layout'), { recursive: true });
fs.mkdirSync(path.join(BUILD_DIR, 'res', 'mipmap-xxhdpi'), { recursive: true });
fs.mkdirSync(path.join(BUILD_DIR, 'assets', 'app'), { recursive: true });
fs.mkdirSync(pkgPath, { recursive: true });
fs.mkdirSync(path.join(BUILD_DIR, 'bin'), { recursive: true });
fs.mkdirSync(path.join(BUILD_DIR, 'gen'), { recursive: true });

// 1. Copy bundled web app UI (zero website required) + icons
copyDirRecursive(path.join(PROJECT_ROOT, 'app'), path.join(BUILD_DIR, 'assets', 'app'));
const iconSrc = path.join(PROJECT_ROOT, 'app', 'icons', 'icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(BUILD_DIR, 'res', 'mipmap-xxhdpi', 'ic_launcher.png'));
}

// 2. Android XML resources
fs.writeFileSync(
  path.join(BUILD_DIR, 'res', 'values', 'strings.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Markly</string>
</resources>
`
);

fs.writeFileSync(
  path.join(BUILD_DIR, 'res', 'values', 'styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="android:Theme.Material.NoActionBar">
        <item name="android:statusBarColor">#080c14</item>
        <item name="android:navigationBarColor">#080c14</item>
        <item name="android:windowBackground">#080c14</item>
    </style>
</resources>
`
);

fs.writeFileSync(
  path.join(BUILD_DIR, 'res', 'layout', 'activity_main.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/root_container"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:fitsSystemWindows="true"
    android:background="#080c14">

    <WebView
        android:id="@+id/webview"
        android:layout_width="match_parent"
        android:layout_height="match_parent" />
</FrameLayout>
`
);

fs.writeFileSync(
  path.join(BUILD_DIR, 'AndroidManifest.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.markly.app"
    android:versionCode="${APP_VERSION_CODE}"
    android:versionName="${APP_VERSION_NAME}">

    <uses-sdk
        android:minSdkVersion="24"
        android:targetSdkVersion="35" />

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />

    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"
        android:theme="@style/AppTheme"
        android:usesCleartextTraffic="true"
        android:hardwareAccelerated="true">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTop"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="markly" android:host="auth-callback" />
            </intent-filter>
        </activity>

        <receiver
            android:name=".ReminderReceiver"
            android:enabled="true"
            android:exported="false" />
    </application>
</manifest>
`
);

// 3. ReminderReceiver.java — Native AlarmManager + Notification Actions (Done & Snooze)
fs.writeFileSync(
  path.join(pkgPath, 'ReminderReceiver.java'),
  `package com.markly.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

public class ReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "markly_reminders_v1";
    public static final String ACTION_TRIGGER = "com.markly.app.ACTION_TRIGGER_REMINDER";
    public static final String ACTION_DONE = "com.markly.app.ACTION_DONE";
    public static final String ACTION_SNOOZE = "com.markly.app.ACTION_SNOOZE";
    public static final String PREFS_NAME = "markly_native_prefs";
    public static final String KEY_PENDING_ACTIONS = "pending_actions_json";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        int notifId = intent.getIntExtra("notifId", 1001);
        String taskId = intent.getStringExtra("taskId");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);

        if (ACTION_DONE.equals(action)) {
            if (nm != null) nm.cancel(notifId);
            savePendingAction(context, "done", taskId);
            if (MainActivity.instance != null) {
                MainActivity.instance.dispatchPendingActions();
            }
            return;
        }

        if (ACTION_SNOOZE.equals(action)) {
            if (nm != null) nm.cancel(notifId);
            long snoozeAt = System.currentTimeMillis() + 15L * 60L * 1000L;
            scheduleExactAlarm(context, notifId, taskId, title != null ? title : "Markly Snoozed", body != null ? body : "Pengingat ditunda 15 menit", snoozeAt);
            savePendingAction(context, "snooze", taskId);
            if (MainActivity.instance != null) {
                MainActivity.instance.dispatchPendingActions();
            }
            return;
        }

        // Default: fire high-priority reminder notification
        ensureChannel(nm);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) piFlags |= PendingIntent.FLAG_IMMUTABLE;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(context, notifId, openIntent, piFlags);

        Intent doneIntent = new Intent(context, ReminderReceiver.class)
            .setAction(ACTION_DONE)
            .putExtra("notifId", notifId)
            .putExtra("taskId", taskId);
        PendingIntent donePi = PendingIntent.getBroadcast(context, notifId + 1, doneIntent, piFlags);

        Intent snoozeIntent = new Intent(context, ReminderReceiver.class)
            .setAction(ACTION_SNOOZE)
            .putExtra("notifId", notifId)
            .putExtra("taskId", taskId)
            .putExtra("title", title)
            .putExtra("body", body);
        PendingIntent snoozePi = PendingIntent.getBroadcast(context, notifId + 2, snoozeIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, CHANNEL_ID)
            : new Notification.Builder(context);

        builder.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title != null ? title : "Markly Reminder")
            .setContentText(body != null ? body : "Waktunya mengerjakan tugas!")
            .setAutoCancel(true)
            .setContentIntent(openPi)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL)
            .addAction(new Notification.Action.Builder(null, "Sudah Dikerjakan", donePi).build())
            .addAction(new Notification.Action.Builder(null, "Tunda 15m", snoozePi).build());

        if (nm != null) {
            nm.notify(notifId, builder.build());
        }
    }

    private void ensureChannel(NotificationManager nm) {
        if (nm == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Markly Reminders", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Pengingat jadwal Fixed & Temporary Markly");
        ch.enableVibration(true);
        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        ch.setSound(soundUri, attrs);
        nm.createNotificationChannel(ch);
    }

    public static void scheduleExactAlarm(Context context, int notifId, String taskId, String title, String body, long triggerAtMillis) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent i = new Intent(context, ReminderReceiver.class);
        i.setAction(ACTION_TRIGGER);
        i.putExtra("notifId", notifId);
        i.putExtra("taskId", taskId);
        i.putExtra("title", title);
        i.putExtra("body", body);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(context, notifId, i, flags);

        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= 23) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        }
    }

    public static void cancelAlarm(Context context, int notifId) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(context, ReminderReceiver.class).setAction(ACTION_TRIGGER);
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(context, notifId, i, flags);
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    private void savePendingAction(Context context, String action, String taskId) {
        if (taskId == null || taskId.isEmpty()) return;
        try {
            SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(sp.getString(KEY_PENDING_ACTIONS, "[]"));
            JSONObject obj = new JSONObject();
            obj.put("action", action);
            obj.put("taskId", taskId);
            arr.put(obj);
            sp.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }
}
`
);

// 4. MarklyBridge.java — JS <-> Native Android Bridge
fs.writeFileSync(
  path.join(pkgPath, 'MarklyBridge.java'),
  `package com.markly.app;

import android.webkit.JavascriptInterface;

public class MarklyBridge {
    private final MainActivity activity;

    public MarklyBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public boolean isAndroidApp() {
        return true;
    }

    @JavascriptInterface
    public String getAppVersion() {
        return "${APP_VERSION_NAME}";
    }

    @JavascriptInterface
    public void scheduleReminder(int notifId, String taskId, String title, String body, long triggerAtMillis) {
        if (activity != null) {
            activity.scheduleNativeReminder(notifId, taskId, title, body, triggerAtMillis);
        }
    }

    @JavascriptInterface
    public void cancelAllReminders() {
        if (activity != null) {
            activity.cancelAllNativeReminders();
        }
    }

    @JavascriptInterface
    public void downloadAndInstallUpdate(String apkUrl) {
        if (activity != null) {
            activity.downloadAndInstallUpdate(apkUrl);
        }
    }

    @JavascriptInterface
    public void openExternalUrl(String url) {
        if (activity != null) {
            activity.openExternalUrl(url);
        }
    }
}
`
);

// 5. MainActivity.java
fs.writeFileSync(
  path.join(pkgPath, 'MainActivity.java'),
  `package com.markly.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    public static MainActivity instance;
    private static final String LOCAL_APP_URL = "file:///android_asset/app/index.html";
    private static final String KEY_ALARM_IDS = "scheduled_alarm_ids_json";
    private static final int FILE_CHOOSER_REQUEST_CODE = 2001;
    private WebView webView;
    private String pendingAuthCallbackUrl = null;
    private ValueCallback<Uri[]> filePathCallback = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED, WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        setContentView(R.layout.activity_main);

        View rootContainer = findViewById(R.id.root_container);
        if (rootContainer != null && Build.VERSION.SDK_INT >= 20) {
            rootContainer.setOnApplyWindowInsetsListener((v, insets) -> {
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets sb = insets.getInsets(
                        android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout()
                    );
                    android.graphics.Insets ime = insets.getInsets(android.view.WindowInsets.Type.ime());
                    v.setPadding(sb.left, sb.top, sb.right, Math.max(sb.bottom, ime.bottom));
                    return android.view.WindowInsets.CONSUMED;
                } else {
                    v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                    );
                    return insets.consumeSystemWindowInsets();
                }
            });
        }

        webView = findViewById(R.id.webview);
        initWebView();
        requestNotificationPermission();
        handleAuthIntent(getIntent());
        webView.loadUrl(LOCAL_APP_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        dispatchPendingActions();
        dispatchPendingAuthCallback();
    }

    private void handleAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri uri = intent.getData();
        if (uri != null && "markly".equals(uri.getScheme()) && "auth-callback".equals(uri.getHost())) {
            pendingAuthCallbackUrl = uri.toString();
            dispatchPendingAuthCallback();
        }
    }

    public void openExternalUrl(String url) {
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) {
                Toast.makeText(this, "Gagal membuka browser: " + e.getMessage(), Toast.LENGTH_SHORT).show();
            }
        });
    }

    public void dispatchPendingAuthCallback() {
        runOnUiThread(() -> {
            if (webView == null || pendingAuthCallbackUrl == null || pendingAuthCallbackUrl.isEmpty()) return;
            String quoted = JSONObject.quote(pendingAuthCallbackUrl);
            pendingAuthCallbackUrl = null;
            String js = "if (window.__marklyHandleAuthCallback) { window.__marklyHandleAuthCallback(" + quoted + "); }";
            webView.evaluateJavascript(js, null);
        });
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1001);
            }
        }
    }

    private void initWebView() {
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new MarklyBridge(this), "MarklyAndroid");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = null;
                try {
                    if (fileChooserParams != null) {
                        intent = fileChooserParams.createIntent();
                    }
                } catch (Exception ignored) {}
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("image/*");
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "Pilih File"), FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (Exception e) {
                    if (filePathCallback != null) {
                        filePathCallback.onReceiveValue(null);
                        filePathCallback = null;
                    }
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                dispatchPendingActions();
                dispatchPendingAuthCallback();
            }
        });
    }

    public void scheduleNativeReminder(int notifId, String taskId, String title, String body, long triggerAtMillis) {
        ReminderReceiver.scheduleExactAlarm(this, notifId, taskId, title, body, triggerAtMillis);
        try {
            SharedPreferences sp = getSharedPreferences(ReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(sp.getString(KEY_ALARM_IDS, "[]"));
            arr.put(notifId);
            sp.edit().putString(KEY_ALARM_IDS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public void cancelAllNativeReminders() {
        try {
            SharedPreferences sp = getSharedPreferences(ReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(sp.getString(KEY_ALARM_IDS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                ReminderReceiver.cancelAlarm(this, arr.optInt(i, -1));
            }
            sp.edit().putString(KEY_ALARM_IDS, "[]").apply();
        } catch (Exception ignored) {}
    }

    public void dispatchPendingActions() {
        runOnUiThread(() -> {
            if (webView == null) return;
            try {
                SharedPreferences sp = getSharedPreferences(ReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE);
                String raw = sp.getString(ReminderReceiver.KEY_PENDING_ACTIONS, "[]");
                JSONArray arr = new JSONArray(raw);
                if (arr.length() == 0) return;
                sp.edit().putString(ReminderReceiver.KEY_PENDING_ACTIONS, "[]").apply();

                for (int i = 0; i < arr.length(); i++) {
                    JSONObject item = arr.optJSONObject(i);
                    if (item == null) continue;
                    String action = item.optString("action", "");
                    String taskId = item.optString("taskId", "");
                    String safeAction = action.replace("'", "");
                    String safeTaskId = taskId.replace("'", "");
                    String js = "if (window.__marklyHandleNotificationAction) { window.__marklyHandleNotificationAction('" + safeAction + "', '" + safeTaskId + "'); }";
                    webView.evaluateJavascript(js, null);
                }
            } catch (Exception ignored) {}
        });
    }

    public void downloadAndInstallUpdate(String apkUrl) {
        runOnUiThread(() -> {
            try {
                Toast.makeText(this, "Mengunduh update Markly...", Toast.LENGTH_SHORT).show();
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm == null) {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)));
                    return;
                }
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(apkUrl));
                req.setTitle("Markly Update");
                req.setDescription("Mengunduh versi terbaru Markly...");
                req.setMimeType("application/vnd.android.package-archive");
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "Markly.apk");
                final long downloadId = dm.enqueue(req);

                BroadcastReceiver onComplete = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        try {
                            long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                            if (completedId != -1L && completedId != downloadId) return;
                            unregisterReceiver(this);
                            Uri fileUri = dm.getUriForDownloadedFile(downloadId);
                            if (fileUri != null) {
                                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                                installIntent.setDataAndType(fileUri, "application/vnd.android.package-archive");
                                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                startActivity(installIntent);
                            }
                        } catch (Exception e) {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)));
                        }
                    }
                };
                IntentFilter dlFilter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
                if (Build.VERSION.SDK_INT >= 33) {
                    registerReceiver(onComplete, dlFilter, Context.RECEIVER_EXPORTED);
                } else {
                    registerReceiver(onComplete, dlFilter);
                }
            } catch (Exception e) {
                Toast.makeText(this, "Gagal mengunduh update: " + e.getMessage(), Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == Activity.RESULT_OK && data != null) {
                    ClipData clipData = data.getClipData();
                    if (clipData != null && clipData.getItemCount() > 0) {
                        results = new Uri[clipData.getItemCount()];
                        for (int i = 0; i < clipData.getItemCount(); i++) {
                            results[i] = clipData.getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        instance = null;
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}
`
);

// 6. Compile, link (including assets/), dex, zipalign, and sign
try {
  console.log('📦 [1/6] Compiling resources with aapt2...');
  execSync(`"${AAPT2}" compile --dir "${path.join(BUILD_DIR, 'res')}" -o "${path.join(BUILD_DIR, 'compiled_res.zip')}"`, { stdio: 'inherit' });

  console.log('🔗 [2/6] Linking resources...');
  execSync(
    `"${AAPT2}" link "${path.join(BUILD_DIR, 'compiled_res.zip')}" -I "${PLATFORM_JAR}" --manifest "${path.join(BUILD_DIR, 'AndroidManifest.xml')}" --min-sdk-version 24 --target-sdk-version 35 --java "${path.join(BUILD_DIR, 'gen')}" -o "${path.join(BUILD_DIR, 'initial.apk')}"`,
    { stdio: 'inherit' }
  );

  console.log('☕ [3/6] Compiling Java sources...');
  const genDir = path.join(BUILD_DIR, 'gen', 'com', 'markly', 'app');
  const javaFiles = [
    `"${path.join(genDir, 'R.java')}"`,
    ...fs.readdirSync(pkgPath).filter((f) => f.endsWith('.java')).map((f) => `"${path.join(pkgPath, f)}"`)
  ].join(' ');
  execSync(`"${JAVAC}" -encoding UTF-8 -d "${path.join(BUILD_DIR, 'bin')}" -cp "${PLATFORM_JAR}" ${javaFiles}`, { stdio: 'inherit' });

  console.log('⚡ [4/6] Generating classes.dex with d8...');
  const classFiles = fs
    .readdirSync(path.join(BUILD_DIR, 'bin', 'com', 'markly', 'app'))
    .filter((f) => f.endsWith('.class'))
    .map((f) => `"${path.join(BUILD_DIR, 'bin', 'com', 'markly', 'app', f)}"`)
    .join(' ');
  execSync(`"${D8}" --min-api 24 --output "${path.join(BUILD_DIR, 'bin')}" --lib "${PLATFORM_JAR}" ${classFiles}`, { stdio: 'inherit' });

  console.log('📁 [5/6] Packaging classes.dex and assets/ (POSIX /) into APK...');
  process.chdir(path.join(BUILD_DIR, 'bin'));
  execSync(`"${JAR}" -uf "${path.join(BUILD_DIR, 'initial.apk')}" classes.dex`, { stdio: 'inherit' });
  process.chdir(BUILD_DIR);
  execSync(`"${JAR}" -uf "${path.join(BUILD_DIR, 'initial.apk')}" assets`, { stdio: 'inherit' });
  process.chdir(PROJECT_ROOT);

  console.log('🔐 [6/6] Zipalign & signing Markly.apk...');
  const alignedApk = path.join(BUILD_DIR, 'aligned.apk');
  const finalApk = path.join(DIST_DIR, 'Markly.apk');
  execSync(`"${ZIPALIGN}" -f 4 "${path.join(BUILD_DIR, 'initial.apk')}" "${alignedApk}"`, { stdio: 'inherit' });

  const keystoreDir = path.join(PROJECT_ROOT, 'android-keystore');
  fs.mkdirSync(keystoreDir, { recursive: true });
  const keystorePath = path.join(keystoreDir, 'markly.keystore');
  if (!fs.existsSync(keystorePath)) {
    execSync(
      `"${KEYTOOL}" -genkeypair -validity 10000 -dname "CN=Markly,O=Markly,C=ID" -keystore "${keystorePath}" -storepass markly123 -keypass markly123 -alias marklykey -keyalg RSA -keysize 2048`,
      { stdio: 'inherit' }
    );
  }

  execSync(
    `"${APKSIGNER}" sign --ks "${keystorePath}" --ks-pass pass:markly123 --key-pass pass:markly123 --ks-key-alias marklykey --out "${finalApk}" "${alignedApk}"`,
    { stdio: 'inherit' }
  );

  // Verify APK entries use POSIX forward slashes and contain offline app files
  const entries = execSync(`"${JAR}" -tf "${finalApk}"`, { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.some((e) => e.includes('\\'))) {
    throw new Error('APK contains invalid Windows backslash paths!');
  }
  for (const requiredEntry of ['assets/app/index.html', 'assets/app/css/style.css', 'assets/app/js/app.js']) {
    if (!entries.includes(requiredEntry)) {
      throw new Error(`Missing required asset inside APK: ${requiredEntry}`);
    }
  }

  fs.copyFileSync(finalApk, path.join(RELEASE_DIR, 'Markly.apk'));
  fs.copyFileSync(finalApk, path.join(ANDROID_RELEASE_DIR, 'Markly.apk'));

  console.log('========================================================');
  console.log('🎉 MARKLY APK BERHASIL DIBUAT!');
  console.log(`📍 File: ${finalApk}`);
  console.log(`📍 Release copy: ${path.join(RELEASE_DIR, 'Markly.apk')}`);
  console.log(`📍 Git-tracked CI APK: ${path.join(ANDROID_RELEASE_DIR, 'Markly.apk')}`);
  console.log('========================================================');
} catch (err) {
  console.error('❌ Build APK gagal:', err.message);
  process.exit(1);
}

