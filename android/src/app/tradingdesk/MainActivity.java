package app.tradingdesk;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Trading Desk als Android-App.
 * Die Seite (index.html, engine.js) liegt in der APK. Die Tagesdaten (d.json, h.json, u.json)
 * kommen aus einem öffentlichen GitHub-Repo, werden lokal zwischengespeichert und
 * fallen ohne Netz auf den letzten Stand bzw. den mitgelieferten Stand zurück.
 * Live-Signale (alerts.json) kommen aus dem Branch „live“; AlertJob prüft sie im Hintergrund
 * und schickt Benachrichtigungen.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST + "/";
    /** Wird beim Bauen ersetzt. */
    static final String DATA_BASE = "@DATA_BASE@";
    /** So alt darf der Zwischenspeicher sein, bevor neu geladen wird. */
    static final long MAX_AGE_MS = 30L * 60L * 1000L;
    /** Live-Signale dürfen nur kurz zwischengespeichert sein. */
    static final long LIVE_AGE_MS = 3L * 60L * 1000L;

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        // Das Seitendesign folgt dem hellen oder dunklen Systemmodus (prefers-color-scheme richtet sich nach dem App-Theme)
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        setTheme(night ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
        super.onCreate(state);
        int bg = Color.parseColor(night ? "#0f1012" : "#ffffff");
        Window w = getWindow();
        w.setStatusBarColor(bg);
        w.setNavigationBarColor(bg);
        if (!night) {
            int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            w.getDecorView().setSystemUiVisibility(f);
        }

        web = new WebView(this);
        web.setBackgroundColor(bg);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new Client());
        setContentView(web);

        if (state != null) web.restoreState(state);
        else web.loadUrl(ORIGIN + "index.html" + (fromAlert(getIntent()) ? "#heute" : ""));

        // Die Hintergrundprüfung darf den Start der App nie verhindern
        try { AlertJob.schedule(this); } catch (Throwable t) { /* ohne Benachrichtigungen weiter */ }
        try { askNotify(); } catch (Throwable t) { /* ohne Nachfrage weiter */ }
    }

    private static boolean fromAlert(Intent i) {
        return i != null && "heute".equals(i.getStringExtra("route"));
    }

    /** Tipp auf eine Benachrichtigung, während die App schon offen ist: zur Übersicht mit den Live-Signalen. */
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (fromAlert(i) && web != null) web.evaluateJavascript("location.hash='heute';window.dispatchEvent(new Event('liverefresh'));scrollTo(0,0)", null);
    }

    /** Ab Android 13 braucht die App die Erlaubnis für Benachrichtigungen. Einmal fragen, danach entscheidet der Nutzer in den Einstellungen. */
    private void askNotify() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (p.getBoolean("askedNotify", false)) return;
        p.edit().putBoolean("askedNotify", true).apply();
        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (HOST.equals(u.getHost())) return false;
            // Links zu Quellen (Nachrichten, Reddit, Analysten) im Browser öffnen
            if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* kein Browser */ }
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null ? "/" : u.getPath();
            if (path.equals("/")) path = "/index.html";
            String name = path.substring(1);
            try {
                if (name.equals("d.json") || name.equals("h.json") || name.equals("u.json")) return json(name, u.getQueryParameter("neu") != null);
                if (name.equals(AlertJob.FILE)) return live();
                if (name.equals("index.html")) return asset(name, "text/html");
                if (name.equals("engine.js")) return asset(name, "text/javascript");
            } catch (IOException e) { /* fällt unten durch */ }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", noStore(), null);
        }
    }

    private static Map<String, String> noStore() {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", "no-store");
        return h;
    }

    private WebResourceResponse asset(String name, String type) throws IOException {
        return new WebResourceResponse(type, "utf-8", 200, "OK", noStore(), getAssets().open("www/" + name));
    }

    /**
     * Frische Daten holen, sonst Zwischenspeicher, sonst mitgelieferter Stand. Läuft im Hintergrund-Thread des WebView.
     * force (Knopf „Aktualisieren“, Adresse mit ?neu=…): immer neu laden, auch wenn der Zwischenspeicher jünger als 30 Minuten ist.
     */
    private WebResourceResponse json(String name, boolean force) throws IOException {
        File cache = new File(getFilesDir(), name);
        boolean fresh = !force && cache.exists() && System.currentTimeMillis() - cache.lastModified() < MAX_AGE_MS;
        if (!fresh && DATA_BASE.startsWith("https://")) {
            try { Net.download(DATA_BASE + name, cache, 1000); } catch (IOException e) { /* offline: alter Stand */ }
        }
        InputStream in = cache.exists() && cache.length() > 0 ? new FileInputStream(cache) : getAssets().open("www/" + name);
        return new WebResourceResponse("application/json", "utf-8", 200, "OK", noStore(), in);
    }

    /** Live-Signale: frisch holen (kurzer Zwischenspeicher), anzeigen und als gesehen markieren, damit keine doppelte Benachrichtigung kommt. */
    private WebResourceResponse live() throws IOException {
        File cache = new File(getFilesDir(), AlertJob.FILE);
        boolean fresh = cache.exists() && System.currentTimeMillis() - cache.lastModified() < LIVE_AGE_MS;
        if (!fresh && AlertJob.LIVE_BASE.startsWith("https://")) {
            try { Net.download(AlertJob.LIVE_BASE + AlertJob.FILE, cache, 10); } catch (IOException e) { /* offline: alter Stand */ }
        }
        if (!cache.exists() || cache.length() == 0) return asset(AlertJob.FILE, "application/json");
        String txt = Net.read(cache);
        try { AlertJob.process(this, new JSONObject(txt), false); } catch (Exception e) { /* kaputte Datei: nur anzeigen */ }
        return new WebResourceResponse("application/json", "utf-8", 200, "OK", noStore(), new ByteArrayInputStream(txt.getBytes("UTF-8")));
    }
}
