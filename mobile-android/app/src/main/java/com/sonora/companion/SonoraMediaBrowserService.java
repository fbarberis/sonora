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
 * Supports Home, Albums, Playlists, Tracks, and Next/Prev queue navigation.
 */
public class SonoraMediaBrowserService extends MediaBrowserService {
    private static final String ROOT_ID = "root";
    private static final String ALBUMS_ID = "albums";
    private static final String PLAYLISTS_ID = "playlists";
    private static final String TRACKS_ID = "tracks";
    private static final String PREFS_NAME = "sonora_prefs";
    private static final String KEY_SERVER_URL = "server_url";

    private MediaSession mediaSession;
    private final List<String> queueTrackIds = new ArrayList<>();
    private int queueIndex = -1;

    @Override
    public void onCreate() {
        super.onCreate();
        mediaSession = new MediaSession(this, "SonoraAutoSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlayFromMediaId(String mediaId, Bundle extras) {
                if (mediaId == null || !mediaId.startsWith("track:")) return;
                String id = mediaId.substring("track:".length());
                synchronized (queueTrackIds) {
                    int idx = queueTrackIds.indexOf(id);
                    if (idx >= 0) {
                        queueIndex = idx;
                    } else {
                        queueTrackIds.clear();
                        queueTrackIds.add(id);
                        queueIndex = 0;
                    }
                }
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
            public void onSkipToNext() {
                String nextId = null;
                synchronized (queueTrackIds) {
                    if (!queueTrackIds.isEmpty() && queueIndex + 1 < queueTrackIds.size()) {
                        queueIndex++;
                        nextId = queueTrackIds.get(queueIndex);
                    }
                }
                if (nextId != null) playTrackById(nextId);
            }

            @Override
            public void onSkipToPrevious() {
                String prevId = null;
                synchronized (queueTrackIds) {
                    if (!queueTrackIds.isEmpty() && queueIndex > 0) {
                        queueIndex--;
                        prevId = queueTrackIds.get(queueIndex);
                    }
                }
                if (prevId != null) playTrackById(prevId);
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

    private Uri resolveCoverUri(String baseUrl, String cover) {
        if (cover == null || cover.trim().isEmpty()) return null;
        String c = cover.trim();
        if (c.startsWith("http://") || c.startsWith("https://")) return Uri.parse(c);
        return Uri.parse(baseUrl + (c.startsWith("/") ? c : "/" + c));
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        if (ROOT_ID.equals(parentId)) {
            List<MediaBrowser.MediaItem> rootItems = new ArrayList<>();
            rootItems.add(new MediaBrowser.MediaItem(
                    new MediaDescription.Builder()
                            .setMediaId(ALBUMS_ID)
                            .setTitle("Albums")
                            .build(),
                    MediaBrowser.MediaItem.FLAG_BROWSABLE
            ));
            rootItems.add(new MediaBrowser.MediaItem(
                    new MediaDescription.Builder()
                            .setMediaId(PLAYLISTS_ID)
                            .setTitle("Playlists")
                            .build(),
                    MediaBrowser.MediaItem.FLAG_BROWSABLE
            ));
            rootItems.add(new MediaBrowser.MediaItem(
                    new MediaDescription.Builder()
                            .setMediaId(TRACKS_ID)
                            .setTitle("Recent Tracks")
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
            List<String> loadedTrackIds = new ArrayList<>();
            try {
                if (ALBUMS_ID.equals(parentId)) {
                    JSONObject obj = fetchJson(baseUrl + "/api/albums?limit=30&sort=recent");
                    JSONArray arr = obj.optJSONArray("items");
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject a = arr.getJSONObject(i);
                            MediaDescription.Builder db = new MediaDescription.Builder()
                                    .setMediaId("album:" + a.optInt("id"))
                                    .setTitle(a.optString("title", "Album"))
                                    .setSubtitle(a.optString("album_artist", ""));
                            Uri iconUri = resolveCoverUri(baseUrl, a.optString("cover_path", ""));
                            if (iconUri != null) db.setIconUri(iconUri);
                            items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_BROWSABLE));
                        }
                    }
                } else if (PLAYLISTS_ID.equals(parentId)) {
                    JSONObject obj = fetchJson(baseUrl + "/api/playlists");
                    JSONArray arr = obj.optJSONArray("items");
                    if (arr == null) arr = obj.optJSONArray("playlists");
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject p = arr.getJSONObject(i);
                            MediaDescription desc = new MediaDescription.Builder()
                                    .setMediaId("playlist:" + p.optInt("id"))
                                    .setTitle(p.optString("name", "Playlist"))
                                    .setSubtitle(p.optString("description", ""))
                                    .build();
                            items.add(new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_BROWSABLE));
                        }
                    }
                } else if (parentId.startsWith("playlist:")) {
                    String plId = parentId.substring("playlist:".length());
                    JSONObject obj = fetchJson(baseUrl + "/api/playlists/" + plId);
                    JSONArray tracks = obj.optJSONArray("tracks");
                    if (tracks != null) {
                        for (int i = 0; i < tracks.length(); i++) {
                            JSONObject t = tracks.getJSONObject(i);
                            String tid = String.valueOf(t.optInt("id"));
                            loadedTrackIds.add(tid);
                            MediaDescription.Builder db = new MediaDescription.Builder()
                                    .setMediaId("track:" + tid)
                                    .setTitle(t.optString("title", "Track"))
                                    .setSubtitle(t.optString("artist_name", ""));
                            Uri iconUri = resolveCoverUri(baseUrl, t.optString("cover_path", ""));
                            if (iconUri != null) db.setIconUri(iconUri);
                            items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_PLAYABLE));
                        }
                    }
                } else if (parentId.startsWith("album:")) {
                    String albumId = parentId.substring("album:".length());
                    JSONObject obj = fetchJson(baseUrl + "/api/albums/" + albumId);
                    JSONObject album = obj.optJSONObject("album");
                    String albumTitle = album != null ? album.optString("title", "") : "";
                    Uri albumCover = album != null ? resolveCoverUri(baseUrl, album.optString("cover_path", "")) : null;
                    JSONArray tracks = obj.optJSONArray("tracks");
                    if (tracks != null) {
                        for (int i = 0; i < tracks.length(); i++) {
                            JSONObject t = tracks.getJSONObject(i);
                            String tid = String.valueOf(t.optInt("id"));
                            loadedTrackIds.add(tid);
                            MediaDescription.Builder db = new MediaDescription.Builder()
                                    .setMediaId("track:" + tid)
                                    .setTitle(t.optString("title", "Track"))
                                    .setSubtitle(t.optString("artist_name", albumTitle));
                            if (albumCover != null) db.setIconUri(albumCover);
                            items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_PLAYABLE));
                        }
                    }
                } else if (TRACKS_ID.equals(parentId)) {
                    JSONObject obj = fetchJson(baseUrl + "/api/tracks?limit=40");
                    JSONArray arr = obj.optJSONArray("items");
                    if (arr != null) {
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject t = arr.getJSONObject(i);
                            String tid = String.valueOf(t.optInt("id"));
                            loadedTrackIds.add(tid);
                            MediaDescription.Builder db = new MediaDescription.Builder()
                                    .setMediaId("track:" + tid)
                                    .setTitle(t.optString("title", "Track"))
                                    .setSubtitle(t.optString("artist_name", ""));
                            Uri iconUri = resolveCoverUri(baseUrl, t.optString("cover_path", ""));
                            if (iconUri != null) db.setIconUri(iconUri);
                            items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_PLAYABLE));
                        }
                    }
                }
            } catch (Throwable ignored) {
            }
            if (!loadedTrackIds.isEmpty()) {
                synchronized (queueTrackIds) {
                    queueTrackIds.clear();
                    queueTrackIds.addAll(loadedTrackIds);
                    queueIndex = -1;
                }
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
        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_STOP
                | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        PlaybackState ps = new PlaybackState.Builder()
                .setActions(actions)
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
