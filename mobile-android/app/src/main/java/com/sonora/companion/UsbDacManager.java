package com.sonora.companion;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioMixerAttributes;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public class UsbDacManager {
    public static final String ACTION_USB_PERMISSION = "com.sonora.companion.USB_PERMISSION";

    private final Context context;
    private final AudioManager audioManager;
    private final UsbManager usbManager;

    private boolean bitPerfectEnabled = true;
    private boolean bitPerfectActive = false;
    private int negotiatedRate = 0;
    private int negotiatedEncoding = AudioFormat.ENCODING_INVALID;

    public UsbDacManager(Context context) {
        this.context = context.getApplicationContext();
        this.audioManager = (AudioManager) this.context.getSystemService(Context.AUDIO_SERVICE);
        this.usbManager = (UsbManager) this.context.getSystemService(Context.USB_SERVICE);
    }

    public AudioDeviceInfo getUsbOutputDevice() {
        if (audioManager == null) return null;
        AudioDeviceInfo[] outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
        for (AudioDeviceInfo dev : outputs) {
            int type = dev.getType();
            if (type == AudioDeviceInfo.TYPE_USB_DEVICE || type == AudioDeviceInfo.TYPE_USB_HEADSET) {
                return dev;
            }
        }
        return null;
    }

    public UsbDevice getUsbAudioDevice() {
        if (usbManager == null) return null;
        HashMap<String, UsbDevice> devices = usbManager.getDeviceList();
        for (UsbDevice dev : devices.values()) {
            if (dev.getDeviceClass() == UsbConstants.USB_CLASS_AUDIO) {
                return dev;
            }
            for (int i = 0; i < dev.getInterfaceCount(); i++) {
                UsbInterface intf = dev.getInterface(i);
                if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_AUDIO) {
                    return dev;
                }
            }
        }
        return null;
    }

    public boolean hasUsbPermission() {
        UsbDevice dev = getUsbAudioDevice();
        return dev != null && usbManager != null && usbManager.hasPermission(dev);
    }

    public void requestUsbPermission() {
        UsbDevice dev = getUsbAudioDevice();
        if (dev == null || usbManager == null) return;
        if (usbManager.hasPermission(dev)) return;
        int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent pi = PendingIntent.getBroadcast(context, 0, new Intent(ACTION_USB_PERMISSION), flags);
        usbManager.requestPermission(dev, pi);
    }

    public void setBitPerfectEnabled(boolean enabled) {
        this.bitPerfectEnabled = enabled;
        if (!enabled) {
            clearPreferredMixer();
        }
    }

    public boolean isBitPerfectEnabled() {
        return bitPerfectEnabled;
    }

    public boolean isBitPerfectActive() {
        return bitPerfectActive;
    }

    public int getNegotiatedRate() {
        return negotiatedRate;
    }

    public String getNegotiatedEncodingLabel() {
        return encodingToString(negotiatedEncoding);
    }

    public boolean configureBitPerfect(int sampleRate, int pcmEncoding, int channelCount, boolean enabled) {
        this.bitPerfectEnabled = enabled;
        this.bitPerfectActive = false;
        this.negotiatedRate = sampleRate;
        this.negotiatedEncoding = pcmEncoding;

        AudioDeviceInfo usbOut = getUsbOutputDevice();
        if (usbOut == null || audioManager == null) {
            return false;
        }

        if (Build.VERSION.SDK_INT < 34) {
            return false;
        }

        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();

        if (!enabled) {
            clearPreferredMixer();
            return false;
        }

        try {
            List<AudioMixerAttributes> supported = audioManager.getSupportedMixerAttributes(usbOut);
            if (supported == null || supported.isEmpty()) return false;

            AudioMixerAttributes exactMatch = null;
            AudioMixerAttributes rateMatch = null;
            int bestRank = -1;

            for (AudioMixerAttributes mixer : supported) {
                if (mixer.getMixerBehavior() != AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT) continue;
                AudioFormat fmt = mixer.getFormat();
                if (fmt == null) continue;
                if (fmt.getSampleRate() != sampleRate) continue;
                if (fmt.getEncoding() == pcmEncoding) {
                    exactMatch = mixer;
                    break;
                }
                int rank = encodingRank(fmt.getEncoding());
                if (rank > bestRank) {
                    bestRank = rank;
                    rateMatch = mixer;
                }
            }

            AudioMixerAttributes chosen = exactMatch != null ? exactMatch : rateMatch;
            if (chosen != null) {
                boolean ok = audioManager.setPreferredMixerAttributes(attrs, usbOut, chosen);
                if (ok) {
                    this.bitPerfectActive = true;
                    this.negotiatedRate = chosen.getFormat().getSampleRate();
                    this.negotiatedEncoding = chosen.getFormat().getEncoding();
                    return true;
                }
            }
        } catch (Throwable ignored) {
            // Device/OEM rejected bit-perfect mixer attributes
        }
        return false;
    }

    public void clearPreferredMixer() {
        this.bitPerfectActive = false;
        if (Build.VERSION.SDK_INT < 34 || audioManager == null) return;
        AudioDeviceInfo usbOut = getUsbOutputDevice();
        if (usbOut == null) return;
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            audioManager.clearPreferredMixerAttributes(attrs, usbOut);
        } catch (Throwable ignored) {
        }
    }

    private int encodingRank(int encoding) {
        if (encoding == AudioFormat.ENCODING_PCM_32BIT) return 4;
        if (encoding == AudioFormat.ENCODING_PCM_24BIT_PACKED) return 3;
        if (encoding == AudioFormat.ENCODING_PCM_FLOAT) return 2;
        if (encoding == AudioFormat.ENCODING_PCM_16BIT) return 1;
        return 0;
    }

    public static String encodingToString(int encoding) {
        switch (encoding) {
            case AudioFormat.ENCODING_PCM_16BIT:
                return "16-bit";
            case AudioFormat.ENCODING_PCM_24BIT_PACKED:
                return "24-bit";
            case AudioFormat.ENCODING_PCM_32BIT:
                return "32-bit";
            case AudioFormat.ENCODING_PCM_FLOAT:
                return "32-bit Float";
            default:
                return "PCM";
        }
    }

    public String getStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            AudioDeviceInfo usbOut = getUsbOutputDevice();
            UsbDevice usbRaw = getUsbAudioDevice();
            boolean connected = usbOut != null || usbRaw != null;
            boolean bpSupported = false;
            Set<Integer> rates = new LinkedHashSet<>();

            if (usbOut != null) {
                int[] sr = usbOut.getSampleRates();
                if (sr != null) {
                    for (int r : sr) rates.add(r);
                }
                if (Build.VERSION.SDK_INT >= 34 && audioManager != null) {
                    try {
                        List<AudioMixerAttributes> list = audioManager.getSupportedMixerAttributes(usbOut);
                        for (AudioMixerAttributes m : list) {
                            if (m.getMixerBehavior() == AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT) {
                                bpSupported = true;
                                if (m.getFormat() != null && m.getFormat().getSampleRate() > 0) {
                                    rates.add(m.getFormat().getSampleRate());
                                }
                            }
                        }
                    } catch (Throwable ignored) {
                    }
                }
            }

            List<Integer> sortedRates = new ArrayList<>(rates);
            java.util.Collections.sort(sortedRates);
            JSONArray ratesArr = new JSONArray();
            for (int r : sortedRates) ratesArr.put(r);

            obj.put("isUsbConnected", connected);
            obj.put("dacName", usbOut != null ? String.valueOf(usbOut.getProductName()) : "");
            obj.put("usbProduct", usbRaw != null ? String.valueOf(usbRaw.getProductName()) : "");
            obj.put("hasUsbPermission", hasUsbPermission());
            obj.put("bitPerfectSupported", bpSupported);
            obj.put("bitPerfectEnabled", bitPerfectEnabled);
            obj.put("bitPerfectActive", bitPerfectActive);
            obj.put("negotiatedRate", negotiatedRate);
            obj.put("negotiatedEncoding", encodingToString(negotiatedEncoding));
            obj.put("supportedRates", ratesArr);
            obj.put("apiLevel", Build.VERSION.SDK_INT);
        } catch (Exception ignored) {
        }
        return obj.toString();
    }
}
