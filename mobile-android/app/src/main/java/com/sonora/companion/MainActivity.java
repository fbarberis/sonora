package com.sonora.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.hardware.usb.UsbManager;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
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
    private LinearLayout errorOverlay;
    private TextView errorText;
    private String currentUrl;
    private AudioManager audioManager;

    private final AudioDeviceCallback deviceCallback = new AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc != null) svc.notifyDacChanged();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc != null) svc.notifyDacChanged();
        }
    };

    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc != null) svc.notifyDacChanged();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#181818"));
        window.setNavigationBarColor(Color.parseColor("#242424"));

        // Ensure background audio service is started
        Intent svcIntent = new Intent(this, SonoraAudioService.class);
        if (Build.VERSION.SDK_INT >= 26) {
            startService(svcIntent);
        } else {
            startService(svcIntent);
        }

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

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                errorOverlay.setVisibility(View.GONE);
                SonoraAudioService svc = SonoraAudioService.getInstance();
                if (svc != null) svc.notifyDacChanged();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    errorText.setText("No se pudo conectar a:\n" + currentUrl + "\n\nVerificá que Sonora Core esté corriendo en tu PC o cambiá la URL (LAN / Tailscale).");
                    errorOverlay.setVisibility(View.VISIBLE);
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
        retryBtn.setOnClickListener(v -> {
            errorOverlay.setVisibility(View.GONE);
            webView.loadUrl(currentUrl);
        });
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
        webView.loadUrl(currentUrl);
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
                    errorOverlay.setVisibility(View.GONE);
                    webView.loadUrl(currentUrl);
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
                    errorOverlay.setVisibility(View.GONE);
                    webView.loadUrl(currentUrl);
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    @Override
    protected void onDestroy() {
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
