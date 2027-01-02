package com.sonora.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.hardware.usb.UsbManager;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "sonora_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_SERVER_URL = "http://192.168.68.120:4747";

    private WebView webView;
    private LinearLayout loadingOverlay;
    private TextView loadingUrlText;
    private LinearLayout errorOverlay;
    private TextView errorText;
    private String currentUrl;
    private AudioManager audioManager;
    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private boolean pageLoadedSuccessfully = false;
    private boolean hadLoadError = false;
    private final Runnable loadTimeoutRunnable = () -> {
        if (!pageLoadedSuccessfully) {
            try {
                if (webView != null) webView.stopLoading();
            } catch (Throwable ignored) {
            }
            showConnectionError("Tiempo de espera agotado conectando a:\n" + currentUrl
                    + "\n\nVerificá que Sonora Core esté corriendo en tu PC o buscá en tu Wi-Fi.");
        }
    };

    private void startLoadingUrl(String url) {
        currentUrl = url;
        pageLoadedSuccessfully = false;
        hadLoadError = false;
        if (errorOverlay != null) errorOverlay.setVisibility(View.GONE);
        if (loadingUrlText != null) loadingUrlText.setText("Conectando a " + currentUrl + "...");
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.VISIBLE);
        uiHandler.removeCallbacks(loadTimeoutRunnable);
        uiHandler.postDelayed(loadTimeoutRunnable, 6000);
        if (webView != null) webView.loadUrl(currentUrl);
    }

    private void showConnectionError(String msg) {
        hadLoadError = true;
        uiHandler.removeCallbacks(loadTimeoutRunnable);
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.GONE);
        if (errorText != null) errorText.setText(msg);
        if (errorOverlay != null) errorOverlay.setVisibility(View.VISIBLE);
    }

    private boolean hasUsbAudioDevice(AudioDeviceInfo[] devices) {
        if (devices == null) return false;
        for (AudioDeviceInfo d : devices) {
            int type = d.getType();
            if (type == AudioDeviceInfo.TYPE_USB_DEVICE || type == AudioDeviceInfo.TYPE_USB_HEADSET) {
                return true;
            }
        }
        return false;
    }

    private final AudioDeviceCallback deviceCallback = new AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc == null) return;
            if (hasUsbAudioDevice(addedDevices)) svc.onUsbDeviceChanged(true);
            else svc.notifyDacChanged();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc == null) return;
            if (hasUsbAudioDevice(removedDevices)) svc.onUsbDeviceChanged(false);
            else svc.notifyDacChanged();
        }
    };

    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc == null || intent == null) return;
            String action = intent.getAction();
            if (UsbDacManager.ACTION_USB_PERMISSION.equals(action)) {
                boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                if (granted) {
                    svc.onUsbDeviceChanged(true);
                } else {
                    svc.notifyDacChanged();
                }
            } else if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(action)) {
                svc.onUsbDeviceChanged(false);
            } else if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(action)) {
                svc.onUsbDeviceChanged(true);
            } else {
                svc.notifyDacChanged();
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#181818"));
        window.setNavigationBarColor(Color.parseColor("#242424"));

        // Ensure background audio service is started safely (Android 12+ may restrict startService in onCreate when screen is off)
        tryStartAudioService();

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audioManager != null) {
            audioManager.registerAudioDeviceCallback(deviceCallback, null);
        }

        IntentFilter filter = new IntentFilter();
        filter.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        filter.addAction(UsbDacManager.ACTION_USB_PERMISSION);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(usbReceiver, filter);
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        currentUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#181818"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#181818"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        SonoraJsBridge jsBridge = new SonoraJsBridge(
                this,
                () -> runOnUiThread(this::showServerUrlDialog),
                hex -> runOnUiThread(() -> {
                    try {
                        int c = Color.parseColor(hex);
                        getWindow().setStatusBarColor(c);
                        getWindow().setNavigationBarColor(c);
                    } catch (Throwable ignored) {
                    }
                })
        );
        webView.addJavascriptInterface(jsBridge, "SonoraNative");

        SonoraAudioService.setEventSink(json -> runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript("window.__sonoraNativeEvent && window.__sonoraNativeEvent(" + json + ");", null);
            }
        }));

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (cm != null && cm.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    Log.w("SonoraWebView", cm.message() + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                }
                return super.onConsoleMessage(cm);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                hadLoadError = false;
                if (loadingUrlText != null) loadingUrlText.setText("Conectando a " + currentUrl + "...");
                if (loadingOverlay != null && !pageLoadedSuccessfully) {
                    loadingOverlay.setVisibility(View.VISIBLE);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                uiHandler.removeCallbacks(loadTimeoutRunnable);
                if (loadingOverlay != null) loadingOverlay.setVisibility(View.GONE);
                if (!hadLoadError) {
                    pageLoadedSuccessfully = true;
                    errorOverlay.setVisibility(View.GONE);
                }
                SonoraAudioService svc = SonoraAudioService.getInstance();
                if (svc != null) svc.notifyDacChanged();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showConnectionError("No se pudo conectar a:\n" + currentUrl
                            + "\n\nVerificá que Sonora Core esté corriendo en tu PC o cambiá la URL (LAN / Tailscale).");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 500) {
                    showConnectionError("Error HTTP " + errorResponse.getStatusCode() + " en:\n" + currentUrl);
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "Sonora/" + filename);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "Descargando: " + filename, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Error al descargar", Toast.LENGTH_SHORT).show();
                }
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Native Loading Overlay (prevents black screen while connecting)
        loadingOverlay = new LinearLayout(this);
        loadingOverlay.setOrientation(LinearLayout.VERTICAL);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.parseColor("#181818"));
        loadingOverlay.setPadding(64, 64, 64, 64);

        TextView loadingTitle = new TextView(this);
        loadingTitle.setText("Sonora");
        loadingTitle.setTextColor(Color.WHITE);
        loadingTitle.setTextSize(28);
        loadingTitle.setGravity(Gravity.CENTER);
        loadingOverlay.addView(loadingTitle);

        ProgressBar spinner = new ProgressBar(this);
        LinearLayout.LayoutParams spLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        spLp.topMargin = 32;
        spinner.setLayoutParams(spLp);
        loadingOverlay.addView(spinner);

        loadingUrlText = new TextView(this);
        loadingUrlText.setText("Conectando a " + currentUrl + "...");
        loadingUrlText.setTextColor(Color.parseColor("#A8A8A8"));
        loadingUrlText.setTextSize(13);
        loadingUrlText.setGravity(Gravity.CENTER);
        loadingUrlText.setPadding(0, 28, 0, 36);
        loadingOverlay.addView(loadingUrlText);

        Button loadingUrlBtn = new Button(this);
        loadingUrlBtn.setText("Cambiar URL / Buscar en Wi-Fi");
        loadingUrlBtn.setBackgroundColor(Color.parseColor("#313131"));
        loadingUrlBtn.setTextColor(Color.WHITE);
        loadingUrlBtn.setOnClickListener(v -> showServerUrlDialog());
        loadingOverlay.addView(loadingUrlBtn);

        root.addView(loadingOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Native Error / Server URL Overlay
        errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setBackgroundColor(Color.parseColor("#181818"));
        errorOverlay.setPadding(64, 64, 64, 64);
        errorOverlay.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("Sonora Companion");
        title.setTextColor(Color.WHITE);
        title.setTextSize(26);
        title.setGravity(Gravity.CENTER);
        errorOverlay.addView(title);

        errorText = new TextView(this);
        errorText.setTextColor(Color.parseColor("#A8A8A8"));
        errorText.setTextSize(14);
        errorText.setGravity(Gravity.CENTER);
        errorText.setPadding(0, 24, 0, 40);
        errorOverlay.addView(errorText);

        Button discoverBtn = new Button(this);
        discoverBtn.setText("Buscar Sonora en mi Wi-Fi");
        discoverBtn.setBackgroundColor(Color.parseColor("#6B6ED9"));
        discoverBtn.setTextColor(Color.WHITE);
        discoverBtn.setOnClickListener(v -> discoverCoreOnLan(discoverBtn));
        errorOverlay.addView(discoverBtn);

        Button retryBtn = new Button(this);
        retryBtn.setText("Reintentar");
        retryBtn.setBackgroundColor(Color.parseColor("#313131"));
        retryBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams retryLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        retryLp.topMargin = 20;
        retryBtn.setLayoutParams(retryLp);
        retryBtn.setOnClickListener(v -> startLoadingUrl(currentUrl));
        errorOverlay.addView(retryBtn);

        Button urlBtn = new Button(this);
        urlBtn.setText("Cambiar URL del servidor");
        urlBtn.setBackgroundColor(Color.parseColor("#313131"));
        urlBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = 20;
        urlBtn.setLayoutParams(lp);
        urlBtn.setOnClickListener(v -> showServerUrlDialog());
        errorOverlay.addView(urlBtn);

        root.addView(errorOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
        startLoadingUrl(currentUrl);
    }

    private void discoverCoreOnLan(Button btn) {
        if (btn != null) {
            btn.setEnabled(false);
            btn.setText("Buscando en Wi-Fi...");
        }
        new Thread(() -> {
            String foundUrl = null;
            String foundName = null;
            DatagramSocket sock = null;
            try {
                sock = new DatagramSocket();
                sock.setBroadcast(true);
                sock.setSoTimeout(3000);
                byte[] probe = "{\"type\":\"sonora-discover\"}".getBytes(StandardCharsets.UTF_8);
                DatagramPacket pkt = new DatagramPacket(
                        probe, probe.length, InetAddress.getByName("255.255.255.255"), 4748);
                sock.send(pkt);

                byte[] buf = new byte[1024];
                DatagramPacket resp = new DatagramPacket(buf, buf.length);
                sock.receive(resp);
                String text = new String(resp.getData(), 0, resp.getLength(), StandardCharsets.UTF_8);
                JSONObject json = new JSONObject(text);
                if ("sonora-core".equals(json.optString("type"))) {
                    String host = json.optString("host", resp.getAddress().getHostAddress());
                    int port = json.optInt("port", 4747);
                    foundName = json.optString("name", "Sonora Core");
                    foundUrl = "http://" + host + ":" + port;
                }
            } catch (Throwable ignored) {
            } finally {
                if (sock != null) sock.close();
            }

            final String finalUrl = foundUrl;
            final String finalName = foundName;
            runOnUiThread(() -> {
                if (btn != null) {
                    btn.setEnabled(true);
                    btn.setText("Buscar Sonora en mi Wi-Fi");
                }
                if (finalUrl != null) {
                    currentUrl = finalUrl;
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                            .edit().putString(KEY_SERVER_URL, currentUrl).apply();
                    Toast.makeText(this, "Conectando a " + finalName, Toast.LENGTH_SHORT).show();
                    startLoadingUrl(currentUrl);
                } else {
                    Toast.makeText(this, "No se encontró Sonora en esta red Wi-Fi", Toast.LENGTH_LONG).show();
                }
            });
        }).start();
    }

    private void showServerUrlDialog() {
        EditText input = new EditText(this);
        input.setText(currentUrl);
        input.setSingleLine(true);

        new AlertDialog.Builder(this)
                .setTitle("Servidor Sonora Core")
                .setMessage("Ingresá la URL LAN o Tailscale:")
                .setView(input)
                .setPositiveButton("Conectar", (d, w) -> {
                    String next = input.getText().toString().trim();
                    if (!next.startsWith("http")) next = "http://" + next;
                    currentUrl = next;
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                            .edit().putString(KEY_SERVER_URL, currentUrl).apply();
                    startLoadingUrl(currentUrl);
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void tryStartAudioService() {
        if (SonoraAudioService.getInstance() != null) return;
        try {
            startService(new Intent(this, SonoraAudioService.class));
        } catch (Throwable ignored) {
            // Will retry safely onResume or on play()
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        tryStartAudioService();
    }

    @Override
    protected void onDestroy() {
        uiHandler.removeCallbacks(loadTimeoutRunnable);
        SonoraAudioService.setEventSink(null);
        if (audioManager != null) {
            audioManager.unregisterAudioDeviceCallback(deviceCallback);
        }
        try {
            unregisterReceiver(usbReceiver);
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
