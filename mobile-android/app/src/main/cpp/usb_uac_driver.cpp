#include <jni.h>
#include <android/log.h>
#include <linux/usbdevice_fs.h>
#include <linux/usb/ch9.h>
#include <sys/ioctl.h>
#include <sys/resource.h>
#include <poll.h>
#include <errno.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <set>
#include <thread>
#include <vector>

#define LOG_TAG "SonoraUsbUac"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

constexpr int NUM_URBS = 8;
constexpr int PACKETS_PER_URB = 8;
constexpr size_t RING_CAPACITY = 512 * 1024; // 512 KB (~300ms @ 192kHz/32-bit stereo)

struct UrbSlot {
    struct usbdevfs_urb* urb = nullptr;
    std::vector<uint8_t> buffer;
    bool inFlight = false;
};

struct UsbAudioSession {
    int fd = -1; // Owned by Java UsbDeviceConnection; never closed here
    int acInterface = 0;
    int asInterface = 1;
    int altSetting = 1;
    int epOut = 0;
    int maxPacketSize = 0;
    int bInterval = 1;
    bool isUac2 = false;
    int clockId = 0;
    int sampleRate = 44100;
    int channels = 2;
    int bytesPerSample = 2;
    int frameBytes = 4;
    int packetsPerSecond = 1000;
    int baseFramesPerPacket = 44;
    int remFramesPerPacket = 100;
    int fracAccum = 0;

    bool interfaceClaimed = false;
    std::atomic<bool> running{false};
    std::atomic<bool> paused{false};
    std::atomic<bool> fatalError{false};
    std::atomic<int> underrunCount{0};

    std::mutex bufMutex;
    std::condition_variable spaceCv;
    std::vector<uint8_t> ring;
    size_t ringHead = 0;
    size_t ringTail = 0;
    size_t ringCount = 0;

    std::vector<UrbSlot> urbs;
    std::thread isoThread;

    UsbAudioSession() : ring(RING_CAPACITY, 0) {}

    size_t readFromRing(uint8_t* dst, size_t len, bool isPaused) {
        if (isPaused) {
            std::memset(dst, 0, len);
            return len;
        }
        std::unique_lock<std::mutex> lock(bufMutex);
        size_t avail = std::min(len, ringCount);
        if (avail > 0) {
            size_t first = std::min(avail, RING_CAPACITY - ringHead);
            std::memcpy(dst, ring.data() + ringHead, first);
            if (avail > first) {
                std::memcpy(dst + first, ring.data(), avail - first);
            }
            ringHead = (ringHead + avail) % RING_CAPACITY;
            ringCount -= avail;
        }
        lock.unlock();
        if (avail > 0) {
            spaceCv.notify_one();
        }
        if (avail < len) {
            std::memset(dst + avail, 0, len - avail);
            underrunCount.fetch_add(1, std::memory_order_relaxed);
        }
        return avail;
    }

    void flushRing() {
        std::lock_guard<std::mutex> lock(bufMutex);
        ringHead = 0;
        ringTail = 0;
        ringCount = 0;
        spaceCv.notify_all();
    }

    int nextPacketBytes() {
        int frames = baseFramesPerPacket;
        fracAccum += remFramesPerPacket;
        if (fracAccum >= packetsPerSecond) {
            frames += 1;
            fracAccum -= packetsPerSecond;
        }
        int bytes = frames * frameBytes;
        int maxAligned = (maxPacketSize / frameBytes) * frameBytes;
        if (maxAligned > 0 && bytes > maxAligned) {
            bytes = maxAligned;
        }
        if (bytes < frameBytes) {
            bytes = frameBytes;
        }
        return bytes;
    }

    void prepareUrb(UrbSlot& slot) {
        auto* urb = slot.urb;
        urb->type = USBDEVFS_URB_TYPE_ISO;
        urb->endpoint = static_cast<unsigned char>(epOut);
        urb->status = 0;
        urb->flags = USBDEVFS_URB_ISO_ASAP;
        urb->number_of_packets = PACKETS_PER_URB;
        urb->error_count = 0;
        urb->actual_length = 0;
        urb->usercontext = &slot;

        bool isPaused = paused.load(std::memory_order_acquire);
        size_t totalBytes = 0;
        for (int p = 0; p < PACKETS_PER_URB; ++p) {
            int pktBytes = nextPacketBytes();
            urb->iso_frame_desc[p].length = static_cast<unsigned int>(pktBytes);
            urb->iso_frame_desc[p].actual_length = 0;
            urb->iso_frame_desc[p].status = 0;
            totalBytes += static_cast<size_t>(pktBytes);
        }

        if (slot.buffer.size() < totalBytes) {
            slot.buffer.resize(totalBytes);
        }
        urb->buffer = slot.buffer.data();
        urb->buffer_length = static_cast<int>(totalBytes);

        readFromRing(slot.buffer.data(), totalBytes, isPaused);
    }

    void runIsoLoop() {
        setpriority(PRIO_PROCESS, 0, -19);

        // Allocate and prime URB pool
        size_t urbStructSize = sizeof(struct usbdevfs_urb)
                + sizeof(struct usbdevfs_iso_packet_desc) * PACKETS_PER_URB;
        size_t maxUrbBuf = static_cast<size_t>(std::max(maxPacketSize, frameBytes * 64)) * PACKETS_PER_URB;

        urbs.resize(NUM_URBS);
        for (int i = 0; i < NUM_URBS; ++i) {
            urbs[i].urb = static_cast<struct usbdevfs_urb*>(std::calloc(1, urbStructSize));
            urbs[i].buffer.resize(maxUrbBuf, 0);
            urbs[i].inFlight = false;
        }

        int submitted = 0;
        for (int i = 0; i < NUM_URBS && running.load(std::memory_order_acquire); ++i) {
            prepareUrb(urbs[i]);
            if (ioctl(fd, USBDEVFS_SUBMITURB, urbs[i].urb) == 0) {
                urbs[i].inFlight = true;
                submitted++;
            } else {
                LOGE("Initial USBDEVFS_SUBMITURB[%d] failed: errno=%d (%s)", i, errno, std::strerror(errno));
                if (errno == ENODEV || errno == ESHUTDOWN || errno == EBADF) {
                    fatalError.store(true, std::memory_order_release);
                    break;
                }
            }
        }

        if (submitted == 0) {
            LOGE("No ISO URBs could be submitted; aborting USB stream");
            fatalError.store(true, std::memory_order_release);
            running.store(false, std::memory_order_release);
        }

        struct pollfd pfd{};
        pfd.fd = fd;
        pfd.events = POLLOUT;

        while (running.load(std::memory_order_acquire) && !fatalError.load(std::memory_order_acquire)) {
            int pr = poll(&pfd, 1, 20);
            if (pr < 0) {
                if (errno == EINTR) continue;
                LOGE("poll() failed: errno=%d", errno);
                fatalError.store(true, std::memory_order_release);
                break;
            }
            if (pfd.revents & (POLLERR | POLLHUP | POLLNVAL)) {
                LOGW("USB fd poll hangup/error revents=0x%x", pfd.revents);
                fatalError.store(true, std::memory_order_release);
                break;
            }

            while (running.load(std::memory_order_acquire) && !fatalError.load(std::memory_order_acquire)) {
                struct usbdevfs_urb* reaped = nullptr;
                int rc = ioctl(fd, USBDEVFS_REAPURBNDELAY, &reaped);
                if (rc < 0) {
                    if (errno == EAGAIN) break;
                    if (errno == ENODEV || errno == ESHUTDOWN || errno == EBADF) {
                        LOGW("USB device disconnected during reap: errno=%d", errno);
                        fatalError.store(true, std::memory_order_release);
                        break;
                    }
                    break;
                }
                if (!reaped) break;

                auto* slot = static_cast<UrbSlot*>(reaped->usercontext);
                if (!slot) continue;
                slot->inFlight = false;

                if (!running.load(std::memory_order_acquire) || fatalError.load(std::memory_order_acquire)) break;

                prepareUrb(*slot);
                if (ioctl(fd, USBDEVFS_SUBMITURB, slot->urb) == 0) {
                    slot->inFlight = true;
                } else {
                    LOGE("Resubmit USBDEVFS_SUBMITURB failed: errno=%d (%s)", errno, std::strerror(errno));
                    if (errno == ENODEV || errno == ESHUTDOWN || errno == EBADF) {
                        fatalError.store(true, std::memory_order_release);
                        break;
                    }
                }
            }
        }

        // Discard and reap any in-flight URBs cleanly
        for (auto& slot : urbs) {
            if (slot.inFlight && slot.urb) {
                ioctl(fd, USBDEVFS_DISCARDURB, slot.urb);
            }
        }
        for (int tries = 0; tries < NUM_URBS * 2; ++tries) {
            bool anyInFlight = false;
            for (const auto& slot : urbs) {
                if (slot.inFlight) {
                    anyInFlight = true;
                    break;
                }
            }
            if (!anyInFlight) break;
            struct usbdevfs_urb* reaped = nullptr;
            int rc = ioctl(fd, USBDEVFS_REAPURBNDELAY, &reaped);
            if (rc == 0 && reaped && reaped->usercontext) {
                static_cast<UrbSlot*>(reaped->usercontext)->inFlight = false;
            } else if (errno == EAGAIN) {
                std::this_thread::sleep_for(std::chrono::milliseconds(2));
            } else {
                break;
            }
        }

        for (auto& slot : urbs) {
            if (slot.urb) {
                std::free(slot.urb);
                slot.urb = nullptr;
            }
        }
        urbs.clear();
        spaceCv.notify_all();
    }
};

int usbControlTransfer(
        int fd,
        uint8_t requestType,
        uint8_t request,
        uint16_t value,
        uint16_t index,
        void* data,
        uint16_t length,
        uint32_t timeoutMs = 1000) {
    struct usbdevfs_ctrltransfer ctrl{};
    ctrl.bRequestType = requestType;
    ctrl.bRequest = request;
    ctrl.wValue = value;
    ctrl.wIndex = index;
    ctrl.wLength = length;
    ctrl.timeout = timeoutMs;
    ctrl.data = data;
    return ioctl(fd, USBDEVFS_CONTROL, &ctrl);
}

bool setSampleRate(
        int fd,
        int acInterface,
        int epOut,
        bool isUac2,
        int clockId,
        int sampleRate) {
    if (isUac2) {
        uint8_t freq[4];
        freq[0] = static_cast<uint8_t>(sampleRate & 0xFF);
        freq[1] = static_cast<uint8_t>((sampleRate >> 8) & 0xFF);
        freq[2] = static_cast<uint8_t>((sampleRate >> 16) & 0xFF);
        freq[3] = static_cast<uint8_t>((sampleRate >> 24) & 0xFF);
        uint16_t wIndex = static_cast<uint16_t>(((clockId & 0xFF) << 8) | (acInterface & 0xFF));
        // UAC2 CS_SAM_FREQ_CONTROL (0x01 << 8) SET_CUR (0x01)
        int rc = usbControlTransfer(fd, 0x21, 0x01, 0x0100, wIndex, freq, 4);
        if (rc < 0) {
            LOGW("UAC2 SET_CUR %d Hz failed (clockId=%d, ac=%d): errno=%d", sampleRate, clockId, acInterface, errno);
            return false;
        }
        LOGI("UAC2 sample rate set to %d Hz (clockId=%d)", sampleRate, clockId);
        return true;
    } else {
        uint8_t freq[3];
        freq[0] = static_cast<uint8_t>(sampleRate & 0xFF);
        freq[1] = static_cast<uint8_t>((sampleRate >> 8) & 0xFF);
        freq[2] = static_cast<uint8_t>((sampleRate >> 16) & 0xFF);
        // UAC1 SAMPLING_FREQ_CONTROL (0x01 << 8) SET_CUR (0x01) on Endpoint
        int rc = usbControlTransfer(fd, 0x22, 0x01, 0x0100, static_cast<uint16_t>(epOut & 0xFF), freq, 3);
        if (rc < 0) {
            LOGW("UAC1 SET_CUR %d Hz on ep=0x%02x returned errno=%d (may be fixed-rate DAC)", sampleRate, epOut, errno);
            // Many UAC1 single-rate DACs stall SET_CUR; tolerate non-fatal stall
            return errno == EPIPE;
        }
        LOGI("UAC1 sample rate set to %d Hz (ep=0x%02x)", sampleRate, epOut);
        return true;
    }
}

uint32_t readLe32(const uint8_t* p) {
    return static_cast<uint32_t>(p[0])
            | (static_cast<uint32_t>(p[1]) << 8)
            | (static_cast<uint32_t>(p[2]) << 16)
            | (static_cast<uint32_t>(p[3]) << 24);
}

} // namespace

extern "C" JNIEXPORT jintArray JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeQueryUac2SampleRates(
        JNIEnv* env,
        jclass /* clazz */,
        jint fd,
        jint acInterface,
        jint clockId) {
    if (fd < 0 || clockId <= 0) {
        return env->NewIntArray(0);
    }

    uint8_t buf[512];
    std::memset(buf, 0, sizeof(buf));
    uint16_t wIndex = static_cast<uint16_t>(((clockId & 0xFF) << 8) | (acInterface & 0xFF));
    // UAC2 GET_RANGE (0x02) on CS_SAM_FREQ_CONTROL (0x0100)
    int rc = usbControlTransfer(fd, 0xA1, 0x02, 0x0100, wIndex, buf, sizeof(buf));
    if (rc < 2) {
        LOGW("UAC2 GET_RANGE failed (clockId=%d, ac=%d): rc=%d errno=%d", clockId, acInterface, rc, errno);
        return env->NewIntArray(0);
    }

    uint16_t numSubRanges = static_cast<uint16_t>(buf[0] | (buf[1] << 8));
    static constexpr int kStandardRates[] = {
            44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000, 705600, 768000
    };

    std::set<int> rates;
    int offset = 2;
    for (uint16_t i = 0; i < numSubRanges && offset + 12 <= rc; ++i, offset += 12) {
        uint32_t dMin = readLe32(buf + offset);
        uint32_t dMax = readLe32(buf + offset + 4);
        uint32_t dRes = readLe32(buf + offset + 8);
        if (dMin >= 8000 && dMin <= 768000) rates.insert(static_cast<int>(dMin));
        if (dMax >= 8000 && dMax <= 768000) rates.insert(static_cast<int>(dMax));
        if (dMax > dMin) {
            for (int r : kStandardRates) {
                uint32_t ur = static_cast<uint32_t>(r);
                if (ur >= dMin && ur <= dMax) {
                    if (dRes == 0 || ((ur - dMin) % dRes) == 0) {
                        rates.insert(r);
                    }
                }
            }
        }
    }

    std::vector<jint> out(rates.begin(), rates.end());
    jintArray arr = env->NewIntArray(static_cast<jsize>(out.size()));
    if (!out.empty()) {
        env->SetIntArrayRegion(arr, 0, static_cast<jsize>(out.size()), out.data());
    }
    return arr;
}

extern "C" JNIEXPORT jlong JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeOpen(
        JNIEnv* /* env */,
        jclass /* clazz */,
        jint fd,
        jint acInterface,
        jint asInterface,
        jint altSetting,
        jint epOut,
        jint maxPacketSize,
        jint bInterval,
        jboolean isUac2,
        jint clockId,
        jint sampleRate,
        jint channels,
        jint bytesPerSample) {
    if (fd < 0 || sampleRate <= 0 || channels <= 0 || bytesPerSample < 2 || bytesPerSample > 4) {
        LOGE("Invalid nativeOpen params");
        return 0;
    }

    // 1. Detach kernel snd-usb-audio driver from AudioStreaming interface if attached
    struct usbdevfs_ioctl disconnectCmd{};
    disconnectCmd.ifno = asInterface;
    disconnectCmd.ioctl_code = USBDEVFS_DISCONNECT;
    disconnectCmd.data = nullptr;
    if (ioctl(fd, USBDEVFS_IOCTL, &disconnectCmd) < 0 && errno != ENODATA) {
        LOGW("USBDEVFS_DISCONNECT on if=%d returned errno=%d (continuing)", asInterface, errno);
    }

    // 2. Claim AudioStreaming interface
    int ifNum = asInterface;
    if (ioctl(fd, USBDEVFS_CLAIMINTERFACE, &ifNum) < 0) {
        LOGE("USBDEVFS_CLAIMINTERFACE(%d) failed: errno=%d (%s)", asInterface, errno, std::strerror(errno));
        return 0;
    }

    // 3. Select requested alternate setting
    struct usbdevfs_setinterface setIntf{};
    setIntf.interface = static_cast<unsigned int>(asInterface);
    setIntf.altsetting = static_cast<unsigned int>(altSetting);
    if (ioctl(fd, USBDEVFS_SETINTERFACE, &setIntf) < 0) {
        LOGE("USBDEVFS_SETINTERFACE(%d, alt=%d) failed: errno=%d (%s)",
             asInterface, altSetting, errno, std::strerror(errno));
        ioctl(fd, USBDEVFS_RELEASEINTERFACE, &ifNum);
        return 0;
    }

    // 4. Configure sample rate on endpoint (UAC1) or clock source (UAC2)
    if (!setSampleRate(fd, acInterface, epOut, isUac2 == JNI_TRUE, clockId, sampleRate)) {
        // Restore alt 0 and release if UAC2 clock programming strictly failed
        if (isUac2 == JNI_TRUE) {
            setIntf.altsetting = 0;
            ioctl(fd, USBDEVFS_SETINTERFACE, &setIntf);
            ioctl(fd, USBDEVFS_RELEASEINTERFACE, &ifNum);
            return 0;
        }
    }

    auto* session = new UsbAudioSession();
    session->fd = fd;
    session->acInterface = acInterface;
    session->asInterface = asInterface;
    session->altSetting = altSetting;
    session->epOut = epOut;
    session->maxPacketSize = maxPacketSize;
    session->bInterval = bInterval;
    session->isUac2 = (isUac2 == JNI_TRUE);
    session->clockId = clockId;
    session->sampleRate = sampleRate;
    session->channels = channels;
    session->bytesPerSample = bytesPerSample;
    session->frameBytes = channels * bytesPerSample;
    session->interfaceClaimed = true;

    if (session->isUac2) {
        int exp = std::clamp(bInterval - 1, 0, 6);
        int pps = 8000 / (1 << exp);
        session->packetsPerSecond = std::max(125, pps);
    } else {
        session->packetsPerSecond = 1000;
    }
    session->baseFramesPerPacket = sampleRate / session->packetsPerSecond;
    session->remFramesPerPacket = sampleRate % session->packetsPerSecond;
    session->fracAccum = 0;

    LOGI("Direct USB Audio opened: %s %d Hz / %dch / %dB subslot, ep=0x%02x, maxPkt=%d, pps=%d",
         session->isUac2 ? "UAC2" : "UAC1",
         sampleRate, channels, bytesPerSample, epOut, maxPacketSize, session->packetsPerSecond);

    session->running.store(true, std::memory_order_release);
    session->isoThread = std::thread([session]() {
        session->runIsoLoop();
    });

    return reinterpret_cast<jlong>(session);
}

extern "C" JNIEXPORT jint JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeWrite(
        JNIEnv* env,
        jclass /* clazz */,
        jlong handle,
        jbyteArray data,
        jint offset,
        jint length) {
    auto* session = reinterpret_cast<UsbAudioSession*>(handle);
    if (!session || !data || length <= 0) return 0;
    jsize arrLen = env->GetArrayLength(data);
    if (offset < 0 || offset > arrLen || length > arrLen - offset) {
        return -1;
    }
    if (!session->running.load(std::memory_order_acquire) || session->fatalError.load(std::memory_order_acquire)) {
        return -1;
    }

    jbyte* raw = env->GetByteArrayElements(data, nullptr);
    if (!raw) return -1;

    const auto* src = reinterpret_cast<const uint8_t*>(raw + offset);
    int written = 0;

    while (written < length
           && session->running.load(std::memory_order_acquire)
           && !session->fatalError.load(std::memory_order_acquire)) {
        std::unique_lock<std::mutex> lock(session->bufMutex);
        if (session->ringCount >= RING_CAPACITY) {
            session->spaceCv.wait_for(lock, std::chrono::milliseconds(40));
            continue;
        }
        size_t freeSpace = RING_CAPACITY - session->ringCount;
        size_t toCopy = std::min(freeSpace, static_cast<size_t>(length - written));
        size_t first = std::min(toCopy, RING_CAPACITY - session->ringTail);
        std::memcpy(session->ring.data() + session->ringTail, src + written, first);
        if (toCopy > first) {
            std::memcpy(session->ring.data(), src + written + first, toCopy - first);
        }
        session->ringTail = (session->ringTail + toCopy) % RING_CAPACITY;
        session->ringCount += toCopy;
        written += static_cast<int>(toCopy);
    }

    env->ReleaseByteArrayElements(data, raw, JNI_ABORT);
    return session->fatalError.load(std::memory_order_acquire) ? -1 : written;
}

extern "C" JNIEXPORT void JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeFlush(
        JNIEnv* /* env */,
        jclass /* clazz */,
        jlong handle) {
    auto* session = reinterpret_cast<UsbAudioSession*>(handle);
    if (!session) return;
    session->flushRing();
}

extern "C" JNIEXPORT void JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeSetPaused(
        JNIEnv* /* env */,
        jclass /* clazz */,
        jlong handle,
        jboolean paused) {
    auto* session = reinterpret_cast<UsbAudioSession*>(handle);
    if (!session) return;
    session->paused.store(paused == JNI_TRUE, std::memory_order_release);
}

extern "C" JNIEXPORT jint JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeGetUnderruns(
        JNIEnv* /* env */,
        jclass /* clazz */,
        jlong handle) {
    auto* session = reinterpret_cast<UsbAudioSession*>(handle);
    if (!session) return 0;
    return session->underrunCount.load(std::memory_order_relaxed);
}

extern "C" JNIEXPORT void JNICALL
Java_com_sonora_companion_DirectUsbAudioNative_nativeClose(
        JNIEnv* /* env */,
        jclass /* clazz */,
        jlong handle) {
    auto* session = reinterpret_cast<UsbAudioSession*>(handle);
    if (!session) return;

    session->running.store(false, std::memory_order_release);
    session->spaceCv.notify_all();
    if (session->isoThread.joinable()) {
        session->isoThread.join();
    }

    if (session->interfaceClaimed && session->fd >= 0) {
        struct usbdevfs_setinterface setIntf{};
        setIntf.interface = static_cast<unsigned int>(session->asInterface);
        setIntf.altsetting = 0;
        ioctl(session->fd, USBDEVFS_SETINTERFACE, &setIntf);

        int ifNum = session->asInterface;
        ioctl(session->fd, USBDEVFS_RELEASEINTERFACE, &ifNum);
        session->interfaceClaimed = false;
    }

    LOGI("Direct USB Audio closed (underruns=%d)", session->underrunCount.load(std::memory_order_relaxed));
    delete session;
}
