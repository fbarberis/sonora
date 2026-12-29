package com.sonora.companion;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.webkit.JavascriptInterface;

public class SonoraJsBridge {
    private final Context context;
    private final Runnable onOpenSettings;

    public SonoraJsBridge(Context context, Runnable onOpenSettings) {
        this.context = context.getApplicationContext();
        this.onOpenSettings = onOpenSettings;
    }

    private SonoraAudioService ensureService() {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc == null) {
            Intent intent = new Intent(context, SonoraAudioService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            svc = SonoraAudioService.getInstance();
        }
        return svc;
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return true;
    }

    @JavascriptInterface
    public String getDacStatusJson() {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc == null) {
            return new UsbDacManager(context).getStatusJson();
        }
        return svc.getUsbDacManager().getStatusJson();
    }

    @JavascriptInterface
    public void play(String url, String title, String artist, String album, double startSec) {
        SonoraAudioService svc = ensureService();
        if (svc != null) {
            svc.playStream(url, title, artist, album, startSec);
        } else {
            // Retry shortly after foreground service creation
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                SonoraAudioService s2 = SonoraAudioService.getInstance();
                if (s2 != null) s2.playStream(url, title, artist, album, startSec);
            }, 150);
        }
    }

    @JavascriptInterface
    public void pause() {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc != null) svc.getEngine().pause();
    }

    @JavascriptInterface
    public void resume() {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc != null) svc.getEngine().resume();
    }

    @JavascriptInterface
    public void stop() {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc != null) svc.getEngine().stop();
    }

    @JavascriptInterface
    public void seek(double sec) {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc != null) svc.getEngine().seekTo(sec);
    }

    @JavascriptInterface
    public void setVolume(double vol0to100) {
        SonoraAudioService svc = SonoraAudioService.getInstance();
        if (svc != null) svc.getEngine().setVolume((float) (vol0to100 / 100.0));
    }

    @JavascriptInterface
    public void setBitPerfectEnabled(boolean enabled) {
        SonoraAudioService svc = ensureService();
        if (svc != null) {
            svc.getUsbDacManager().setBitPerfectEnabled(enabled);
            svc.notifyDacChanged();
        }
    }

    @JavascriptInterface
    public void requestUsbPermission() {
        SonoraAudioService svc = ensureService();
        if (svc != null) {
            svc.getUsbDacManager().requestUsbPermission();
        }
    }

    @JavascriptInterface
    public void openServerSettings() {
        if (onOpenSettings != null) {
            onOpenSettings.run();
        }
    }
}
