package app.tradingdesk;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.GZIPInputStream;

/** Lädt JSON-Dateien und übernimmt sie nur, wenn sie vollständig angekommen sind. */
final class Net {
    private Net() {}

    static void download(String url, File dest, long minBytes) throws IOException {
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
            if (total < minBytes || !looksLikeJson(tmp)) { tmp.delete(); throw new IOException("unvollständig"); }
            if (!tmp.renameTo(dest)) { tmp.delete(); throw new IOException("rename"); }
        } finally {
            c.disconnect();
        }
    }

    static boolean looksLikeJson(File f) throws IOException {
        if (f.length() < 2) return false;
        RandomAccessFile r = new RandomAccessFile(f, "r");
        try {
            int first = r.read();
            long p = f.length() - 1;
            r.seek(p);
            int last = r.read();
            while ((last == '\n' || last == ' ' || last == '\r') && p > 0) { r.seek(--p); last = r.read(); }
            return first == '{' && last == '}';
        } finally {
            r.close();
        }
    }

    static String read(File f) throws IOException {
        java.io.FileInputStream in = new java.io.FileInputStream(f);
        try {
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toString("UTF-8");
        } finally {
            in.close();
        }
    }
}
