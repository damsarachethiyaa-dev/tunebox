package com.tunebox.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Keeps songs going with the screen off, with buttons on the lock screen, in the notification and on headphones */
public class PlaybackService extends Service {
    private static final String CHANNEL = "playing";
    private static final int NOTE = 1;
    private static final int COVER = 640;
    /** After a pause this long the phone may put TuneBox to sleep */
    private static final long REST_MS = 10 * 60 * 1000;

    private static PlaybackService running;
    private static String title = "";
    private static String artist = "";
    private static String art = "";
    private static boolean playing;
    private static double at;
    private static double length;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService loader = Executors.newSingleThreadExecutor();
    private final Runnable rest = this::stopSelf;
    private MediaSession session;
    private PowerManager.WakeLock awake;
    private Bitmap cover;
    private String coverOf = "";

    static void show(Context context, String newTitle, String newArtist, String newArt, boolean isPlaying) {
        if (!newTitle.equals(title) || !newArtist.equals(artist)) at = 0;
        title = newTitle;
        artist = newArtist;
        art = newArt;
        playing = isPlaying;
        if (running != null) running.update();
        else if (playing) {
            try {
                context.startForegroundService(new Intent(context, PlaybackService.class));
            } catch (IllegalStateException e) {
                // Started while the app is in the background, which Android doesn't allow; it shows next time
            }
        }
    }

    static void time(double now, double total) {
        at = Double.isNaN(now) ? 0 : now;
        length = Double.isNaN(total) ? 0 : total;
        if (running != null) running.updateSession();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "Now playing", NotificationManager.IMPORTANCE_LOW));
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tunebox:playing");
        awake.setReferenceCounted(false);
        session = new MediaSession(this, "TuneBox");
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                command("play");
            }

            @Override
            public void onPause() {
                command("pause");
            }

            @Override
            public void onSkipToNext() {
                command("next");
            }

            @Override
            public void onSkipToPrevious() {
                command("previous");
            }

            @Override
            public void onSeekTo(long ms) {
                command("seek:" + ms / 1000.0);
            }
        });
        session.setSessionActivity(openApp());
        session.setActive(true);
    }

    private static void command(String what) {
        if (MainActivity.live != null) MainActivity.live.command(what);
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        String action = intent == null ? null : intent.getAction();
        if (action != null) command(action);
        update();
        return START_NOT_STICKY;
    }

    private void update() {
        if (!art.equals(coverOf)) loadCover(art);
        updateSession();
        Notification note = notification();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTE, note);
        } catch (IllegalStateException e) {
            getSystemService(NotificationManager.class).notify(NOTE, note);
        }
        main.removeCallbacks(rest);
        if (playing) awake.acquire(6 * 60 * 60 * 1000L);
        else {
            if (awake.isHeld()) awake.release();
            main.postDelayed(rest, REST_MS);
        }
    }

    private void updateSession() {
        MediaMetadata.Builder song = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (length * 1000));
        if (cover != null) song.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover);
        session.setMetadata(song.build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (at * 1000), playing ? 1 : 0)
            .build());
    }

    private Notification.Action button(int icon, String name, String command) {
        Intent press = new Intent(this, PlaybackService.class).setAction(command);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), name, PendingIntent.getService(this, name.hashCode(), press, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build();
    }

    private Notification notification() {
        return new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.note)
            .setContentTitle(title)
            .setContentText(artist)
            .setLargeIcon(cover)
            .setContentIntent(openApp())
            .setOngoing(playing)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .addAction(button(android.R.drawable.ic_media_previous, "Previous", "previous"))
            .addAction(playing ? button(android.R.drawable.ic_media_pause, "Pause", "pause") : button(android.R.drawable.ic_media_play, "Play", "play"))
            .addAction(button(android.R.drawable.ic_media_next, "Next", "next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
    }

    private void loadCover(String address) {
        coverOf = address;
        cover = null;
        if (!address.startsWith("https://")) return;
        loader.execute(() -> {
            Bitmap found = null;
            try {
                HttpURLConnection web = (HttpURLConnection) new URL(address).openConnection();
                web.setConnectTimeout(8000);
                web.setReadTimeout(8000);
                try (InputStream in = web.getInputStream()) {
                    found = BitmapFactory.decodeStream(in);
                } finally {
                    web.disconnect();
                }
                if (found != null && Math.max(found.getWidth(), found.getHeight()) > COVER) {
                    float scale = (float) COVER / Math.max(found.getWidth(), found.getHeight());
                    found = Bitmap.createScaledBitmap(found, Math.round(found.getWidth() * scale), Math.round(found.getHeight() * scale), true);
                }
            } catch (java.io.IOException e) {
                // The buttons work without a cover too
            }
            Bitmap result = found;
            main.post(() -> {
                if (running != this || !address.equals(coverOf) || result == null) return;
                cover = result;
                update();
            });
        });
    }

    @Override
    public void onTaskRemoved(Intent root) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = null;
        main.removeCallbacksAndMessages(null);
        loader.shutdownNow();
        if (awake.isHeld()) awake.release();
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
