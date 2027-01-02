package com.sonora.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Parses raw USB Configuration Descriptors for USB Audio Class 1.0 (UAC1)
 * and USB Audio Class 2.0 (UAC2) PCM Isochronous OUT streaming interfaces.
 */
public final class UacDescriptorParser {

    public static final class StreamAltSetting {
        public int acInterface;
        public int asInterface;
        public int altSetting;
        public boolean isUac2;
        public int clockId;
        public int channels;
        public int subframeBytes; // 2, 3, or 4 bytes per sample slot
        public int bitResolution; // 16, 24, or 32 active bits
        public int epOut;
        public int maxPacketSize;
        public int bInterval;
        public int minRate;
        public int maxRate;
        public final List<Integer> discreteRates = new ArrayList<>();

        public boolean supportsRate(int rate, int[] uac2QueriedRates) {
            if (isUac2) {
                if (uac2QueriedRates != null && uac2QueriedRates.length > 0) {
                    for (int r : uac2QueriedRates) {
                        if (r == rate) return true;
                    }
                    return false;
                }
                // If GET_RANGE did not return rates, allow trying standard UAC2 rates
                return rate >= 44100 && rate <= 768000;
            }
            if (!discreteRates.isEmpty()) {
                return discreteRates.contains(rate);
            }
            if (minRate > 0 && maxRate >= minRate) {
                return rate >= minRate && rate <= maxRate;
            }
            return rate == 44100 || rate == 48000;
        }
    }

    public static final class UacProfile {
        public boolean isUac2 = false;
        public int acInterface = 0;
        public int defaultClockId = 0;
        public final List<StreamAltSetting> outAlts = new ArrayList<>();

        public List<Integer> getDeclaredRates() {
            Set<Integer> rates = new LinkedHashSet<>();
            for (StreamAltSetting alt : outAlts) {
                rates.addAll(alt.discreteRates);
            }
            List<Integer> list = new ArrayList<>(rates);
            Collections.sort(list);
            return list;
        }

        public StreamAltSetting selectBestAlt(int targetRate, int targetChannels, int targetBitDepth, int[] uac2QueriedRates) {
            StreamAltSetting best = null;
            int bestScore = Integer.MIN_VALUE;

            for (StreamAltSetting alt : outAlts) {
                if (alt.epOut == 0 || alt.maxPacketSize <= 0) continue;
                if (alt.subframeBytes < 2 || alt.subframeBytes > 4) continue;
                if (!alt.supportsRate(targetRate, uac2QueriedRates)) continue;

                int score = 0;
                // Prefer exact channel match (stereo = 2)
                if (alt.channels == targetChannels) {
                    score += 1000;
                } else if (alt.channels >= targetChannels) {
                    score += 200;
                } else {
                    continue;
                }

                // Prefer lossless bit depth: exact match highest, then widest container (32 > 24 > 16)
                if (alt.bitResolution == targetBitDepth) {
                    score += 500;
                } else if (alt.bitResolution > targetBitDepth) {
                    score += 300 + alt.bitResolution;
                } else {
                    // Fallback only if DAC doesn't support >= targetBitDepth
                    score += alt.bitResolution;
                }

                // Prefer UAC2 over UAC1 if both somehow exist
                if (alt.isUac2) score += 50;

                // Ensure packet bandwidth can actually carry this sample rate
                int pps = alt.isUac2 ? (8000 / (1 << Math.max(0, Math.min(6, alt.bInterval - 1)))) : 1000;
                int bytesPerSecNeeded = targetRate * alt.channels * alt.subframeBytes;
                int maxBytesPerSec = alt.maxPacketSize * Math.max(125, pps);
                if (maxBytesPerSec < bytesPerSecNeeded) {
                    continue;
                }

                if (score > bestScore) {
                    bestScore = score;
                    best = alt;
                }
            }
            return best;
        }
    }

    private UacDescriptorParser() {}

    public static UacProfile parse(byte[] raw) {
        UacProfile profile = new UacProfile();
        if (raw == null || raw.length < 9) return profile;

        int curIfClass = -1;
        int curIfSubClass = -1;
        int curIfProtocol = 0;
        int curIfNum = -1;
        int curAlt = 0;

        StreamAltSetting curOutAlt = null;
        boolean curAltIsPcm = false;
        int curUac2Channels = 0;

        int pos = 0;
        while (pos + 2 <= raw.length) {
            int len = raw[pos] & 0xFF;
            int type = raw[pos + 1] & 0xFF;
            if (len < 2 || pos + len > raw.length) break;

            if (type == 0x04 && len >= 9) { // INTERFACE descriptor
                flushIfValid(profile, curOutAlt, curAltIsPcm);
                curOutAlt = null;
                curAltIsPcm = false;
                curUac2Channels = 0;

                curIfNum = raw[pos + 2] & 0xFF;
                curAlt = raw[pos + 3] & 0xFF;
                curIfClass = raw[pos + 5] & 0xFF;
                curIfSubClass = raw[pos + 6] & 0xFF;
                curIfProtocol = raw[pos + 7] & 0xFF;

                if (curIfClass == 0x01 && curIfSubClass == 0x01) { // AudioControl
                    profile.acInterface = curIfNum;
                    if (curIfProtocol == 0x20) {
                        profile.isUac2 = true;
                    }
                } else if (curIfClass == 0x01 && curIfSubClass == 0x02 && curAlt > 0) { // AudioStreaming active alt
                    curOutAlt = new StreamAltSetting();
                    curOutAlt.acInterface = profile.acInterface;
                    curOutAlt.asInterface = curIfNum;
                    curOutAlt.altSetting = curAlt;
                    curOutAlt.isUac2 = (curIfProtocol == 0x20) || profile.isUac2;
                    curOutAlt.clockId = profile.defaultClockId;
                }
            } else if (type == 0x24 && len >= 3) { // CS_INTERFACE
                int subtype = raw[pos + 2] & 0xFF;
                if (curIfClass == 0x01 && curIfSubClass == 0x01) {
                    // UAC2 Clock Source Descriptor (subtype 0x0A)
                    if (subtype == 0x0A && len >= 8) {
                        int clockId = raw[pos + 3] & 0xFF;
                        if (profile.defaultClockId == 0 && clockId > 0) {
                            profile.defaultClockId = clockId;
                        }
                    }
                } else if (curIfClass == 0x01 && curIfSubClass == 0x02 && curOutAlt != null) {
                    if (subtype == 0x01) { // AS_GENERAL
                        if (curOutAlt.isUac2) {
                            if (len >= 11) {
                                int formatType = raw[pos + 5] & 0xFF;
                                int bmFormats = (raw[pos + 6] & 0xFF)
                                        | ((raw[pos + 7] & 0xFF) << 8)
                                        | ((raw[pos + 8] & 0xFF) << 16)
                                        | ((raw[pos + 9] & 0xFF) << 24);
                                curUac2Channels = raw[pos + 10] & 0xFF;
                                curAltIsPcm = (formatType == 0x01) && ((bmFormats & 0x01) != 0);
                            }
                        } else {
                            if (len >= 7) {
                                int wFormatTag = (raw[pos + 5] & 0xFF) | ((raw[pos + 6] & 0xFF) << 8);
                                curAltIsPcm = (wFormatTag == 0x0001); // PCM
                            }
                        }
                    } else if (subtype == 0x02) { // FORMAT_TYPE
                        if (curOutAlt.isUac2) {
                            if (len >= 6) {
                                int fmtType = raw[pos + 3] & 0xFF;
                                if (fmtType == 0x01) {
                                    curOutAlt.subframeBytes = raw[pos + 4] & 0xFF;
                                    curOutAlt.bitResolution = raw[pos + 5] & 0xFF;
                                    curOutAlt.channels = curUac2Channels > 0 ? curUac2Channels : 2;
                                }
                            }
                        } else {
                            if (len >= 8) {
                                int fmtType = raw[pos + 3] & 0xFF;
                                if (fmtType == 0x01) {
                                    curOutAlt.channels = raw[pos + 4] & 0xFF;
                                    curOutAlt.subframeBytes = raw[pos + 5] & 0xFF;
                                    curOutAlt.bitResolution = raw[pos + 6] & 0xFF;
                                    int samFreqType = raw[pos + 7] & 0xFF;
                                    if (samFreqType == 0 && len >= 14) {
                                        curOutAlt.minRate = read24Le(raw, pos + 8);
                                        curOutAlt.maxRate = read24Le(raw, pos + 11);
                                    } else {
                                        for (int i = 0; i < samFreqType && (pos + 8 + i * 3 + 3) <= pos + len; i++) {
                                            int r = read24Le(raw, pos + 8 + i * 3);
                                            if (r > 0) curOutAlt.discreteRates.add(r);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else if (type == 0x05 && len >= 7 && curOutAlt != null) { // ENDPOINT descriptor
                int epAddr = raw[pos + 2] & 0xFF;
                int bmAttr = raw[pos + 3] & 0xFF;
                int wMaxPacket = (raw[pos + 4] & 0xFF) | ((raw[pos + 5] & 0xFF) << 8);
                int bInterval = raw[pos + 6] & 0xFF;

                boolean isOut = (epAddr & 0x80) == 0;
                boolean isIso = (bmAttr & 0x03) == 0x01;
                if (isOut && isIso && curOutAlt.epOut == 0) {
                    int basePkt = wMaxPacket & 0x07FF;
                    int mult = 1 + ((wMaxPacket >> 11) & 0x03);
                    curOutAlt.epOut = epAddr;
                    curOutAlt.maxPacketSize = basePkt * mult;
                    curOutAlt.bInterval = bInterval;
                }
            }

            pos += len;
        }

        flushIfValid(profile, curOutAlt, curAltIsPcm);

        // Backfill clockId if AudioControl appeared after or had defaultClockId discovered later
        for (StreamAltSetting alt : profile.outAlts) {
            if (alt.isUac2 && alt.clockId == 0) {
                alt.clockId = profile.defaultClockId;
                alt.acInterface = profile.acInterface;
            }
        }
        return profile;
    }

    private static void flushIfValid(UacProfile profile, StreamAltSetting alt, boolean isPcm) {
        if (alt != null && isPcm && alt.epOut != 0 && alt.channels > 0 && alt.subframeBytes >= 2) {
            profile.outAlts.add(alt);
        }
    }

    private static int read24Le(byte[] data, int offset) {
        if (data == null || offset < 0 || offset + 3 > data.length) {
            return 0;
        }
        return (data[offset] & 0xFF)
                | ((data[offset + 1] & 0xFF) << 8)
                | ((data[offset + 2] & 0xFF) << 16);
    }
}
