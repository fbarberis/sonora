package com.sonora.companion;

import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.media.AudioFormat;
import android.util.Log;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * Layer 3 Direct USB Audio sink (UAC1 / UAC2) bypassing Android AudioFlinger
 * via Linux usbdevfs isochronous transfers in libsonora_usb_audio.so.
 */
public final class DirectUsbAudioSink {
    private static final String TAG = "SonoraUsbSink";

    private final UsbManager usbManager;
    private UsbDeviceConnection connection;
    private long nativeHandle = 0;

    private int activeRate = 0;
    private int activeChannels = 0;
    private int activeSubframeBytes = 0;
    private int activeBitDepth = 0;
    private boolean activeUac2 = false;
    private String lastError = "";
    private byte[] scratchOut = new byte[0];

    public DirectUsbAudioSink(UsbManager usbManager) {
        this.usbManager = usbManager;
    }

    public boolean isOpen() {
        return nativeHandle != 0 && connection != null;
    }

    public int getActiveRate() {
        return activeRate;
    }

    public int getActiveChannels() {
        return activeChannels;
    }

    public int getActiveBitDepth() {
        return activeBitDepth;
    }

    public boolean isUac2() {
        return activeUac2;
    }

    public int getActiveEncoding() {
        if (activeSubframeBytes == 4) return AudioFormat.ENCODING_PCM_32BIT;
        if (activeSubframeBytes == 3) return AudioFormat.ENCODING_PCM_24BIT_PACKED;
        return AudioFormat.ENCODING_PCM_16BIT;
    }

    public int getUnderruns() {
        long h = nativeHandle;
        return h != 0 ? DirectUsbAudioNative.nativeGetUnderruns(h) : 0;
    }

    public String getLastError() {
        return lastError;
    }

    public boolean open(UsbDevice device, int sampleRate, int channels, int srcEncoding) {
        close();
        lastError = "";

        if (!DirectUsbAudioNative.isLoaded()) {
            lastError = "Librería nativa USB no cargada: " + DirectUsbAudioNative.getLoadError();
            return false;
        }
        if (usbManager == null || device == null) {
            lastError = "Sin DAC USB disponible";
            return false;
        }
        if (!usbManager.hasPermission(device)) {
            lastError = "Falta permiso USB para acceso directo";
            return false;
        }

        UsbDeviceConnection conn = null;
        try {
            conn = usbManager.openDevice(device);
            if (conn == null) {
                lastError = "No se pudo abrir conexión USB con el DAC";
                return false;
            }
            int fd = conn.getFileDescriptor();
            if (fd < 0) {
                lastError = "File descriptor USB inválido";
                conn.close();
                return false;
            }

            byte[] rawDesc = conn.getRawDescriptors();
            UacDescriptorParser.UacProfile profile = UacDescriptorParser.parse(rawDesc);
            if (profile.outAlts.isEmpty()) {
                lastError = "El DAC no expone interfaz PCM UAC1/UAC2 OUT";
                conn.close();
                return false;
            }

            int[] uac2Rates = null;
            if (profile.isUac2 && profile.defaultClockId > 0) {
                uac2Rates = DirectUsbAudioNative.nativeQueryUac2SampleRates(
                        fd, profile.acInterface, profile.defaultClockId);
            }

            int targetBitDepth = encodingToBitDepth(srcEncoding);
            UacDescriptorParser.StreamAltSetting alt = profile.selectBestAlt(
                    sampleRate, channels, targetBitDepth, uac2Rates);
            if (alt == null) {
                lastError = "El DAC no soporta " + (sampleRate / 1000.0) + " kHz / " + channels + "ch por USB directo";
                conn.close();
                return false;
            }

            long handle = DirectUsbAudioNative.nativeOpen(
                    fd,
                    alt.acInterface,
                    alt.asInterface,
                    alt.altSetting,
                    alt.epOut,
                    alt.maxPacketSize,
                    alt.bInterval,
                    alt.isUac2,
                    alt.clockId,
                    sampleRate,
                    alt.channels,
                    alt.subframeBytes
            );
            if (handle == 0) {
                lastError = "El DAC rechazó la sesión isócrona USB (" + (alt.isUac2 ? "UAC2" : "UAC1") + ")";
                conn.close();
                return false;
            }

            this.connection = conn;
            this.nativeHandle = handle;
            this.activeRate = sampleRate;
            this.activeChannels = alt.channels;
            this.activeSubframeBytes = alt.subframeBytes;
            this.activeBitDepth = alt.bitResolution > 0 ? alt.bitResolution : (alt.subframeBytes * 8);
            this.activeUac2 = alt.isUac2;

            Log.i(TAG, "Opened Direct USB Audio (" + (alt.isUac2 ? "UAC2" : "UAC1")
                    + ") " + sampleRate + " Hz / " + activeBitDepth + "-bit (slot " + alt.subframeBytes + "B)");
            return true;
        } catch (Throwable t) {
            lastError = t.getMessage() != null ? t.getMessage() : "Error abriendo DAC USB directo";
            Log.e(TAG, "DirectUsbAudioSink.open failed: " + lastError, t);
            if (conn != null) {
                try {
                    conn.close();
                } catch (Throwable ignored) {
                }
            }
            return false;
        }
    }

    public int writePcm(ByteBuffer src, int size, int srcEncoding) {
        long h = nativeHandle;
        if (h == 0 || size <= 0) return -1;

        int srcBps = bytesPerSample(srcEncoding);
        int samples = size / srcBps;
        if (samples <= 0) return 0;

        int dstBps = activeSubframeBytes;
        int outLen = samples * dstBps;
        if (scratchOut.length < outLen) {
            scratchOut = new byte[outLen];
        }

        // Fast path when source format already matches DAC slot bytes (LE signed PCM)
        boolean exactFast = (srcEncoding == AudioFormat.ENCODING_PCM_16BIT && dstBps == 2)
                || (srcEncoding == AudioFormat.ENCODING_PCM_24BIT_PACKED && dstBps == 3)
                || (srcEncoding == AudioFormat.ENCODING_PCM_32BIT && dstBps == 4);
        if (exactFast) {
            src.get(scratchOut, 0, outLen);
            return DirectUsbAudioNative.nativeWrite(h, scratchOut, 0, outLen);
        }

        src.order(ByteOrder.LITTLE_ENDIAN);
        int w = 0;
        for (int i = 0; i < samples; i++) {
            int s32;
            if (srcEncoding == AudioFormat.ENCODING_PCM_16BIT) {
                s32 = src.getShort() << 16;
            } else if (srcEncoding == AudioFormat.ENCODING_PCM_24BIT_PACKED) {
                int b0 = src.get() & 0xFF;
                int b1 = src.get() & 0xFF;
                int b2 = src.get();
                s32 = (b0 << 8) | (b1 << 16) | (b2 << 24);
            } else if (srcEncoding == AudioFormat.ENCODING_PCM_32BIT) {
                s32 = src.getInt();
            } else if (srcEncoding == AudioFormat.ENCODING_PCM_FLOAT) {
                float f = Math.max(-1f, Math.min(1f, src.getFloat()));
                s32 = (int) (f * 2147483647.0f);
            } else {
                s32 = src.getShort() << 16;
            }

            if (dstBps == 4) {
                scratchOut[w++] = (byte) (s32 & 0xFF);
                scratchOut[w++] = (byte) ((s32 >> 8) & 0xFF);
                scratchOut[w++] = (byte) ((s32 >> 16) & 0xFF);
                scratchOut[w++] = (byte) ((s32 >> 24) & 0xFF);
            } else if (dstBps == 3) {
                scratchOut[w++] = (byte) ((s32 >> 8) & 0xFF);
                scratchOut[w++] = (byte) ((s32 >> 16) & 0xFF);
                scratchOut[w++] = (byte) ((s32 >> 24) & 0xFF);
            } else {
                short s16 = (short) (s32 >> 16);
                scratchOut[w++] = (byte) (s16 & 0xFF);
                scratchOut[w++] = (byte) ((s16 >> 8) & 0xFF);
            }
        }
        return DirectUsbAudioNative.nativeWrite(h, scratchOut, 0, w);
    }

    public void setPaused(boolean paused) {
        long h = nativeHandle;
        if (h != 0) DirectUsbAudioNative.nativeSetPaused(h, paused);
    }

    public void flush() {
        long h = nativeHandle;
        if (h != 0) DirectUsbAudioNative.nativeFlush(h);
    }

    public synchronized void close() {
        long h = nativeHandle;
        nativeHandle = 0;
        if (h != 0) {
            try {
                DirectUsbAudioNative.nativeClose(h);
            } catch (Throwable ignored) {
            }
        }
        UsbDeviceConnection c = connection;
        connection = null;
        if (c != null) {
            try {
                c.close();
            } catch (Throwable ignored) {
            }
        }
        activeRate = 0;
        activeChannels = 0;
        activeSubframeBytes = 0;
        activeBitDepth = 0;
        activeUac2 = false;
    }

    private static int encodingToBitDepth(int enc) {
        if (enc == AudioFormat.ENCODING_PCM_24BIT_PACKED) return 24;
        if (enc == AudioFormat.ENCODING_PCM_32BIT || enc == AudioFormat.ENCODING_PCM_FLOAT) return 32;
        return 16;
    }

    private static int bytesPerSample(int enc) {
        if (enc == AudioFormat.ENCODING_PCM_24BIT_PACKED) return 3;
        if (enc == AudioFormat.ENCODING_PCM_32BIT || enc == AudioFormat.ENCODING_PCM_FLOAT) return 4;
        return 2;
    }
}
