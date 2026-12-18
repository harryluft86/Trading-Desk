package app.tradingdesk;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.drawable.Icon;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

/**
 * Hintergrundprüfung: holt alle 30 Minuten alerts.json (geschrieben von der GitHub Action „Live-Signale“)
 * und meldet neue Momentum-Signale und Branchen-Rallys als Benachrichtigung.
 */
public class AlertJob extends JobService {
    /** Wird beim Bauen ersetzt. */
    static final String LIVE_BASE = "@LIVE_BASE@";
    static final String FILE = "alerts.json";
    static final String CHANNEL = "signale";
    static final int JOB_ID = 3001;
    static final long INTERVAL_MS = 30L * 60L * 1000L;
    /** Ältere Meldungen werden nicht mehr als Benachrichtigung gezeigt (in der App stehen sie trotzdem). */
    static final long MAX_AGE_S = 4L * 3600L;
    /** Beim allerersten Lauf nur ganz frische Meldungen. */
    static final long FIRST_AGE_S = 90L * 60L;

    static void schedule(Context ctx) {
        if (!LIVE_BASE.startsWith("https://")) return;
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        JobInfo had = js.getPendingJob(JOB_ID);
        if (had != null && had.getIntervalMillis() == INTERVAL_MS) return;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, AlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .setPeriodic(INTERVAL_MS, 10L * 60L * 1000L)
                .build();
        js.schedule(job);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (marketWindow()) check(AlertJob.this);
                } catch (Throwable t) {
                    /* nächster Lauf versucht es wieder */
                }
                try { jobFinished(params, false); } catch (Throwable t) { /* Job schon beendet */ }
            }
        }, "signale").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    /** Die Action läuft montags bis freitags von 8 bis 22:30 Uhr (Sommerzeit bis 23:30). Sonst gibt es nichts Neues. */
    static boolean marketWindow() {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("Europe/Berlin"));
        int dow = c.get(Calendar.DAY_OF_WEEK), h = c.get(Calendar.HOUR_OF_DAY);
        if (dow == Calendar.SUNDAY) return false;
        if (dow == Calendar.SATURDAY) return h < 1;
        return h >= 7;
    }

    static void check(Context ctx) throws Exception {
        File f = new File(ctx.getFilesDir(), FILE);
        Net.download(LIVE_BASE + FILE, f, 10);
        process(ctx, new JSONObject(Net.read(f)), true);
    }

    /**
     * Merkt sich, welche Meldungen schon bekannt sind, und meldet die neuen.
     * notify = false: nur als gesehen markieren (die App ist offen und zeigt sie an).
     */
    static synchronized void process(Context ctx, JSONObject o, boolean notify) {
        if (o.isNull("day")) return;
        String day = o.optString("day", "");
        JSONArray al = o.optJSONArray("alerts");
        if (day.isEmpty() || al == null) return;
        SharedPreferences p = ctx.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
        Set<String> seen = new HashSet<String>();
        if (day.equals(p.getString("day", ""))) seen.addAll(p.getStringSet("seen", new HashSet<String>()));
        boolean first = !p.getBoolean("init", false);
        long now = System.currentTimeMillis() / 1000L;
        List<JSONObject> neu = new ArrayList<JSONObject>();
        for (int i = 0; i < al.length(); i++) {
            JSONObject a = al.optJSONObject(i);
            if (a == null) continue;
            String id = a.optString("id", "");
            if (id.isEmpty() || !seen.add(id)) continue;
            if (!a.optBoolean("active", true)) continue;
            long age = now - a.optLong("t0", now);
            if (age > (first ? FIRST_AGE_S : MAX_AGE_S)) continue;
            neu.add(a);
        }
        p.edit().putString("day", day).putStringSet("seen", seen).putBoolean("init", true).apply();
        if (notify && !neu.isEmpty()) show(ctx, neu);
    }

    static void show(Context ctx, List<JSONObject> neu) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Kurs-Signale", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Momentum-Signale und Branchen-Rallys während der Handelszeit");
            nm.createNotificationChannel(ch);
            b = new Notification.Builder(ctx, CHANNEL);
        } else {
            b = new Notification.Builder(ctx);
        }
        Intent open = new Intent(ctx, MainActivity.class).putExtra("route", "heute").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        JSONObject a = neu.get(0);
        String title, text;
        if (neu.size() == 1) {
            title = a.optString("title", "Neues Signal");
            text = a.optString("text", "");
            b.setStyle(new Notification.BigTextStyle().bigText(text));
        } else {
            title = neu.size() + " neue Signale";
            Notification.InboxStyle st = new Notification.InboxStyle();
            StringBuilder sb = new StringBuilder();
            for (JSONObject x : neu) {
                String t = x.optString("title", "");
                st.addLine(t);
                if (sb.length() > 0) sb.append(" · ");
                sb.append(t);
            }
            text = sb.toString();
            b.setStyle(st.setSummaryText("Signale, keine Prognose"));
        }
        b.setSmallIcon(icon())
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setColor(0xFF7C5CFF)
                .setShowWhen(true)
                .setWhen(a.optLong("t0", System.currentTimeMillis() / 1000L) * 1000L)
                .setCategory(Notification.CATEGORY_RECOMMENDATION);
        nm.notify(("signal:" + a.optString("id", "")).hashCode(), b.build());
    }

    /** Kleines Statusleisten-Symbol: weißer Aufwärtspfeil. */
    static Icon icon() {
        Bitmap bm = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bm);
        Paint pt = new Paint(Paint.ANTI_ALIAS_FLAG);
        pt.setColor(0xFFFFFFFF);
        pt.setStyle(Paint.Style.STROKE);
        pt.setStrokeWidth(10f);
        pt.setStrokeCap(Paint.Cap.ROUND);
        pt.setStrokeJoin(Paint.Join.ROUND);
        Path line = new Path();
        line.moveTo(12, 74);
        line.lineTo(38, 48);
        line.lineTo(55, 63);
        line.lineTo(82, 30);
        c.drawPath(line, pt);
        Path head = new Path();
        head.moveTo(60, 28);
        head.lineTo(84, 28);
        head.lineTo(84, 52);
        c.drawPath(head, pt);
        return Icon.createWithBitmap(bm);
    }
}
