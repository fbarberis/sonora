package com.sonora.companion;

import android.util.Log;

public final class DirectUsbAudioNative {
    private static final String TAG = "SonoraUsbNative";
    private static final boolean LOADED;
    private static final String LOAD_ERROR;

    static {
        boolean ok = false;
        String err = null;
        try {
            System.loadLibrary("sonora_usb_audio");
            ok = true;
            Log.i(TAG, "libsonora_usb_audio.so loaded successfully");
        } catch (Throwable t) {
            err = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
            Log.w(TAG, "libsonora_usb_audio.so unavailable: " + err);
        }
        LOADED = ok;
        LOAD_ERROR = err;
    }

    private DirectUsbAudioNative() {}

    public static boolean isLoaded() {
        return LOADED;
    }

    public static String getLoadError() {
        return LOAD_ERROR;
    }

    public static native int[] nativeQueryUac2SampleRates(int fd, int acInterface, int clockId);

    public static native long nativeOpen(
            int fd,
            int acInterface,
            int asInterface,
            int altSetting,
            int epOut,
            int maxPacketSize,
            int bInterval,
            boolean isUac2,
            int clockId,
            int sampleRate,
            int channels,
            int bytesPerSample
    );

    public static native int nativeWrite(long handle, byte[] data, int offset, int length);

    public static native void nativeFlush(long handle);

    public static native void nativeSetPaused(long handle, boolean paused);

    public static native int nativeGetUnderruns(long handle);

    public static native void nativeClose(long handle);
}
