package com.sonora.companion;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Bundle;
import android.service.media.MediaBrowserService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Native Android Auto media browser service for Sonora Companion.
 * Uses Android framework MediaBrowserService (zero extra Gradle dependencies).
 */
public class SonoraMediaBrowserService extends MediaBrowserService {
    private static final String ROOT_ID = "root";
    private static final String ALBUMS_ID = "albums";
    private static final String TRACKS_ID = "tracks";
    private static final String PREFS_NAME = "sonora_prefs";
    private static final String KEY_SERVER_URL = "server_url";

    private MediaSession mediaSession;

    @Override
    public void onCreate() {
        super.onCreate();
        mediaSession = new MediaSession(this, "SonoraAutoSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlayFromMediaId(String mediaId, Bundle extras) {
                if (mediaId == null || !mediaId.startsWith("track:")) return;
                String id = mediaId.substring("track:".length());
                playTrackById(id);
            }

            @Override
            public void onPlay() {
                SonoraAudioService svc = SonoraAudioService.getInstance();
                if (svc != null && svc.getEngine() != null) {
                    svc.getEngine().resume();
                    setState(PlaybackState.STATE_PLAYING);
                }
            }

            @Override
            public void onPause() {
                SonoraAudioService svc = SonoraAudioService.getInstance();
                if (svc != null && svc.getEngine() != null) {
                    svc.getEngine().pause();
                    setState(PlaybackState.STATE_PAUSED);
                }
            }

            @Override
            public void onStop() {
                SonoraAudioService svc = SonoraAudioService.getInstance();
                if (svc != null && svc.getEngine() != null) {
                    svc.getEngine().stop();
                    setState(PlaybackState.STATE_STOPPED);
                }
            }
        });
        mediaSession.setActive(true);
        setSessionToken(mediaSession.getSessionToken());
        setState(PlaybackState.STATE_NONE);
    }

    @Override
    public void onDestroy() {
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        return new BrowserRoot(ROOT_ID, null);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        if (ROOT_ID.equals(parentId)) {
            List<MediaBrowser.MediaItem> rootItems = new ArrayList<>();
            rootItems.add(new MediaBrowser.MediaItem(
                    new MediaDescription.Builder()
                            .setMediaId(ALBUMS_ID)
                            .setTitle("Álbumes recientes")
                            .build(),
                    MediaBrowser.MediaItem.FLAG_BROWSABLE
            ));
            rootItems.add(new MediaBrowser.MediaItem(
                    new MediaDescription.Builder()
                            .setMediaId(TRACKS_ID)
                            .setTitle("Tracks recientes")
                            .build(),
                    MediaBrowser.MediaItem.FLAG_BROWSABLE
            ));
            result.sendResult(rootItems);
            return;
        }

        result.detach();
        final String baseUrl = getServerUrl();
        new Thread(() -> {
            List<MediaBrowser.MediaItem> items = new ArrayList<>();
            try {
                if (ALBUMS_ID.equals(parentId)) {
                    JSONObject obj = fetchJson(baseUrl + "/api/albums?limit=30&sort=recent");
                    JSONArray arr = obj.optJSONArray("items");
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject a = arr.getJSONObject(i);
                            MediaDescription.Builder db = new MediaDescription.Builder()
                                    .setMediaId("album:" + a.optInt("id"))
                                    .setTitle(a.optString("title", "Álbum"))
                                    .setSubtitle(a.optString("album_artist", ""));
                            String cover = a.optString("cover_path", "");
                            if (!cover.isEmpty()) db.setIconUri(Uri.parse(baseUrl + cover));
                            items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_BROWSABLE));
                        }
                    }
                } else if (parentId.startsWith("album:")) {
                    String albumId = parentId.substring("album:".length());
                    JSONObject obj = fetchJson(baseUrl + "/api/albums/" + albumId);
                    JSONObject album = obj.optJSONObject("album");
                    String albumTitle = album != null ? album.optString("title", "") : "";
                    JSONArray tracks = obj.optJSONArray("tracks");
                    if (tracks != null) {
                        for (int i = 0; i < tracks.length(); i++) {
                            JSONObject t = tracks.getJSONObject(i);
                            MediaDescription desc = new MediaDescription.Builder()
                                    .setMediaId("track:" + t.optInt("id"))
                                    .setTitle(t.optString("title", "Track"))
                                    .setSubtitle(t.optString("artist_name", albumTitle))
                                    .build();
                            items.add(new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_PLAYABLE));
                        }
                    }
                } else if (TRACKS_ID.equals(parentId)) {
                    JSONObject obj = fetchJson(baseUrl + "/api/tracks?limit=40");
                    JSONArray arr = obj.optJSONArray("items");
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject t = arr.getJSONObject(i);
                            MediaDescription desc = new MediaDescription.Builder()
                                    .setMediaId("track:" + t.optInt("id"))
                                    .setTitle(t.optString("title", "Track"))
                                    .setSubtitle(t.optString("artist_name", ""))
                                    .build();
                            items.add(new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_PLAYABLE));
                        }
                    }
                }
            } catch (Throwable ignored) {
            }
            result.sendResult(items);
        }).start();
    }

    private void playTrackById(String trackId) {
        final String baseUrl = getServerUrl();
        new Thread(() -> {
            String title = "Sonora";
            String artist = "";
            String album = "";
            try {
                JSONObject meta = fetchJson(baseUrl + "/api/tracks/" + trackId);
                JSONObject t = meta.optJSONObject("track");
                if (t == null) t = meta;
                title = t.optString("title", title);
                artist = t.optString("artist_name", "");
                album = t.optString("album_title", "");
            } catch (Throwable ignored) {
            }

            final String fTitle = title;
            final String fArtist = artist;
            final String fAlbum = album;
            final String streamUrl = baseUrl + "/api/stream/" + trackId;

            if (mediaSession != null) {
                mediaSession.setMetadata(new MediaMetadata.Builder()
                        .putString(MediaMetadata.METADATA_KEY_TITLE, fTitle)
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, fArtist)
                        .putString(MediaMetadata.METADATA_KEY_ALBUM, fAlbum)
                        .build());
            }

            SonoraAudioService svc = SonoraAudioService.getInstance();
            if (svc != null) {
                svc.playStream(streamUrl, fTitle, fArtist, fAlbum, 0.0);
                setState(PlaybackState.STATE_PLAYING);
            }
        }).start();
    }

    private void setState(int state) {
        if (mediaSession == null) return;
        PlaybackState ps = new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_STOP | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID)
                .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, state == PlaybackState.STATE_PLAYING ? 1f : 0f)
                .build();
        mediaSession.setPlaybackState(ps);
    }

    private String getServerUrl() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String url = prefs.getString(KEY_SERVER_URL, "http://127.0.0.1:4747");
        if (url == null || url.trim().isEmpty()) return "http://127.0.0.1:4747";
        return url.replaceAll("/+$", "");
    }

    private JSONObject fetchJson(String rawUrl) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(rawUrl).openConnection();
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return new JSONObject(sb.toString());
        } finally {
            conn.disconnect();
        }
    }
}
