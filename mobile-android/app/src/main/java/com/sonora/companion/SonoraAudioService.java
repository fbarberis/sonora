package com.sonora.companion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONObject;

public class SonoraAudioService extends Service {
    public static final String CHANNEL_ID = "sonora_playback";
    public static final int NOTIF_ID = 4747;

    public interface EventSink {
        void onEvent(String jsonEvent);
    }

    private static SonoraAudioService instance;
    private static EventSink eventSink;

    private UsbDacManager usbDacManager;
    private BitPerfectAudioEngine engine;
    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;

    private String curTitle = "Sonora";
    private String curArtist = "";
    private String curAlbum = "";

    public static SonoraAudioService getInstance() {
        return instance;
    }

    public static void setEventSink(EventSink sink) {
        eventSink = sink;
    }

    public UsbDacManager getUsbDacManager() {
        return usbDacManager;
    }

    public BitPerfectAudioEngine getEngine() {
        return engine;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        usbDacManager = new UsbDacManager(this);
        engine = new BitPerfectAudioEngine(usbDacManager, getCacheDir(), new BitPerfectAudioEngine.Listener() {
            @Override
            public void onPosition(double positionSec, double durationSec) {
                emitJson("position", obj -> {
                    obj.put("positionSec", positionSec);
                    obj.put("durationSec", durationSec);
                });
            }

            @Override
            public void onStateChanged(boolean playing, boolean paused) {
                updatePlaybackState(playing, paused);
                updateNotification(playing);
                emitJson("state", obj -> {
                    obj.put("playing", playing);
                    obj.put("paused", paused);
                    JSONObject dac = new JSONObject(usbDacManager.getStatusJson());
                    dac.put("softwareVolumeBypassed", engine.isSoftwareVolumeBypassed());
                    obj.put("dac", dac);
                });
                if (playing) acquireWakeLock();
                else releaseWakeLock();
            }

            @Override
            public void onGaplessAdvance(String url) {
                emitJson("gapless_advance", obj -> obj.put("url", url));
            }

            @Override
            public void onEnded() {
                releaseWakeLock();
                emitJson("ended", obj -> {});
            }

            @Override
            public void onError(String message) {
                releaseWakeLock();
                emitJson("error", obj -> obj.put("message", message));
            }
        });

        createNotificationChannel();
        initMediaSession();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Reproducción Sonora",
                    NotificationManager.IMPORTANCE_LOW
            );
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "SonoraAudioSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                engine.resume();
            }

            @Override
            public void onPause() {
                engine.pause();
            }

            @Override
            public void onStop() {
                engine.stop();
            }

            @Override
            public void onSkipToNext() {
                emitJson("next", obj -> {});
            }

            @Override
            public void onSkipToPrevious() {
                emitJson("prev", obj -> {});
            }

            @Override
            public void onSeekTo(long posMs) {
                engine.seekTo(posMs / 1000.0);
            }
        });
        mediaSession.setActive(true);
    }

    public void playStream(String url, String title, String artist, String album, double startSec) {
        this.curTitle = title != null && !title.isEmpty() ? title : "Sonora";
        this.curArtist = artist != null ? artist : "";
        this.curAlbum = album != null ? album : "";
        updateMediaMetadata();
        startForegroundSafe(true);
        engine.play(url, startSec);
    }

    public void onUsbDeviceChanged(boolean attached) {
        if (engine != null) {
            engine.onUsbDeviceChanged(attached);
        }
        notifyDacChanged();
    }

    public void notifyDacChanged() {
        emitJson("dac", obj -> {
            JSONObject dac = new JSONObject(usbDacManager.getStatusJson());
            if (engine != null) {
                dac.put("softwareVolumeBypassed", engine.isSoftwareVolumeBypassed());
            }
            obj.put("dac", dac);
        });
        updateNotification(engine.isPlaying());
    }

    private void updateMediaMetadata() {
        if (mediaSession == null) return;
        MediaMetadata meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, curTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, curArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, curAlbum)
                .build();
        mediaSession.setMetadata(meta);
    }

    private void updatePlaybackState(boolean playing, boolean paused) {
        if (mediaSession == null) return;
        int state = playing
                ? PlaybackState.STATE_PLAYING
                : paused
                ? PlaybackState.STATE_PAUSED
                : PlaybackState.STATE_STOPPED;
        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;
        PlaybackState ps = new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, (long) (engine.getCurrentPosSec() * 1000), playing ? 1.0f : 0f)
                .build();
        mediaSession.setPlaybackState(ps);
    }

    private Notification buildNotification(boolean playing) {
        Intent openIntent = new Intent(this, MainActivity.class);
        int piFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        String dacLine = usbDacManager.isBitPerfectActive()
                ? "Bit-Perfect · " + (usbDacManager.getNegotiatedRate() / 1000.0) + " kHz"
                : usbDacManager.getUsbOutputDevice() != null
                ? "USB DAC conectado"
                : "Audio del sistema";

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        b.setContentTitle(curTitle)
                .setContentText(curArtist.isEmpty() ? dacLine : curArtist + " · " + dacLine)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentIntent(pi)
                .setOngoing(playing);

        if (mediaSession != null) {
            b.setStyle(new Notification.MediaStyle().setMediaSession(mediaSession.getSessionToken()));
        }
        return b.build();
    }

    private void startForegroundSafe(boolean playing) {
        Notification n = buildNotification(playing);
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void updateNotification(boolean playing) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIF_ID, buildNotification(playing));
        }
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Sonora::BitPerfectWakeLock");
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(6 * 60 * 60 * 1000L);
            }
        } catch (Throwable ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Throwable ignored) {
        }
    }

    private interface JsonFill {
        void fill(JSONObject obj) throws Exception;
    }

    private void emitJson(String type, JsonFill filler) {
        EventSink sink = eventSink;
        if (sink == null) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", type);
            filler.fill(obj);
            sink.onEvent(obj.toString());
        } catch (Exception ignored) {
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        if (engine != null) engine.stop();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
