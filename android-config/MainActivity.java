package com.arstream.player;

import android.annotation.SuppressLint;
import android.app.PictureInPictureParams;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Environment;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Rational;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * AR TV Player v2.2 — Capacitor BridgeActivity
 * - True Edge-to-Edge Immersive Fullscreen (يغطي الشاشة بالكامل بما فيها شريط الحالة والـ Notch أثناء تشغيل الفيديو)
 * - Smart Back-Navigation intercept (يرجع للقائمة السابقة ولا يخرج فجأة)
 * - Deterministic Device MAC via ANDROID_ID
 * - Direct Native HTTP Bridge + PiP + External Player Intent
 */
public class MainActivity extends BridgeActivity {

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // السماح للتطبيق بتغطية منطقة الـ Notch/Cutout عند وضع ملء الشاشة
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            webView.addJavascriptInterface(new NativeIptvBridge(), "AndroidBridge");
            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);
            webView.requestFocus();
            applyImmersiveMode(true);
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveMode(boolean enabled) {
        runOnUiThread(() -> {
            View decorView = getWindow().getDecorView();
            if (enabled) {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                decorView.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                );
            } else {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                decorView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode(true);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){ return window.__arHandleBackPress ? window.__arHandleBackPress() : 'exit'; })();",
                result -> {
                    if (result != null && result.contains("exit")) {
                        runOnUiThread(() -> MainActivity.super.onBackPressed());
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    public class NativeIptvBridge {

        private void notifyJsOta(String jsCall) {
            runOnUiThread(() -> {
                try {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(jsCall, null);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String apkUrl) {
            new Thread(() -> {
                HttpURLConnection conn = null;
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    notifyJsOta("window.__arOtaProgress && window.__arOtaProgress(5)");
                    String currentUrl = apkUrl;
                    int redirects = 0;
                    while (redirects < 5) {
                        URL u = new URL(currentUrl);
                        conn = (HttpURLConnection) u.openConnection();
                        conn.setInstanceFollowRedirects(true);
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "AR-TV-Player/7.6");
                        int code = conn.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                            String loc = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (loc == null || loc.isEmpty()) break;
                            currentUrl = loc;
                            redirects++;
                            continue;
                        }
                        break;
                    }
                    if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                        int rc = conn != null ? conn.getResponseCode() : 0;
                        notifyJsOta("window.__arOtaError && window.__arOtaError('تعذر تحميل ملف التحديث (HTTP " + rc + ")')");
                        return;
                    }

                    long totalLen = conn.getContentLengthLong();
                    File dest = new File(getCacheDir(), "ar-tv-update.apk");
                    if (dest.exists()) dest.delete();

                    in = conn.getInputStream();
                    out = new FileOutputStream(dest);
                    byte[] buf = new byte[16384];
                    long downloaded = 0;
                    int lastPct = 5;
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        downloaded += read;
                        if (totalLen > 0) {
                            int pct = (int) Math.min(99, Math.max(5, (downloaded * 100L) / totalLen));
                            if (pct >= lastPct + 4) {
                                lastPct = pct;
                                notifyJsOta("window.__arOtaProgress && window.__arOtaProgress(" + pct + ")");
                            }
                        }
                    }
                    out.flush();
                    out.close();
                    out = null;
                    in.close();
                    in = null;

                    if (dest.length() < 500000) {
                        notifyJsOta("window.__arOtaError && window.__arOtaError('ملف التحديث غير مكتمل — تأكد من رفع APK سليم في لوحة التحكم')");
                        return;
                    }

                    notifyJsOta("window.__arOtaProgress && window.__arOtaProgress(100)");

                    runOnUiThread(() -> {
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                                notifyJsOta("window.__arOtaError && window.__arOtaError('فعّل خيار السماح بتثبيت التطبيقات لـ AR TV ثم اضغط تحديث مرة أخرى')");
                                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(permIntent);
                                return;
                            }
                            Uri apkUri = FileProvider.getUriForFile(
                                MainActivity.this,
                                getPackageName() + ".fileprovider",
                                dest
                            );
                            Intent install = new Intent(Intent.ACTION_VIEW);
                            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(install);
                        } catch (Exception ex) {
                            String em = String.valueOf(ex.getMessage()).replace("'", "");
                            notifyJsOta("window.__arOtaError && window.__arOtaError('تعذر فتح المثبت: " + em + "')");
                        }
                    });
                } catch (Exception e) {
                    String em = String.valueOf(e.getMessage()).replace("'", "");
                    notifyJsOta("window.__arOtaError && window.__arOtaError('خطأ أثناء التحميل: " + em + "')");
                } finally {
                    try { if (out != null) out.close(); } catch (Exception ignored) {}
                    try { if (in != null) in.close(); } catch (Exception ignored) {}
                    try { if (conn != null) conn.disconnect(); } catch (Exception ignored) {}
                }
            }).start();
        }

        @JavascriptInterface
        public boolean hasNativeExoPlayer() {
            return true;
        }

        @JavascriptInterface
        public void playNativeExoPlayerWithList(String playlistJson, int currentIndex, boolean isLive) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(MainActivity.this, NativeExoPlayerActivity.class);
                    intent.putExtra("playlistJson", playlistJson != null ? playlistJson : "[]");
                    intent.putExtra("currentIndex", currentIndex);
                    intent.putExtra("isLive", isLive);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void playNativeExoPlayer(String primaryUrl, String fallbackUrl, String title, boolean isLive) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(MainActivity.this, NativeExoPlayerActivity.class);
                    intent.putExtra("primaryUrl", primaryUrl != null ? primaryUrl : "");
                    intent.putExtra("fallbackUrl", fallbackUrl != null ? fallbackUrl : "");
                    intent.putExtra("title", title != null ? title : "AR TV Player");
                    intent.putExtra("isLive", isLive);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void setImmersiveFullscreen(boolean enabled) {
            applyImmersiveMode(enabled);
        }

        @SuppressLint("HardwareIds")
        @JavascriptInterface
        public String getDeviceMac() {
            try {
                String androidId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
                if (androidId == null || androidId.trim().isEmpty()) {
                    androidId = Build.BOARD + "_" + Build.MODEL + "_" + Build.MANUFACTURER;
                }
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] hash = md.digest(("AR_STREAM_MAC:" + androidId).getBytes(StandardCharsets.UTF_8));
                hash[0] = (byte) ((hash[0] & 0xFE) | 0x02);
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < 6; i++) {
                    if (i > 0) sb.append(':');
                    sb.append(String.format("%02X", hash[i] & 0xFF));
                }
                return sb.toString();
            } catch (Exception ex) {
                return "02:AA:BB:CC:DD:EE";
            }
        }

        @JavascriptInterface
        public String fetchUrl(String targetUrl) {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(targetUrl);
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(14000);
                connection.setReadTimeout(14000);
                connection.setInstanceFollowRedirects(true);
                connection.setUseCaches(false);
                connection.setRequestProperty("User-Agent", "ARStreamPlayer/2.2 (Android)");

                int status = connection.getResponseCode();
                InputStream stream = (status >= 200 && status < 400)
                        ? connection.getInputStream()
                        : connection.getErrorStream();

                if (stream == null) {
                    return "__BRIDGE_ERROR__:HTTP_" + status;
                }

                StringBuilder response = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        response.append(line).append('\n');
                    }
                }

                if (status >= 400) {
                    return "__BRIDGE_ERROR__:HTTP_" + status;
                }

                return response.toString();
            } catch (Exception ex) {
                return "__BRIDGE_ERROR__:" + ex.getMessage();
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        }

        @JavascriptInterface
        public void enterPiP() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    try {
                        PictureInPictureParams params = new PictureInPictureParams.Builder()
                                .setAspectRatio(new Rational(16, 9))
                                .build();
                        enterPictureInPictureMode(params);
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void openExternalPlayer(String streamUrl, String title) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(Uri.parse(streamUrl), "video/*");
                    intent.putExtra("title", title != null ? title : "AR TV Player");
                    Intent chooser = Intent.createChooser(intent, "اختر مشغل الفيديو");
                    startActivity(chooser);
                } catch (Exception ignored) {
                }
            });
        }
    }
}
