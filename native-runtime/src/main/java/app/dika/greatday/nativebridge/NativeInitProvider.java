/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import android.app.Activity;
import android.app.Application;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import org.json.JSONObject;

/** Boots in a fresh app process; does not create a hidden Activity or keep WebView alive. */
public final class NativeInitProvider extends ContentProvider {
    @Override public boolean onCreate() {
        if (getContext().getApplicationContext() instanceof Application) {
            ((Application) getContext().getApplicationContext()).registerActivityLifecycleCallbacks(new BridgeLifecycle());
        }
        return true;
    }
    @Override public Cursor query(Uri uri, String[] p, String s, String[] a, String sort) { return null; }
    @Override public String getType(Uri uri) { return null; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }

    static final class BridgeLifecycle implements Application.ActivityLifecycleCallbacks {
        private final Handler main = new Handler(Looper.getMainLooper());
        private Activity activity;
        private WebView web;
        private WebMessagePort port;
        private long lastSeen;
        private boolean heard;
        private String pageUrl;
        private final Runnable scan = new Runnable() {
            @Override public void run() {
                if (activity == null) return;
                try {
                    WebView candidate = find(activity.getWindow().getDecorView());
                    if (candidate != null && allowed(candidate.getUrl())) {
                        // A port offered before the page listens is lost: offer it again quickly until answered.
                        if (candidate != web || !candidate.getUrl().equals(pageUrl)
                                || System.currentTimeMillis() - lastSeen > (heard ? 6000 : 900)) connect(candidate);
                        if (port != null) port.postMessage(new WebMessage("{\"event\":\"ping\"}"));
                    } else close();
                } catch (Exception ignored) { close(); }
                main.postDelayed(this, heard ? 2000 : 1000);
            }
        };
        static boolean allowed(String url) {
            if (url == null) return false;
            Uri uri = Uri.parse(url);
            // The fingerprinted Capacitor config has no remote server override.
            return ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                    && "localhost".equals(uri.getEncodedAuthority());
        }
        private void connect(WebView candidate) {
            close(); web = candidate; pageUrl = candidate.getUrl(); lastSeen = System.currentTimeMillis(); heard = false;
            WebMessagePort[] pair = candidate.createWebMessageChannel();
            port = pair[0];
            final WebMessagePort channel = port;
            channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                    if (channel != port || activity == null || web == null || !allowed(web.getUrl())
                            || !pageUrl.equals(web.getUrl()) || message.getData() == null || message.getData().length() > 32768) return;
                    long id = 0;
                    try {
                        JSONObject request = new JSONObject(message.getData());
                        lastSeen = System.currentTimeMillis(); heard = true;
                        if ("pong".equals(request.optString("method"))) return;
                        id = request.getLong("id");
                        Store store = new Store(activity);
                        switch (request.getString("method")) {
                            case "sync":
                                // No configuration is sent before the account is known.
                                JSONObject config = request.optJSONObject("config");
                                if (config != null && (store.configure(config) || store.expected("in") == 0)) Device.rearm(activity);
                                break;
                            case "reset": store.reset(request.getString("key")); Device.rearm(activity); break;
                            case "ack": store.acknowledge(request.optJSONArray("ids")); break;
                            case "permissions": Device.request(activity, store.config().optBoolean("record", true)); break;
                            default: throw new IllegalArgumentException("Perintah native tidak dikenal");
                        }
                        JSONObject status = new JSONObject().put("captures", store.captures()).put("missing",
                                new org.json.JSONArray(Device.missing(activity, store.config().optBoolean("record", true))));
                        channel.postMessage(new WebMessage(new JSONObject().put("id", id).put("result", status).toString()));
                    } catch (Exception e) {
                        try { channel.postMessage(new WebMessage(new JSONObject().put("id", id)
                                .put("error", e.getMessage() == null ? "Operasi native gagal" : e.getMessage()).toString())); }
                        catch (Exception ignored) { }
                    }
                }
            }, main);
            Uri uri = Uri.parse(pageUrl);
            candidate.postWebMessage(new WebMessage("dika-native-attendance-v1", new WebMessagePort[]{pair[1]}),
                    Uri.parse(uri.getScheme() + "://localhost"));
        }
        private static WebView find(View view) {
            if (view instanceof WebView) return (WebView) view;
            if (view instanceof ViewGroup) {
                ViewGroup group = (ViewGroup) view;
                for (int i = 0; i < group.getChildCount(); i++) { WebView found = find(group.getChildAt(i)); if (found != null) return found; }
            }
            return null;
        }
        private void close() {
            if (port != null) { try { port.close(); } catch (Exception ignored) { } }
            port = null; web = null; pageUrl = null;
        }
        @Override public void onActivityResumed(Activity a) {
            activity = a;
            try { Device.rearm(a); } catch (Exception ignored) { }
            main.removeCallbacks(scan); main.post(scan);
        }
        @Override public void onActivityPaused(Activity a) {
            if (activity == a) { main.removeCallbacks(scan); activity = null; close(); }
        }
        @Override public void onActivityDestroyed(Activity a) { onActivityPaused(a); }
        @Override public void onActivityCreated(Activity a, Bundle b) { }
        @Override public void onActivityStarted(Activity a) { }
        @Override public void onActivityStopped(Activity a) { }
        @Override public void onActivitySaveInstanceState(Activity a, Bundle b) { }
    }
}
