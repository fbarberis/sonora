package com.sonora.companion;

import android.hardware.usb.UsbDevice;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Process;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.util.HashMap;

public class BitPerfectAudioEngine {
    private static final String TAG = "SonoraAudio";

    public interface Listener {
        void onPosition(double positionSec, double durationSec);
        void onStateChanged(boolean playing, boolean paused);
        void onGaplessAdvance(String url);
        void onEnded();
        void onError(String message);
    }

    private final UsbDacManager usbDacManager;
    private final File cacheDir;
    private final Listener listener;

    private Thread workerThread;
    private volatile boolean stopRequested = false;
    private volatile boolean paused = false;
    private volatile double pendingSeekSec = -1;
    private volatile float volume = 1.0f;
    private volatile boolean isPlaying = false;
    private volatile double currentDurationSec = 0;
    private volatile double currentPosSec = 0;
    private volatile AudioTrack activeTrack;
    private volatile DirectUsbAudioSink activeUsbSink;
    private volatile String nextUrl = null;
    private volatile boolean reconfigureTrackRequested = false;

    public BitPerfectAudioEngine(UsbDacManager usbDacManager, File cacheDir, Listener listener) {
        this.usbDacManager = usbDacManager;
        this.cacheDir = cacheDir;
        this.listener = listener;
    }

    public boolean isPlaying() {
        return isPlaying;
    }

    public boolean isPaused() {
        return paused;
    }

    public double getCurrentPosSec() {
        return currentPosSec;
    }

    public double getCurrentDurationSec() {
        return currentDurationSec;
    }

    public void setNextUrl(String url) {
        this.nextUrl = (url != null && !url.trim().isEmpty()) ? url.trim() : null;
    }

    public boolean isSoftwareVolumeBypassed() {
        DirectUsbAudioSink usb = activeUsbSink;
        if (usb != null && usb.isOpen()) return true;
        return volume >= 0.99f;
    }

    public void onUsbDeviceChanged(boolean attached) {
        if (!attached) {
            // Pause immediately on DAC disconnect to avoid blasting audio through the phone speaker
            if (isPlaying) {
                pause();
            }
            closeUsbSinkSafe(activeUsbSink);
            activeUsbSink = null;
            usbDacManager.clearDirectUsbState();
            usbDacManager.clearPreferredMixer();
        } else if (isPlaying || paused) {
            reconfigureTrackRequested = true;
        }
    }

    public void requestReconfigure() {
        if (isPlaying || paused) {
            reconfigureTrackRequested = true;
        }
    }

    public synchronized void play(String url, double startSec) {
        stopInternal();
        stopRequested = false;
        paused = false;
        reconfigureTrackRequested = false;
        nextUrl = null;
        pendingSeekSec = startSec > 0 ? startSec : -1;

        workerThread = new Thread(() -> runDecodeLoop(url), "SonoraBitPerfectAudio");
        workerThread.start();
    }

    public void pause() {
        paused = true;
        DirectUsbAudioSink usb = activeUsbSink;
        if (usb != null && usb.isOpen()) {
            usb.setPaused(true);
        }
        AudioTrack at = activeTrack;
        if (at != null && at.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) {
            try {
                at.pause();
            } catch (Throwable ignored) {
            }
        }
        listener.onStateChanged(false, true);
    }

    public void resume() {
        paused = false;
        DirectUsbAudioSink usb = activeUsbSink;
        if (usb != null && usb.isOpen()) {
            usb.setPaused(false);
        }
        AudioTrack at = activeTrack;
        if (at != null && at.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) {
            try {
                at.play();
            } catch (Throwable ignored) {
            }
        }
        listener.onStateChanged(true, false);
    }

    public void seekTo(double sec) {
        pendingSeekSec = Math.max(0, sec);
    }

    public void setVolume(float vol0to1) {
        float clamped = Math.max(0f, Math.min(1f, vol0to1));
        this.volume = clamped;
        AudioTrack at = activeTrack;
        if (at != null) {
            applyVolume(at);
        }
    }

    private void applyVolume(AudioTrack at) {
        float effective = (usbDacManager.isBitPerfectActive() && volume >= 0.99f) ? 1.0f : volume;
        try {
            at.setVolume(effective);
        } catch (Throwable ignored) {
        }
    }

    public synchronized void stop() {
        stopInternal();
        listener.onStateChanged(false, false);
    }

    private void stopInternal() {
        stopRequested = true;
        paused = false;
        Thread t = workerThread;
        if (t != null) {
            t.interrupt();
            try {
                t.join(600);
            } catch (InterruptedException ignored) {
            }
            workerThread = null;
        }
        isPlaying = false;
    }

    private void runDecodeLoop(String initialUrl) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        AudioTrack audioTrack = null;
        DirectUsbAudioSink usbSink = null;
        int trackRate = 0;
        int trackCh = 0;
        int trackDstEnc = AudioFormat.ENCODING_INVALID;
        String activeUrl = initialUrl;

        try {
            while (activeUrl != null && !stopRequested) {
                MediaExtractor extractor = null;
                MediaCodec codec = null;
                boolean advancedGapless = false;
                try {
                    extractor = new MediaExtractor();
                    Log.i(TAG, "Opening stream: " + activeUrl);
                    try {
                        extractor.setDataSource(activeUrl, new HashMap<>());
                    } catch (Throwable firstErr) {
                        Log.i(TAG, "Direct setDataSource failed (" + firstErr.getMessage() + "), buffering to cache file...");
                        File tmpFile = downloadStreamToCache(activeUrl);
                        if (tmpFile == null || stopRequested) return;
                        extractor.release();
                        extractor = new MediaExtractor();
                        extractor.setDataSource(tmpFile.getAbsolutePath());
                        Log.i(TAG, "Opened cached stream: " + tmpFile.length() + " bytes");
                    }

                    int audioTrackIdx = -1;
                    MediaFormat inputFormat = null;
                    for (int i = 0; i < extractor.getTrackCount(); i++) {
                        MediaFormat fmt = extractor.getTrackFormat(i);
                        String mime = fmt.getString(MediaFormat.KEY_MIME);
                        if (mime != null && mime.startsWith("audio/")) {
                            audioTrackIdx = i;
                            inputFormat = fmt;
                            break;
                        }
                    }
                    if (audioTrackIdx < 0 || inputFormat == null) {
                        listener.onError("No se encontró pista de audio en el stream");
                        return;
                    }

                    extractor.selectTrack(audioTrackIdx);
                    String mime = inputFormat.getString(MediaFormat.KEY_MIME);
                    if (inputFormat.containsKey(MediaFormat.KEY_DURATION)) {
                        currentDurationSec = inputFormat.getLong(MediaFormat.KEY_DURATION) / 1_000_000.0;
                    } else {
                        currentDurationSec = 0;
                    }

                    int sampleRate = inputFormat.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                            ? inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                            : 44100;
                    int channels = inputFormat.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                            ? inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                            : 2;
                    int srcEncoding = AudioFormat.ENCODING_PCM_16BIT;
                    if (Build.VERSION.SDK_INT >= 24 && inputFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                        srcEncoding = inputFormat.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    }

                    Log.i(TAG, "Track ready: " + mime + " " + sampleRate + " Hz, " + channels + "ch, srcEnc=" + srcEncoding);

                    codec = MediaCodec.createDecoderByType(mime);
                    codec.configure(inputFormat, null, null, 0);
                    codec.start();

                    if (pendingSeekSec >= 0) {
                        long us = (long) (pendingSeekSec * 1_000_000.0);
                        extractor.seekTo(us, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                        pendingSeekSec = -1;
                    }

                    // Reuse AudioTrack or DirectUsbAudioSink for true gapless when format matches
                    int desiredDstEnc = resolveDesiredDstEncoding(sampleRate, channels, srcEncoding);
                    boolean usbReusable = usbSink != null && usbSink.isOpen()
                            && !reconfigureTrackRequested
                            && sampleRate == trackRate
                            && channels == trackCh
                            && encodingToBitDepth(srcEncoding) <= usbSink.getActiveBitDepth();
                    boolean trackReusable = audioTrack != null
                            && !reconfigureTrackRequested
                            && sampleRate == trackRate
                            && channels == trackCh
                            && desiredDstEnc == trackDstEnc;

                    if (!usbReusable && !trackReusable) {
                        reconfigureTrackRequested = false;
                        releaseTrackSafe(audioTrack);
                        audioTrack = null;
                        activeTrack = null;
                        closeUsbSinkSafe(usbSink);
                        usbSink = null;
                        activeUsbSink = null;
                        usbDacManager.clearDirectUsbState();

                        OutputHolder out = openOutput(sampleRate, channels, srcEncoding);
                        usbSink = out.usbSink;
                        audioTrack = out.audioTrack;
                        activeUsbSink = usbSink;
                        activeTrack = audioTrack;
                        trackRate = sampleRate;
                        trackCh = channels;
                        trackDstEnc = out.dstEncoding;
                        if (audioTrack != null) {
                            applyVolume(audioTrack);
                            audioTrack.play();
                        }
                    }

                    isPlaying = true;
                    listener.onStateChanged(true, false);

                    MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                    boolean sawInputEos = false;
                    boolean sawOutputEos = false;
                    long lastEmitMs = 0;

                    while (!stopRequested && !sawOutputEos) {
                        if (paused) {
                            Thread.sleep(25);
                            continue;
                        }

                        if (reconfigureTrackRequested) {
                            reconfigureTrackRequested = false;
                            releaseTrackSafe(audioTrack);
                            audioTrack = null;
                            activeTrack = null;
                            closeUsbSinkSafe(usbSink);
                            usbSink = null;
                            activeUsbSink = null;
                            usbDacManager.clearDirectUsbState();

                            OutputHolder out = openOutput(sampleRate, channels, srcEncoding);
                            usbSink = out.usbSink;
                            audioTrack = out.audioTrack;
                            activeUsbSink = usbSink;
                            activeTrack = audioTrack;
                            trackRate = sampleRate;
                            trackCh = channels;
                            trackDstEnc = out.dstEncoding;
                            if (audioTrack != null) {
                                applyVolume(audioTrack);
                                audioTrack.play();
                            }
                            listener.onStateChanged(true, false);
                        }

                        double seekTarget = pendingSeekSec;
                        if (seekTarget >= 0) {
                            pendingSeekSec = -1;
                            extractor.seekTo((long) (seekTarget * 1_000_000.0), MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                            codec.flush();
                            if (usbSink != null && usbSink.isOpen()) {
                                usbSink.flush();
                            }
                            sawInputEos = false;
                            currentPosSec = seekTarget;
                            listener.onPosition(currentPosSec, currentDurationSec);
                        }

                        if (!sawInputEos) {
                            int inIdx = codec.dequeueInputBuffer(10_000);
                            if (inIdx >= 0) {
                                ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                                if (inBuf != null) {
                                    int read = extractor.readSampleData(inBuf, 0);
                                    if (read < 0) {
                                        codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                        sawInputEos = true;
                                    } else {
                                        long pts = extractor.getSampleTime();
                                        codec.queueInputBuffer(inIdx, 0, read, Math.max(0, pts), 0);
                                        extractor.advance();
                                    }
                                }
                            }
                        }

                        int outIdx = codec.dequeueOutputBuffer(info, 10_000);
                        if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                            MediaFormat outFmt = codec.getOutputFormat();
                            int newRate = outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                                    ? outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                                    : sampleRate;
                            int newCh = outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                                    ? outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                                    : channels;
                            int newEnc = srcEncoding;
                            if (Build.VERSION.SDK_INT >= 24 && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                                newEnc = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                            }
                            if (newRate != sampleRate || newCh != channels || newEnc != srcEncoding) {
                                sampleRate = newRate;
                                channels = newCh;
                                srcEncoding = newEnc;
                                releaseTrackSafe(audioTrack);
                                audioTrack = null;
                                activeTrack = null;
                                closeUsbSinkSafe(usbSink);
                                usbSink = null;
                                activeUsbSink = null;
                                usbDacManager.clearDirectUsbState();

                                OutputHolder out = openOutput(sampleRate, channels, srcEncoding);
                                usbSink = out.usbSink;
                                audioTrack = out.audioTrack;
                                activeUsbSink = usbSink;
                                activeTrack = audioTrack;
                                trackRate = sampleRate;
                                trackCh = channels;
                                trackDstEnc = out.dstEncoding;
                                if (audioTrack != null) {
                                    applyVolume(audioTrack);
                                    audioTrack.play();
                                }
                                listener.onStateChanged(true, false);
                            }
                        } else if (outIdx >= 0) {
                            ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                            if (outBuf != null && info.size > 0) {
                                outBuf.position(info.offset);
                                outBuf.limit(info.offset + info.size);
                                if (usbSink != null && usbSink.isOpen()) {
                                    int written = usbSink.writePcm(outBuf, info.size, srcEncoding);
                                    if (written < 0) {
                                        Log.w(TAG, "Direct USB write failed; reconfiguring output");
                                        closeUsbSinkSafe(usbSink);
                                        usbSink = null;
                                        activeUsbSink = null;
                                        usbDacManager.clearDirectUsbState();
                                        reconfigureTrackRequested = true;
                                    }
                                } else if (audioTrack != null) {
                                    writePcmLossless(audioTrack, outBuf, info.size, srcEncoding, trackDstEnc);
                                }
                            }
                            currentPosSec = info.presentationTimeUs / 1_000_000.0;
                            long nowMs = System.currentTimeMillis();
                            if (nowMs - lastEmitMs >= 300) {
                                lastEmitMs = nowMs;
                                listener.onPosition(currentPosSec, currentDurationSec);
                            }
                            codec.releaseOutputBuffer(outIdx, false);
                            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                                sawOutputEos = true;
                            }
                        }
                    }

                    if (!stopRequested && nextUrl != null) {
                        activeUrl = nextUrl;
                        nextUrl = null;
                        currentPosSec = 0;
                        advancedGapless = true;
                        listener.onGaplessAdvance(activeUrl);
                    } else {
                        activeUrl = null;
                    }
                } finally {
                    if (codec != null) {
                        try {
                            codec.stop();
                            codec.release();
                        } catch (Throwable ignored) {
                        }
                    }
                    if (extractor != null) {
                        try {
                            extractor.release();
                        } catch (Throwable ignored) {
                        }
                    }
                }
                if (!advancedGapless) break;
            }

            isPlaying = false;
            if (!stopRequested) {
                listener.onStateChanged(false, false);
                listener.onEnded();
            }
        } catch (InterruptedException ignored) {
            isPlaying = false;
        } catch (Throwable e) {
            isPlaying = false;
            Log.e(TAG, "Playback error: " + e.getMessage(), e);
            if (!stopRequested) {
                listener.onError(e.getMessage() != null ? e.getMessage() : "Error de reproducción nativa");
            }
        } finally {
            activeTrack = null;
            activeUsbSink = null;
            releaseTrackSafe(audioTrack);
            closeUsbSinkSafe(usbSink);
            usbDacManager.clearDirectUsbState();
            usbDacManager.clearPreferredMixer();
        }
    }

    private static final class OutputHolder {
        DirectUsbAudioSink usbSink;
        AudioTrack audioTrack;
        int dstEncoding;
    }

    private OutputHolder openOutput(int sampleRate, int channels, int srcEncoding) {
        OutputHolder out = new OutputHolder();
        boolean canTryDirectUsb = usbDacManager.isBitPerfectEnabled()
                && DirectUsbAudioNative.isLoaded()
                && usbDacManager.hasUsbPermission()
                && usbDacManager.getUsbAudioDevice() != null;

        boolean tryDirectFirst = canTryDirectUsb
                && (Build.VERSION.SDK_INT < 34 || usbDacManager.isDirectUsbPreferred());

        if (tryDirectFirst) {
            DirectUsbAudioSink sink = tryOpenDirectUsb(sampleRate, channels, srcEncoding);
            if (sink != null) {
                out.usbSink = sink;
                out.dstEncoding = sink.getActiveEncoding();
                return out;
            }
        }

        AudioTrack track = createAudioTrack(sampleRate, channels, srcEncoding);

        // On Android 14+, if OEM/DAC rejected MIXER_BEHAVIOR_BIT_PERFECT, fall back automatically to Layer 3
        if (!tryDirectFirst && canTryDirectUsb && !usbDacManager.isBitPerfectActive()) {
            DirectUsbAudioSink sink = tryOpenDirectUsb(sampleRate, channels, srcEncoding);
            if (sink != null) {
                releaseTrackSafe(track);
                out.usbSink = sink;
                out.dstEncoding = sink.getActiveEncoding();
                return out;
            }
        }

        out.audioTrack = track;
        out.dstEncoding = usbDacManager.isBitPerfectActive()
                ? usbDacManager.getNegotiatedEncoding()
                : srcEncoding;
        return out;
    }

    private DirectUsbAudioSink tryOpenDirectUsb(int sampleRate, int channels, int srcEncoding) {
        UsbDevice dev = usbDacManager.getUsbAudioDevice();
        if (dev == null) return null;
        DirectUsbAudioSink sink = new DirectUsbAudioSink(usbDacManager.getUsbManager());
        if (sink.open(dev, sampleRate, channels, srcEncoding)) {
            usbDacManager.setDirectUsbActive(
                    sink.getActiveRate(),
                    sink.getActiveEncoding(),
                    sink.getActiveBitDepth(),
                    sink.isUac2()
            );
            return sink;
        }
        usbDacManager.setDirectUsbFailureReason(sink.getLastError());
        sink.close();
        return null;
    }

    private void closeUsbSinkSafe(DirectUsbAudioSink sink) {
        if (sink == null) return;
        try {
            sink.close();
        } catch (Throwable ignored) {
        }
    }

    private int encodingToBitDepth(int encoding) {
        if (encoding == AudioFormat.ENCODING_PCM_24BIT_PACKED) return 24;
        if (encoding == AudioFormat.ENCODING_PCM_32BIT || encoding == AudioFormat.ENCODING_PCM_FLOAT) return 32;
        return 16;
    }

    private void releaseTrackSafe(AudioTrack at) {
        if (at == null) return;
        try {
            at.stop();
        } catch (Throwable ignored) {
        }
        try {
            at.release();
        } catch (Throwable ignored) {
        }
    }

    private int resolveDesiredDstEncoding(int sampleRate, int channels, int srcEncoding) {
        if (!usbDacManager.isBitPerfectEnabled() || usbDacManager.getUsbOutputDevice() == null) {
            return srcEncoding;
        }
        if (usbDacManager.isBitPerfectActive() && usbDacManager.getNegotiatedRate() == sampleRate) {
            return usbDacManager.getNegotiatedEncoding();
        }
        return srcEncoding;
    }

    private int bytesPerSample(int encoding) {
        switch (encoding) {
            case AudioFormat.ENCODING_PCM_24BIT_PACKED:
                return 3;
            case AudioFormat.ENCODING_PCM_32BIT:
            case AudioFormat.ENCODING_PCM_FLOAT:
                return 4;
            default:
                return 2;
        }
    }

    private void writePcmLossless(AudioTrack track, ByteBuffer src, int size, int srcEnc, int dstEnc) {
        if (srcEnc == dstEnc) {
            track.write(src, size, AudioTrack.WRITE_BLOCKING);
            return;
        }
        int srcBps = bytesPerSample(srcEnc);
        int samples = size / srcBps;
        if (samples <= 0) return;

        int dstBps = bytesPerSample(dstEnc);
        ByteBuffer out = ByteBuffer.allocate(samples * dstBps).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        src.order(java.nio.ByteOrder.LITTLE_ENDIAN);

        for (int i = 0; i < samples; i++) {
            int s32;
            if (srcEnc == AudioFormat.ENCODING_PCM_16BIT) {
                s32 = src.getShort() << 16;
            } else if (srcEnc == AudioFormat.ENCODING_PCM_24BIT_PACKED) {
                int b0 = src.get() & 0xFF;
                int b1 = src.get() & 0xFF;
                int b2 = src.get();
                s32 = (b0 << 8) | (b1 << 16) | (b2 << 24);
            } else if (srcEnc == AudioFormat.ENCODING_PCM_32BIT) {
                s32 = src.getInt();
            } else if (srcEnc == AudioFormat.ENCODING_PCM_FLOAT) {
                float f = Math.max(-1f, Math.min(1f, src.getFloat()));
                s32 = (int) (f * 2147483647.0f);
            } else {
                s32 = src.getShort() << 16;
            }

            if (dstEnc == AudioFormat.ENCODING_PCM_24BIT_PACKED) {
                out.put((byte) ((s32 >> 8) & 0xFF));
                out.put((byte) ((s32 >> 16) & 0xFF));
                out.put((byte) ((s32 >> 24) & 0xFF));
            } else if (dstEnc == AudioFormat.ENCODING_PCM_32BIT) {
                out.putInt(s32);
            } else if (dstEnc == AudioFormat.ENCODING_PCM_FLOAT) {
                out.putFloat(s32 / 2147483648.0f);
            } else {
                out.putShort((short) (s32 >> 16));
            }
        }
        out.flip();
        track.write(out, out.remaining(), AudioTrack.WRITE_BLOCKING);
    }

    private File downloadStreamToCache(String urlStr) {
        File tmpFile = new File(cacheDir, "sonora_stream.tmp");
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(20000);
            conn.connect();
            try (InputStream in = conn.getInputStream();
                 FileOutputStream out = new FileOutputStream(tmpFile)) {
                byte[] buf = new byte[32768];
                int n;
                while (!stopRequested && (n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
            }
            return tmpFile.exists() && tmpFile.length() > 0 ? tmpFile : null;
        } catch (Throwable e) {
            Log.e(TAG, "Cache download failed: " + e.getMessage(), e);
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private AudioTrack createAudioTrack(int sampleRate, int channels, int pcmEncoding) {
        int chMask = channels == 1 ? AudioFormat.CHANNEL_OUT_MONO : AudioFormat.CHANNEL_OUT_STEREO;
        int enc = pcmEncoding;
        if (enc != AudioFormat.ENCODING_PCM_16BIT
                && enc != AudioFormat.ENCODING_PCM_FLOAT
                && !(Build.VERSION.SDK_INT >= 31 && (enc == AudioFormat.ENCODING_PCM_24BIT_PACKED || enc == AudioFormat.ENCODING_PCM_32BIT))) {
            enc = AudioFormat.ENCODING_PCM_16BIT;
        }

        // Request Android 14+ Bit-Perfect USB DAC mixer attributes before constructing AudioTrack
        usbDacManager.configureBitPerfect(sampleRate, enc, channels, usbDacManager.isBitPerfectEnabled());

        int dstEnc = usbDacManager.isBitPerfectActive() ? usbDacManager.getNegotiatedEncoding() : enc;
        int frameSize = Math.max(1, channels * bytesPerSample(dstEnc));
        int minBuf = AudioTrack.getMinBufferSize(sampleRate, chMask, dstEnc);
        int rawBuf = Math.max(minBuf * 4, (sampleRate * frameSize) / 4);
        int bufSize = ((rawBuf + frameSize - 1) / frameSize) * frameSize;

        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();

        AudioFormat format = new AudioFormat.Builder()
                .setSampleRate(sampleRate)
                .setChannelMask(chMask)
                .setEncoding(dstEnc)
                .build();

        AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(format)
                .setBufferSizeInBytes(bufSize)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build();

        AudioDeviceInfo usbDev = usbDacManager.getUsbOutputDevice();
        if (usbDev != null) {
            try {
                track.setPreferredDevice(usbDev);
            } catch (Throwable ignored) {
            }
        }
        return track;
    }
}
