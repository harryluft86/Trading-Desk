package app.tradingdesk;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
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

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * Trading Desk als Android-App.
 * Die Seite (index.html, engine.js) liegt in der APK. Die Tagesdaten (d.json, h.json, u.json)
 * kommen aus einem öffentlichen GitHub-Repo, werden lokal zwischengespeichert und
 * fallen ohne Netz auf den letzten Stand bzw. den mitgelieferten Stand zurück.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST + "/";
    /** Wird beim Bauen ersetzt. */
    static final String DATA_BASE = "@DATA_BASE@";
    /** So alt darf der Zwischenspeicher sein, bevor neu geladen wird. */
    static final long MAX_AGE_MS = 30L * 60L * 1000L;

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
        else web.loadUrl(ORIGIN + "index.html");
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
                if (name.equals("d.json") || name.equals("h.json") || name.equals("u.json")) return json(name);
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

    /** Frische Daten holen, sonst Zwischenspeicher, sonst mitgelieferter Stand. Läuft im Hintergrund-Thread des WebView. */
    private WebResourceResponse json(String name) throws IOException {
        File cache = new File(getFilesDir(), name);
        boolean fresh = cache.exists() && System.currentTimeMillis() - cache.lastModified() < MAX_AGE_MS;
        if (!fresh && DATA_BASE.startsWith("https://")) {
            try { download(DATA_BASE + name, cache); } catch (IOException e) { /* offline: alter Stand */ }
        }
        InputStream in = cache.exists() && cache.length() > 0 ? new FileInputStream(cache) : getAssets().open("www/" + name);
        return new WebResourceResponse("application/json", "utf-8", 200, "OK", noStore(), in);
    }

    private static void download(String url, File dest) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Accept-Encoding", "gzip");
        c.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            if ("gzip".equalsIgnoreCase(c.getContentEncoding())) in = new GZIPInputStream(in);
            File tmp = new File(dest.getPath() + ".part");
            OutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[65536];
            long total = 0;
            try {
                int n;
                while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; }
            } finally {
                out.close();
                in.close();
            }
            // Nur vollständige JSON-Dateien übernehmen
            if (total < 1000 || !looksLikeJson(tmp)) { tmp.delete(); throw new IOException("unvollständig"); }
            if (!tmp.renameTo(dest)) { tmp.delete(); throw new IOException("rename"); }
        } finally {
            c.disconnect();
        }
    }

    private static boolean looksLikeJson(File f) throws IOException {
        if (f.length() < 2) return false;
        java.io.RandomAccessFile r = new java.io.RandomAccessFile(f, "r");
        try {
            int first = r.read();
            r.seek(f.length() - 1);
            int last = r.read();
            while (last == '\n' || last == ' ' || last == '\r') { r.seek(r.getFilePointer() - 2); last = r.read(); }
            return first == '{' && last == '}';
        } finally {
            r.close();
        }
    }
}
