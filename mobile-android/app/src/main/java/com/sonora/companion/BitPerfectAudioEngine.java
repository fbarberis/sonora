package com.sonora.companion;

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

    public synchronized void play(String url, double startSec) {
        stopInternal();
        stopRequested = false;
        paused = false;
        pendingSeekSec = startSec > 0 ? startSec : -1;

        workerThread = new Thread(() -> runDecodeLoop(url), "SonoraBitPerfectAudio");
        workerThread.start();
    }

    public void pause() {
        paused = true;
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

    private void runDecodeLoop(String url) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        MediaExtractor extractor = null;
        MediaCodec codec = null;
        AudioTrack audioTrack = null;

        try {
            extractor = new MediaExtractor();
            Log.i(TAG, "Opening stream: " + url);
            try {
                extractor.setDataSource(url, new HashMap<>());
            } catch (Throwable firstErr) {
                Log.i(TAG, "Direct setDataSource failed (" + firstErr.getMessage() + "), buffering to cache file...");
                File tmpFile = downloadStreamToCache(url);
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
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;
            if (Build.VERSION.SDK_INT >= 24 && inputFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                pcmEncoding = inputFormat.getInteger(MediaFormat.KEY_PCM_ENCODING);
            }

            Log.i(TAG, "Track ready: " + mime + " " + sampleRate + " Hz, " + channels + "ch, enc=" + pcmEncoding);

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(inputFormat, null, null, 0);
            codec.start();

            if (pendingSeekSec >= 0) {
                long us = (long) (pendingSeekSec * 1_000_000.0);
                extractor.seekTo(us, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                pendingSeekSec = -1;
            }

            audioTrack = createAudioTrack(sampleRate, channels, pcmEncoding);
            activeTrack = audioTrack;
            applyVolume(audioTrack);
            audioTrack.play();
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

                double seekTarget = pendingSeekSec;
                if (seekTarget >= 0) {
                    pendingSeekSec = -1;
                    extractor.seekTo((long) (seekTarget * 1_000_000.0), MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                    codec.flush();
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
                    int newEnc = pcmEncoding;
                    if (Build.VERSION.SDK_INT >= 24 && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                        newEnc = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    }
                    if (newRate != sampleRate || newCh != channels || newEnc != pcmEncoding) {
                        sampleRate = newRate;
                        channels = newCh;
                        pcmEncoding = newEnc;
                        if (audioTrack != null) {
                            try {
                                audioTrack.stop();
                                audioTrack.release();
                            } catch (Throwable ignored) {
                            }
                        }
                        audioTrack = createAudioTrack(sampleRate, channels, pcmEncoding);
                        activeTrack = audioTrack;
                        applyVolume(audioTrack);
                        audioTrack.play();
                    }
                } else if (outIdx >= 0) {
                    ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                    if (outBuf != null && info.size > 0 && audioTrack != null) {
                        outBuf.position(info.offset);
                        outBuf.limit(info.offset + info.size);
                        audioTrack.write(outBuf, info.size, AudioTrack.WRITE_BLOCKING);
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
            if (audioTrack != null) {
                try {
                    audioTrack.stop();
                    audioTrack.release();
                } catch (Throwable ignored) {
                }
            }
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
            usbDacManager.clearPreferredMixer();
        }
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

        int minBuf = AudioTrack.getMinBufferSize(sampleRate, chMask, enc);
        int bufSize = Math.max(minBuf * 4, sampleRate * channels * 2 / 4);

        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();

        AudioFormat format = new AudioFormat.Builder()
                .setSampleRate(sampleRate)
                .setChannelMask(chMask)
                .setEncoding(enc)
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
