/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/** Foreground service: one real location fix for one attendance slot. */
public final class CaptureService extends Service implements LocationListener {
    private static final long TIMEOUT_MS = 120_000L;
    private static final long SETTLE_MS = 20_000L;
    private static final float GOOD_ACCURACY_M = 30f;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private LocationManager locations;
    private PowerManager.WakeLock wake;
    private String slot;
    private long at;
    private boolean finished;
    private Location best;
    private final Runnable settle = () -> save(best);
    private final Runnable timeout = () -> finish(missed(),
            "Lokasi tidak ditemukan. Ketuk untuk absen.");

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || slot != null) return START_NOT_STICKY;
        slot = intent.getStringExtra("slot");
        at = intent.getLongExtra("at", 0);
        try {
            android.app.Notification n = Device.build(this, "Mencatat absen " + Device.label(slot), "Mengambil lokasi…");
            if (Build.VERSION.SDK_INT >= 29) startForeground(910719, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(910719, n);
            wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Dika:attendance");
            // Keep trying until the schedule's tolerance ends, not just once.
            long window = Math.max(TIMEOUT_MS, at + SchedulePlan.GRACE_MS - System.currentTimeMillis());
            wake.acquire(window + 10_000L);
            locations = getSystemService(LocationManager.class);
            handler.postDelayed(timeout, window);
            for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                if (finished || !locations.getAllProviders().contains(provider)) continue;
                locations.requestLocationUpdates(provider, 1000L, 0f, this, Looper.getMainLooper());
            }
        } catch (Exception e) {
            finish(missed(), "Periksa izin atau GPS.");
        }
        return START_NOT_STICKY;
    }

    /** Only a fresh, reasonably accurate, non-mock fix is ever recorded. */
    static boolean acceptable(Location fix) {
        if (fix == null || !fix.hasAccuracy() || !(fix.getAccuracy() >= 0) || fix.getAccuracy() > 150f) return false;
        if (!(Math.abs(fix.getLatitude()) <= 90) || !(Math.abs(fix.getLongitude()) <= 180)
                || (fix.getLatitude() == 0 && fix.getLongitude() == 0)) return false;
        if (Build.VERSION.SDK_INT >= 31 ? fix.isMock() : fix.isFromMockProvider()) return false;
        long age = SystemClock.elapsedRealtimeNanos() - fix.getElapsedRealtimeNanos();
        return age >= 0 && age <= 120_000_000_000L;
    }

    @Override public void onLocationChanged(Location fix) {
        if (finished || !acceptable(fix)) return;
        // A coarse first fix gets a moment to be replaced by a sharper one.
        boolean first = best == null;
        if (first || fix.getAccuracy() <= best.getAccuracy()) best = fix;
        if (best.getAccuracy() <= GOOD_ACCURACY_M) save(best);
        else if (first) handler.postDelayed(settle, SETTLE_MS);
    }

    private void save(Location fix) {
        if (finished) return;
        try {
            Store store = new Store(this);
            JSONObject config = store.config();
            String date = SchedulePlan.date(at);
            if (!config.optBoolean("enabled") || store.done(date + ":" + slot)) { finish(null, null); return; }
            long now = System.currentTimeMillis();
            store.capture(date + ":" + slot, new JSONObject()
                    .put("id", Long.toString(now, 36)).put("slot", slot).put("date", date)
                    .put("scheduled", config.optString(slot + "Time")).put("account", config.optString("account"))
                    .put("time", now).put("latitude", fix.getLatitude()).put("longitude", fix.getLongitude())
                    .put("accuracy", fix.getAccuracy()));
            SimpleDateFormat clock = new SimpleDateFormat("HH:mm", Locale.ROOT);
            clock.setTimeZone(TimeZone.getTimeZone(SchedulePlan.ZONE));
            finish("Absen " + Device.label(slot) + " tercatat · " + clock.format(new Date(now)),
                    "Tersimpan di HP. Ketuk untuk memasukkan ke GreatDay.");
        } catch (Exception e) {
            finish(missed(), "Penyimpanan gagal. Ketuk untuk absen.");
        }
    }

    private String missed() { return "Absen " + Device.label(slot) + " belum tercatat"; }

    private void finish(String title, String text) {
        if (finished) return;
        finished = true;
        release();
        stopForeground(true);
        if (title != null) try { Device.show(this, slot, title, text); } catch (Exception ignored) { }
        stopSelf();
    }

    private void release() {
        handler.removeCallbacks(timeout);
        handler.removeCallbacks(settle);
        if (locations != null) try { locations.removeUpdates(this); } catch (Exception ignored) { }
        if (wake != null && wake.isHeld()) wake.release();
    }

    @Override public void onDestroy() { release(); super.onDestroy(); }
    @Override public void onProviderEnabled(String provider) { }
    @Override public void onProviderDisabled(String provider) { }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }
}
