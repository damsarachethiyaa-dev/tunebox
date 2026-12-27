package com.tunebox.player;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * TuneBox as an Android app: the finished website in a window of its own.
 *
 * The pages come from inside the app but keep the address http://localhost:5173. YouTube's player needs a real web
 * address, and the YouTube key only works from this one. Nothing is opened on the network.
 */
public class MainActivity extends Activity {
    private static final String HOME = "http://localhost:5173";
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;
    private static final Map<String, String> TYPES = Map.of(
        "html", "text/html", "js", "text/javascript", "css", "text/css", "svg", "image/svg+xml",
        "png", "image/png", "woff2", "font/woff2", "json", "application/json");
    /** What src/desktop.ts talks to. Only TuneBox's own page gets it, not YouTube's player inside it. */
    private static final String BRIDGE = "(() => {"
        + "if (window !== top || !window.tuneboxHost) return;"
        + "const heard = { command: new Set(), mini: new Set() };"
        + "tuneboxHost.onmessage = (e) => { const { channel, value } = JSON.parse(e.data); heard[channel]?.forEach((run) => run(value)); };"
        + "const send = (channel) => (value) => tuneboxHost.postMessage(JSON.stringify({ channel, value }));"
        + "const listen = (channel) => (run) => { heard[channel].add(run); return () => heard[channel].delete(run); };"
        + "window.tuneboxDesktop = { phone: true, ready: send('ready'), tell: send('status'), time: send('time'), open() {}, leave: send('leave'),"
        + " save: (name, text) => send('save')({ name, text }), onCommand: listen('command'), onMini: listen('mini') };"
        + "})();";

    /** The open window, for the buttons on the lock screen and in the notification */
    static MainActivity live;

    private WebView web;
    private JavaScriptReplyProxy page;
    private ValueCallback<Uri[]> chosen;
    private String toSave;
    /** Shared from another app while the page was still loading */
    private String shared;
    private boolean onScreen;
    private boolean playing;
    private boolean video;
    private boolean background = true;

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            // Headphones came out: don't go on through the speaker
            command("pause");
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        live = this;
        // The volume buttons change the music, also before it starts
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // The layout has its own sizes; very large system text would break it
        settings.setTextZoom(100);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files());
        Set<String> ours = Collections.singleton(HOME);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addWebMessageListener(web, "tuneboxHost", ours, (view, message, origin, isMainFrame, reply) -> {
                if (isMainFrame) hear(message.getData(), reply);
            });
            WebViewCompat.addDocumentStartJavaScript(web, BRIDGE, ours);
        }
        setContentView(web);
        IntentFilter noisy = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplugged, noisy, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(unplugged, noisy);
        web.loadUrl(HOME + "/");
        if (saved == null) takeShared(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        takeShared(intent);
    }

    private void takeShared(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return;
        shared = text.trim();
        if (page != null) sendShared();
    }

    private void sendShared() {
        if (shared != null) command("shared:" + shared.substring(0, Math.min(500, shared.length())));
        shared = null;
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(unplugged);
        if (live == this) live = null;
        stopService(new Intent(this, PlaybackService.class));
        web.destroy();
        super.onDestroy();
    }

    /* ---------- Talking with the page ---------- */

    private void say(String channel, Object value) {
        if (page == null) return;
        try {
            page.postMessage(new JSONObject().put("channel", channel).put("value", value).toString());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    void command(String what) {
        say("command", what);
    }

    private void hear(String data, JavaScriptReplyProxy reply) {
        if (isFinishing() || isDestroyed()) return;
        try {
            JSONObject message = new JSONObject(data);
            JSONObject value = message.optJSONObject("value");
            switch (message.getString("channel")) {
                case "ready":
                    page = reply;
                    if (isInPictureInPictureMode()) say("mini", true);
                    sendShared();
                    break;
                case "status":
                    if (value != null) onStatus(value);
                    break;
                case "time":
                    if (value != null) PlaybackService.time(value.optDouble("at"), value.optDouble("length"));
                    break;
                case "leave":
                    moveTaskToBack(true);
                    break;
                case "save":
                    if (value != null) save(value.getString("name"), value.getString("text"));
                    break;
                default:
            }
        } catch (JSONException e) {
            // Not one of TuneBox's messages
        }
    }

    private void onStatus(JSONObject now) {
        playing = now.optBoolean("playing");
        video = now.optBoolean("video");
        background = now.optBoolean("background", true);
        // YouTube's rules: its video plays only while it can be seen. Songs may go on.
        if (playing && !onScreen && (video || !background)) {
            command("pause");
            return;
        }
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                setPictureInPictureParams(floating().setAutoEnterEnabled(floats()).build());
            } catch (IllegalStateException e) {
                // Swiped away a moment ago: Android has let go of the window before telling the app
                return;
            }
        }
        PlaybackService.show(this, now.optString("title"), now.optString("artist"), now.optString("art"), playing);
    }

    /* ---------- Leaving the app while something plays ---------- */

    private boolean floats() {
        return playing && video && background;
    }

    private PictureInPictureParams.Builder floating() {
        return new PictureInPictureParams.Builder().setAspectRatio(new Rational(16, 9));
    }

    @Override
    protected void onUserLeaveHint() {
        if (Build.VERSION.SDK_INT < 31 && floats()) enterPictureInPictureMode(floating().build());
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isFloating, Configuration config) {
        super.onPictureInPictureModeChanged(isFloating, config);
        say("mini", isFloating);
    }

    @Override
    protected void onStart() {
        super.onStart();
        onScreen = true;
    }

    @Override
    protected void onStop() {
        super.onStop();
        onScreen = false;
        if (playing && (video || !background)) command("pause");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // The page closes what is open, goes back, or asks to leave
        if (page != null) command("back");
        else super.onBackPressed();
    }

    /* ---------- Files ---------- */

    private void save(String name, String text) {
        toSave = text;
        Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(ask, SAVE_FILE);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILE && chosen != null) {
            chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            chosen = null;
        } else if (request == SAVE_FILE) {
            boolean done = false;
            if (result == RESULT_OK && data != null && data.getData() != null && toSave != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    out.write(toSave.getBytes(StandardCharsets.UTF_8));
                    done = true;
                } catch (IOException | NullPointerException e) {
                    // Told below
                }
                command(done ? "saved" : "not-saved");
            }
            toSave = null;
        }
    }

    private class Files extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
            if (chosen != null) chosen.onReceiveValue(null);
            chosen = answer;
            // Any type for backups: phones often don't know .json
            Intent ask = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
            String[] types = params.getAcceptTypes();
            ask.setType(types.length > 0 && types[0].startsWith("image/") ? "image/*" : "*/*");
            startActivityForResult(ask, PICK_FILE);
            return true;
        }
    }

    /* ---------- Pages ---------- */

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOME.equals(url.getScheme() + "://" + url.getAuthority())) return null;
            String path = url.getPath() == null ? "/" : url.getPath();
            try {
                return file(path.equals("/") ? "/index.html" : path);
            } catch (IOException missing) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
            }
        }

        private WebResourceResponse file(String path) throws IOException {
            InputStream in = getAssets().open("web" + path);
            String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
            return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), in);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame() || HOME.equals(url.getScheme() + "://" + url.getAuthority())) return false;
            // Links to Audius, YouTube and the rest open in their own app or the browser
            if ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (android.content.ActivityNotFoundException e) {
                    // No browser on this phone
                }
            }
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The page crashed or Android needed its memory: start it again, the rest of the app stays
            page = null;
            playing = false;
            recreate();
            return true;
        }
    }
}
