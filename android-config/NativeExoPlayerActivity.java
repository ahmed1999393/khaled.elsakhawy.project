package com.arstream.player;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * AR TV Player v4.1 — Native Media3 ExoPlayer with Clean Bottom-Only Control Bar
 * - جميع أزرار التحكم في شريط سفلي أنيق فقط (لا يغطي أعلى أو منتصف الفيديو)
 * - إخفاء شريط التقديم/التأخير تماماً في البث المباشر (يظهر فقط للأفلام والمسلسلات)
 * - أقصى اليمين وأقصى الشمال لتغيير القناة/الحلقة (التالي / السابق) مباشرةً داخل المشغل
 * - يختفي تلقائياً بعد 3.5 ثوانٍ ويظهر باللمس أو الريموت
 */
@OptIn(markerClass = UnstableApi.class)
public class NativeExoPlayerActivity extends AppCompatActivity {

    private static class StreamEntry {
        String title;
        String primaryUrl;
        String fallbackUrl;
    }

    private ExoPlayer player;
    private PlayerView playerView;
    private LinearLayout bottomOverlay;
    private ProgressBar loadingSpinner;
    private TextView titleView;
    private TextView playPauseBtn;
    private TextView aspectBtn;
    private TextView statusBadge;
    private SeekBar vodSeekBar;
    private TextView vodTimeLabel;

    private final List<StreamEntry> playlist = new ArrayList<>();
    private int currentIndex = 0;
    private boolean isLive = true;
    private boolean usingFallback = false;
    private int reconnectAttempts = 0;
    private int resizeModeIndex = 0;
    private int previousIndex = -1;
    private boolean subsDisabled = false;
    private boolean controlsVisible = true;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private final int[] resizeModes = new int[] {
        AspectRatioFrameLayout.RESIZE_MODE_FIT,
        AspectRatioFrameLayout.RESIZE_MODE_FILL,
        AspectRatioFrameLayout.RESIZE_MODE_ZOOM
    };
    private final String[] resizeLabels = new String[] { "تلقائي", "ملء", "تكبير" };

    private final Runnable hideControlsRunnable = () -> {
        if (bottomOverlay != null) {
            bottomOverlay.setVisibility(View.GONE);
            controlsVisible = false;
        }
    };

    private final Runnable vodProgressRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isLive && player != null && vodSeekBar != null && vodTimeLabel != null) {
                long dur = player.getDuration();
                long pos = player.getCurrentPosition();
                if (dur > 0) {
                    vodSeekBar.setMax((int) (dur / 1000));
                    vodSeekBar.setProgress((int) (pos / 1000));
                    vodTimeLabel.setText(formatTime(pos) + " / " + formatTime(dur));
                }
                handler.postDelayed(this, 1000);
            }
        }
    };

    private String formatTime(long ms) {
        long totalSec = Math.max(0, ms / 1000);
        long h = totalSec / 3600;
        long m = (totalSec % 3600) / 60;
        long s = totalSec % 60;
        if (h > 0) return String.format("%d:%02d:%02d", h, m, s);
        return String.format("%02d:%02d", m, s);
    }

    private GradientDrawable pillBg(String hexColor, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(hexColor));
        gd.setCornerRadius(radiusDp * getResources().getDisplayMetrics().density);
        return gd;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        applyFullscreen();

        isLive = getIntent().getBooleanExtra("isLive", true);
        String playlistJson = getIntent().getStringExtra("playlistJson");
        currentIndex = getIntent().getIntExtra("currentIndex", 0);

        if (playlistJson != null && !playlistJson.trim().isEmpty()) {
            try {
                JSONArray arr = new JSONArray(playlistJson);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.getJSONObject(i);
                    StreamEntry e = new StreamEntry();
                    e.title = obj.optString("title", "AR TV");
                    e.primaryUrl = obj.optString("primaryUrl", "");
                    e.fallbackUrl = obj.optString("fallbackUrl", e.primaryUrl);
                    if (!e.primaryUrl.isEmpty()) playlist.add(e);
                }
            } catch (Exception ignored) {}
        }

        if (playlist.isEmpty()) {
            StreamEntry single = new StreamEntry();
            single.title = getIntent().getStringExtra("title");
            if (single.title == null || single.title.isEmpty()) single.title = "AR TV Player";
            single.primaryUrl = getIntent().getStringExtra("primaryUrl");
            single.fallbackUrl = getIntent().getStringExtra("fallbackUrl");
            if (single.primaryUrl != null && !single.primaryUrl.isEmpty()) {
                playlist.add(single);
            }
            currentIndex = 0;
        }
        if (currentIndex < 0 || currentIndex >= playlist.size()) currentIndex = 0;

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        // PlayerView بدون شريط تحكم افتراضي في المنتصف (استخدام شريطنا السفلي الأنيق فقط)
        playerView = new PlayerView(this);
        playerView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        playerView.setBackgroundColor(Color.BLACK);
        playerView.setUseController(false);
        playerView.setFocusable(false);
        playerView.setFocusableInTouchMode(false);
        playerView.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        resizeModeIndex = getSharedPreferences("ar_tv_prefs", MODE_PRIVATE).getInt("resize_mode", 0);
        if (resizeModeIndex < 0 || resizeModeIndex >= resizeModes.length) resizeModeIndex = 0;
        playerView.setResizeMode(resizeModes[resizeModeIndex]);
        playerView.setKeepScreenOn(true);
        playerView.setOnClickListener(v -> toggleControls());
        root.addView(playerView);

        // =====================================================================
        // شريط التحكم السفلي الموحد (في أسفل الشاشة خالص — غير مؤثر على العرض)
        // أقصى الشمال: القناة السابقة | المنتصف: رجوع + اسم القناة + تشغيل/إيقاف + الأبعاد | أقصى اليمين: القناة التالية
        // =====================================================================
        bottomOverlay = new LinearLayout(this);
        bottomOverlay.setOrientation(LinearLayout.VERTICAL);
        bottomOverlay.setPadding(24, 14, 24, 16);
        GradientDrawable barBg = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { Color.parseColor("#00000000"), Color.parseColor("#CC070914"), Color.parseColor("#EE070914") }
        );
        bottomOverlay.setBackground(barBg);

        // شريط التوقيت يظهر فقط للأفلام والمسلسلات (مخفي نهائياً في البث المباشر!)
        if (!isLive) {
            LinearLayout seekRow = new LinearLayout(this);
            seekRow.setOrientation(LinearLayout.HORIZONTAL);
            seekRow.setGravity(Gravity.CENTER_VERTICAL);
            seekRow.setPadding(8, 0, 8, 8);

            vodSeekBar = new SeekBar(this);
            LinearLayout.LayoutParams sbLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            vodSeekBar.setLayoutParams(sbLp);
            vodSeekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
                @Override
                public void onProgressChanged(SeekBar sb, int progress, boolean fromUser) {
                    if (fromUser && player != null) {
                        player.seekTo(progress * 1000L);
                        scheduleAutoHide();
                    }
                }
                @Override public void onStartTrackingTouch(SeekBar sb) { handler.removeCallbacks(hideControlsRunnable); }
                @Override public void onStopTrackingTouch(SeekBar sb) { scheduleAutoHide(); }
            });

            vodTimeLabel = new TextView(this);
            vodTimeLabel.setText("00:00 / 00:00");
            vodTimeLabel.setTextColor(Color.parseColor("#CBD5E1"));
            vodTimeLabel.setTextSize(11f);
            vodTimeLabel.setPadding(12, 0, 0, 0);

            seekRow.addView(vodSeekBar);
            seekRow.addView(vodTimeLabel);
            bottomOverlay.addView(seekRow);
        }

        // اسم القناة / الفيديو أعلى شريط الأيقونات مباشرةً في المنتصف
        titleView = new TextView(this);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(13.5f);
        titleView.setGravity(Gravity.CENTER);
        titleView.setSingleLine(true);
        LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        tLp.bottomMargin = 10;
        titleView.setLayoutParams(tLp);
        bottomOverlay.addView(titleView);

        // صف الأزرار الأيقونية المجمّع في منتصف أسفل الشاشة لتجربة أنيقة وسريعة بالريموت واللمس
        LinearLayout controlsRow = new LinearLayout(this);
        controlsRow.setOrientation(LinearLayout.HORIZONTAL);
        controlsRow.setGravity(Gravity.CENTER);

        // زر الرجوع بأيقونة واضحة
        TextView backBtn = makeControlBtn("↩", "#F59E0B", Color.parseColor("#090D16"));
        backBtn.setTextSize(17f);
        backBtn.setOnClickListener(v -> finish());

        // في البث المباشر: القناة السابقة | في الأفلام والمسلسلات: ترجيع 15 ثانية
        TextView prevBtn = makeControlBtn(isLive ? "⏮" : "⏪ 15s", "#CC1E293B", Color.WHITE);
        prevBtn.setTextSize(isLive ? 17f : 13.5f);
        prevBtn.setOnClickListener(v -> {
            if (isLive) {
                switchChannel(-1);
            } else if (player != null) {
                player.seekTo(Math.max(0, player.getCurrentPosition() - 15000));
                showSeekBadge("⏪ -15 ثانية");
            }
            scheduleAutoHide();
        });

        // زر تشغيل / إيقاف في المنتصف تماماً
        playPauseBtn = makeControlBtn("⏸", "#EA580C", Color.WHITE);
        playPauseBtn.setTextSize(18f);
        playPauseBtn.setOnClickListener(v -> {
            if (player != null) {
                if (player.isPlaying()) {
                    player.pause();
                    playPauseBtn.setText("▶");
                } else {
                    player.play();
                    playPauseBtn.setText("⏸");
                }
            }
            scheduleAutoHide();
        });

        // في البث المباشر: القناة التالية | في الأفلام والمسلسلات: تقديم 15 ثانية
        TextView nextBtn = makeControlBtn(isLive ? "⏭" : "15s ⏩", "#CC1E293B", Color.WHITE);
        nextBtn.setTextSize(isLive ? 17f : 13.5f);
        nextBtn.setOnClickListener(v -> {
            if (isLive) {
                switchChannel(1);
            } else if (player != null) {
                player.seekTo(player.getCurrentPosition() + 15000);
                showSeekBadge("⏩ +15 ثانية");
            }
            scheduleAutoHide();
        });

        // زر تبديل الأبعاد بأيقونة
        aspectBtn = makeControlBtn("⛶", "#CC1E293B", Color.WHITE);
        aspectBtn.setTextSize(16f);
        aspectBtn.setOnClickListener(v -> {
            resizeModeIndex = (resizeModeIndex + 1) % resizeModes.length;
            playerView.setResizeMode(resizeModes[resizeModeIndex]);
            getSharedPreferences("ar_tv_prefs", MODE_PRIVATE).edit().putInt("resize_mode", resizeModeIndex).apply();
            aspectBtn.setText("⛶ " + resizeLabels[resizeModeIndex]);
            scheduleAutoHide();
        });

        controlsRow.addView(backBtn);
        controlsRow.addView(makeSpacer(12));
        controlsRow.addView(prevBtn);
        controlsRow.addView(makeSpacer(12));
        controlsRow.addView(playPauseBtn);
        controlsRow.addView(makeSpacer(12));
        controlsRow.addView(nextBtn);
        controlsRow.addView(makeSpacer(12));
        TextView extraQuickBtn = makeControlBtn(isLive ? "⇄" : "💬", "#CC1E293B", Color.WHITE);
        extraQuickBtn.setTextSize(16f);
        extraQuickBtn.setOnClickListener(v -> {
            if (isLive) {
                if (previousIndex >= 0 && previousIndex < playlist.size() && previousIndex != currentIndex) {
                    int tmp = currentIndex;
                    currentIndex = previousIndex;
                    previousIndex = tmp;
                    usingFallback = false;
                    reconnectAttempts = 0;
                    playCurrentEntry();
                } else {
                    showSeekBadge("لا توجد قناة سابقة");
                }
            } else if (player != null) {
                subsDisabled = !subsDisabled;
                player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters()
                        .buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, subsDisabled)
                        .build()
                );
                extraQuickBtn.setText(subsDisabled ? "💬✕" : "💬");
                showSeekBadge(subsDisabled ? "الترجمة: إيقاف" : "الترجمة: تشغيل");
            }
            scheduleAutoHide();
        });

        controlsRow.addView(aspectBtn);
        controlsRow.addView(makeSpacer(12));
        controlsRow.addView(extraQuickBtn);

        bottomOverlay.addView(controlsRow);

        FrameLayout.LayoutParams bottomLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        );
        root.addView(bottomOverlay, bottomLp);

        // Center Loading Spinner (يختفي فور بدء عرض الفيديو)
        loadingSpinner = new ProgressBar(this);
        FrameLayout.LayoutParams spinLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        root.addView(loadingSpinner, spinLp);

        // Reconnect status badge above bottom bar
        statusBadge = new TextView(this);
        statusBadge.setTextColor(Color.parseColor("#FDE68A"));
        statusBadge.setBackground(pillBg("#CC000000", 12));
        statusBadge.setPadding(24, 10, 24, 10);
        statusBadge.setTextSize(12f);
        statusBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams badgeLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL
        );
        badgeLp.bottomMargin = 140;
        root.addView(statusBadge, badgeLp);

        setContentView(root);
        initializeExoPlayer();
        if (playPauseBtn != null) {
            playPauseBtn.post(() -> playPauseBtn.requestFocus());
        }
        scheduleAutoHide();
    }

    private TextView makeControlBtn(String label, String bgHex, int textColor) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(textColor);
        tv.setTextSize(12.5f);
        final GradientDrawable normalBg = pillBg(bgHex, 12);
        final GradientDrawable focusedBg = pillBg("#F59E0B", 12);
        focusedBg.setStroke(6, Color.WHITE);
        tv.setBackground(normalBg);
        tv.setPadding(26, 14, 26, 14);
        tv.setFocusable(true);
        tv.setClickable(true);
        tv.setOnFocusChangeListener((v, hasFocus) -> {
            if (hasFocus) {
                tv.setBackground(focusedBg);
                tv.setTextColor(Color.parseColor("#090D16"));
                scheduleAutoHide();
            } else {
                tv.setBackground(normalBg);
                tv.setTextColor(textColor);
            }
        });
        return tv;
    }

    private View makeSpacer(int widthPx) {
        View v = new View(this);
        v.setLayoutParams(new LinearLayout.LayoutParams(widthPx, 1));
        return v;
    }

    private void toggleControls() {
        if (controlsVisible) {
            bottomOverlay.setVisibility(View.GONE);
            controlsVisible = false;
            handler.removeCallbacks(hideControlsRunnable);
        } else {
            showControls();
        }
    }

    private void showControls() {
        boolean wasHidden = bottomOverlay == null || bottomOverlay.getVisibility() != View.VISIBLE;
        if (bottomOverlay != null) {
            bottomOverlay.setVisibility(View.VISIBLE);
            controlsVisible = true;
        }
        if ((wasHidden || getCurrentFocus() == null) && playPauseBtn != null) {
            playPauseBtn.post(() -> playPauseBtn.requestFocus());
        }
        scheduleAutoHide();
    }

    private void showSeekBadge(String text) {
        if (statusBadge == null) return;
        statusBadge.setText(text);
        statusBadge.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideBadgeRunnable);
        handler.postDelayed(hideBadgeRunnable, 1200);
    }

    private final Runnable hideBadgeRunnable = () -> {
        if (statusBadge != null) statusBadge.setVisibility(View.GONE);
    };

    private void scheduleAutoHide() {
        handler.removeCallbacks(hideControlsRunnable);
        handler.postDelayed(hideControlsRunnable, 3500);
    }

    private void switchChannel(int delta) {
        if (playlist.size() <= 1) return;
        previousIndex = currentIndex;
        currentIndex = (currentIndex + delta + playlist.size()) % playlist.size();
        usingFallback = false;
        reconnectAttempts = 0;
        playCurrentEntry();
    }

    private void initializeExoPlayer() {
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(15000, 50000, 2000, 4000)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent("AR-TV-Player/4.1 (Android ExoPlayer)")
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(12000)
            .setReadTimeoutMs(15000);

        AudioAttributes audioAttrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build();

        player = new ExoPlayer.Builder(this)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(httpFactory))
            .setAudioAttributes(audioAttrs, true)
            .setHandleAudioBecomingNoisy(true)
            .build();

        playerView.setPlayer(player);

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_BUFFERING) {
                    loadingSpinner.setVisibility(View.VISIBLE);
                } else if (state == Player.STATE_READY) {
                    loadingSpinner.setVisibility(View.GONE);
                    statusBadge.setVisibility(View.GONE);
                    reconnectAttempts = 0;
                    playPauseBtn.setText(player.isPlaying() ? "⏸" : "▶");
                    int vh = player.getVideoSize().height;
                    if (vh > 0 && !playlist.isEmpty()) {
                        String qLabel = vh >= 2000 ? "4K" : (vh >= 1000 ? "1080p" : (vh >= 700 ? "720p" : (vh + "p")));
                        StreamEntry curE = playlist.get(currentIndex);
                        titleView.setText(curE.title + (isLive ? "  •  مباشر  •  " : "  •  ") + qLabel);
                    }
                    if (!isLive) {
                        handler.removeCallbacks(vodProgressRunnable);
                        handler.post(vodProgressRunnable);
                    }
                } else if (state == Player.STATE_ENDED && isLive) {
                    scheduleReconnect();
                } else if (state == Player.STATE_ENDED && !isLive && currentIndex + 1 < playlist.size()) {
                    statusBadge.setText("▶ جاري تشغيل الحلقة التالية تلقائياً...");
                    statusBadge.setVisibility(View.VISIBLE);
                    handler.postDelayed(() -> {
                        if (!isFinishing() && currentIndex + 1 < playlist.size()) {
                            previousIndex = currentIndex;
                            currentIndex = currentIndex + 1;
                            usingFallback = false;
                            reconnectAttempts = 0;
                            playCurrentEntry();
                        }
                    }, 2500);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (playlist.isEmpty()) return;
                StreamEntry cur = playlist.get(currentIndex);
                if (!usingFallback && cur.fallbackUrl != null && !cur.fallbackUrl.isEmpty() && !cur.fallbackUrl.equals(cur.primaryUrl)) {
                    usingFallback = true;
                    statusBadge.setText("جاري التبديل للمسار الاحتياطي...");
                    statusBadge.setVisibility(View.VISIBLE);
                    startStream(cur.fallbackUrl);
                    return;
                }
                scheduleReconnect();
            }
        });

        playCurrentEntry();
    }

    private void playCurrentEntry() {
        if (playlist.isEmpty()) {
            finish();
            return;
        }
        StreamEntry cur = playlist.get(currentIndex);
        titleView.setText(cur.title + (isLive ? "  •  مباشر" : ""));
        startStream(cur.primaryUrl);
        showControls();
    }

    private void startStream(String url) {
        if (player == null || url == null || url.isEmpty()) return;
        loadingSpinner.setVisibility(View.VISIBLE);
        player.setMediaItem(MediaItem.fromUri(Uri.parse(url)));
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private void scheduleReconnect() {
        if (reconnectAttempts >= 4 || playlist.isEmpty()) {
            loadingSpinner.setVisibility(View.GONE);
            statusBadge.setText("تعذر استقرار البث — جرّب القناة التالية");
            statusBadge.setVisibility(View.VISIBLE);
            return;
        }
        reconnectAttempts++;
        statusBadge.setText("إعادة اتصال تلقائية (" + reconnectAttempts + "/4)...");
        statusBadge.setVisibility(View.VISIBLE);
        StreamEntry cur = playlist.get(currentIndex);
        String target = usingFallback && cur.fallbackUrl != null && !cur.fallbackUrl.isEmpty() ? cur.fallbackUrl : cur.primaryUrl;
        handler.postDelayed(() -> {
            if (!isFinishing() && player != null && target != null) startStream(target);
        }, 1800);
    }

    @SuppressWarnings("deprecation")
    private void applyFullscreen() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyFullscreen();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_ESCAPE) {
            finish();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_CHANNEL_UP) {
            switchChannel(1);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_CHANNEL_DOWN) {
            switchChannel(-1);
            return true;
        }
        if (!isLive && player != null && keyCode == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
            player.seekTo(player.getCurrentPosition() + 15000);
            showSeekBadge("⏩ +15 ثانية");
            showControls();
            return true;
        }
        if (!isLive && player != null && keyCode == KeyEvent.KEYCODE_MEDIA_REWIND) {
            player.seekTo(Math.max(0, player.getCurrentPosition() - 15000));
            showSeekBadge("⏪ -15 ثانية");
            showControls();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || keyCode == KeyEvent.KEYCODE_SPACE) {
            if (player != null) {
                if (player.isPlaying()) player.pause();
                else player.play();
            }
            showControls();
            return true;
        }
        boolean isBarVisible = bottomOverlay != null && bottomOverlay.getVisibility() == View.VISIBLE;
        if (!isBarVisible) {
            if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
                showControls();
                if (playPauseBtn != null) playPauseBtn.requestFocus();
                return true;
            }
            if (isLive && (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_RIGHT)) {
                switchChannel(1);
                return true;
            }
            if (isLive && (keyCode == KeyEvent.KEYCODE_DPAD_DOWN || keyCode == KeyEvent.KEYCODE_DPAD_LEFT)) {
                switchChannel(-1);
                return true;
            }
            if (!isLive && player != null && keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) {
                player.seekTo(player.getCurrentPosition() + 15000);
                showSeekBadge("⏩ +15 ثانية");
                showControls();
                return true;
            }
            if (!isLive && player != null && keyCode == KeyEvent.KEYCODE_DPAD_LEFT) {
                player.seekTo(Math.max(0, player.getCurrentPosition() - 15000));
                showSeekBadge("⏪ -15 ثانية");
                showControls();
                return true;
            }
        }
        if (isBarVisible && (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER)) {
            View focused = getCurrentFocus();
            if (focused != null) {
                focused.performClick();
                scheduleAutoHide();
                return true;
            }
        }
        showControls();
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyFullscreen();
        if (player != null) {
            if (isLive) {
                // في البث المباشر: القفز تلقائياً لنقطة البث الحي الحالية (من حيث عدت وليس من حيث توقفت)
                try {
                    player.seekToDefaultPosition();
                    if (player.getPlaybackState() == Player.STATE_IDLE || player.getPlaybackState() == Player.STATE_ENDED) {
                        player.prepare();
                    }
                    player.setPlayWhenReady(true);
                    if (playPauseBtn != null) playPauseBtn.setText("⏸");
                } catch (Exception ignored) {}
            } else {
                // للأفلام والمسلسلات: استكمال تلقائي بسلاسة
                player.setPlayWhenReady(true);
                if (playPauseBtn != null) playPauseBtn.setText("⏸");
            }
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // إيقاف الصوت والفيديو فوراً عند تصغير التطبيق أو استقبال مكالمة (بدون صوت في الخلفية)
        if (player != null) {
            player.setPlayWhenReady(false);
            player.pause();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) {
            player.setPlayWhenReady(false);
            player.pause();
            if (isLive) {
                // إيقاف تدفق البث المباشر تماماً في الخلفية؛ وعند العودة في onResume يقفز فوراً للحظة البث الحي الحالية
                player.stop();
            }
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        handler.removeCallbacksAndMessages(null);
        if (player != null) {
            player.release();
            player = null;
        }
    }
}
