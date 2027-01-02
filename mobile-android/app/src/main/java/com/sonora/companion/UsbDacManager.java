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
    private boolean directUsbPreferred = Build.VERSION.SDK_INT < 34;
    private boolean directUsbActive = false;
    private String bitPerfectMode = "system";
    private int negotiatedRate = 0;
    private int negotiatedEncoding = AudioFormat.ENCODING_INVALID;
    private int negotiatedBitDepthOverride = 0;
    private String bitPerfectReason = "Sin DAC USB conectado";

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

    public UsbManager getUsbManager() {
        return usbManager;
    }

    public boolean isDirectUsbPreferred() {
        return directUsbPreferred;
    }

    public void setDirectUsbPreferred(boolean preferred) {
        this.directUsbPreferred = preferred;
    }

    public boolean isDirectUsbActive() {
        return directUsbActive;
    }

    public boolean isDirectUsbAvailable() {
        return DirectUsbAudioNative.isLoaded() && getUsbAudioDevice() != null;
    }

    public String getBitPerfectMode() {
        return bitPerfectMode;
    }

    public void setDirectUsbActive(int sampleRate, int encoding, int bitDepth, boolean isUac2) {
        this.directUsbActive = true;
        this.bitPerfectActive = true;
        this.negotiatedRate = sampleRate;
        this.negotiatedEncoding = encoding;
        this.negotiatedBitDepthOverride = bitDepth;
        this.bitPerfectMode = isUac2 ? "usb_direct_uac2" : "usb_direct_uac1";
        this.bitPerfectReason = "Direct USB " + (isUac2 ? "UAC2" : "UAC1")
                + " (" + (sampleRate / 1000.0) + " kHz / " + bitDepth + "-bit · AudioFlinger bypassed)";
    }

    public void setDirectUsbFailureReason(String reason) {
        if (!bitPerfectActive && reason != null && !reason.isEmpty()) {
            this.bitPerfectReason = reason;
        }
    }

    public void clearDirectUsbState() {
        if (this.directUsbActive) {
            this.directUsbActive = false;
            this.bitPerfectActive = false;
            this.negotiatedBitDepthOverride = 0;
            this.bitPerfectMode = "system";
        }
    }

    public void setBitPerfectEnabled(boolean enabled) {
        this.bitPerfectEnabled = enabled;
        if (!enabled) {
            clearDirectUsbState();
            clearPreferredMixer();
            this.bitPerfectMode = "system";
            this.bitPerfectReason = "Bit-Perfect desactivado por el usuario";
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

    public int getNegotiatedEncoding() {
        return negotiatedEncoding;
    }

    public int getNegotiatedBitDepth() {
        if (negotiatedBitDepthOverride > 0) {
            return negotiatedBitDepthOverride;
        }
        switch (negotiatedEncoding) {
            case AudioFormat.ENCODING_PCM_16BIT:
                return 16;
            case AudioFormat.ENCODING_PCM_24BIT_PACKED:
                return 24;
            case AudioFormat.ENCODING_PCM_32BIT:
            case AudioFormat.ENCODING_PCM_FLOAT:
                return 32;
            default:
                return 0;
        }
    }

    public String getBitPerfectReason() {
        return bitPerfectReason;
    }

    public String getNegotiatedEncodingLabel() {
        return encodingToString(negotiatedEncoding);
    }

    public boolean configureBitPerfect(int sampleRate, int pcmEncoding, int channelCount, boolean enabled) {
        this.bitPerfectEnabled = enabled;
        this.bitPerfectActive = false;
        this.directUsbActive = false;
        this.negotiatedBitDepthOverride = 0;
        this.bitPerfectMode = "system";
        this.negotiatedRate = sampleRate;
        this.negotiatedEncoding = pcmEncoding;

        AudioDeviceInfo usbOut = getUsbOutputDevice();
        if (usbOut == null || audioManager == null) {
            this.bitPerfectReason = getUsbAudioDevice() != null && !hasUsbPermission()
                    ? "Otorgá permiso USB para activar Direct USB Audio"
                    : "Sin DAC USB conectado";
            return false;
        }

        if (Build.VERSION.SDK_INT < 34) {
            this.bitPerfectReason = hasUsbPermission()
                    ? "Android " + Build.VERSION.SDK_INT + " (< 14): usando Capa 3 USB directo"
                    : "Android " + Build.VERSION.SDK_INT + " (< 14): otorgá permiso USB para Capa 3 directa";
            return false;
        }

        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();

        if (!enabled) {
            clearPreferredMixer();
            this.bitPerfectReason = "Bit-Perfect desactivado por el usuario";
            return false;
        }

        try {
            List<AudioMixerAttributes> supported = audioManager.getSupportedMixerAttributes(usbOut);
            if (supported == null || supported.isEmpty()) {
                this.bitPerfectReason = "El DAC/OEM no expone mixer bit-perfect";
                return false;
            }

            AudioMixerAttributes exactMatch = null;
            AudioMixerAttributes widerLosslessMatch = null;
            int minSrcRank = encodingRank(pcmEncoding);
            int bestWiderRank = -1;

            for (AudioMixerAttributes mixer : supported) {
                if (mixer.getMixerBehavior() != AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT) continue;
                AudioFormat fmt = mixer.getFormat();
                if (fmt == null) continue;
                if (fmt.getSampleRate() != sampleRate) continue;
                int enc = fmt.getEncoding();
                if (enc == pcmEncoding) {
                    exactMatch = mixer;
                    break;
                }
                int rank = encodingRank(enc);
                // Pick the widest lossless container that does not truncate source bits
                if (rank >= minSrcRank && rank > bestWiderRank) {
                    bestWiderRank = rank;
                    widerLosslessMatch = mixer;
                }
            }

            AudioMixerAttributes chosen = exactMatch != null ? exactMatch : widerLosslessMatch;
            if (chosen != null) {
                boolean ok = audioManager.setPreferredMixerAttributes(attrs, usbOut, chosen);
                if (ok) {
                    this.bitPerfectActive = true;
                    this.bitPerfectMode = "android14_mixer";
                    this.negotiatedRate = chosen.getFormat().getSampleRate();
                    this.negotiatedEncoding = chosen.getFormat().getEncoding();
                    this.bitPerfectReason = exactMatch != null
                            ? "Bit-Perfect exacto (" + (negotiatedRate / 1000.0) + " kHz / " + getNegotiatedBitDepth() + "-bit)"
                            : "Bit-Perfect contenedor " + encodingToString(negotiatedEncoding) + " sin pérdida";
                    return true;
                }
                this.bitPerfectReason = "Android rechazó setPreferredMixerAttributes";
            } else {
                this.bitPerfectReason = "El DAC no soporta bit-perfect a " + (sampleRate / 1000.0) + " kHz";
            }
        } catch (Throwable ignored) {
            this.bitPerfectReason = "El dispositivo/OEM bloqueó mixer bit-perfect";
        }
        return false;
    }

    public void clearPreferredMixer() {
        if (!directUsbActive) {
            this.bitPerfectActive = false;
            this.bitPerfectMode = "system";
        }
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
            obj.put("bitPerfectSupported", bpSupported || isDirectUsbAvailable());
            obj.put("bitPerfectEnabled", bitPerfectEnabled);
            obj.put("bitPerfectActive", bitPerfectActive);
            obj.put("bitPerfectMode", bitPerfectMode);
            obj.put("directUsbSupported", isDirectUsbAvailable());
            obj.put("directUsbActive", directUsbActive);
            obj.put("directUsbPreferred", directUsbPreferred);
            obj.put("nativeUsbLoaded", DirectUsbAudioNative.isLoaded());
            obj.put("negotiatedRate", negotiatedRate);
            obj.put("negotiatedEncoding", encodingToString(negotiatedEncoding));
            obj.put("negotiatedBitDepth", getNegotiatedBitDepth());
            obj.put("encodingId", negotiatedEncoding);
            obj.put("bitPerfectReason", bitPerfectReason);
            obj.put("supportedRates", ratesArr);
            obj.put("apiLevel", Build.VERSION.SDK_INT);
        } catch (Exception ignored) {
        }
        return obj.toString();
    }
}
