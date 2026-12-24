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

/** Short foreground service: one real location fix for one attendance slot. */
public final class CaptureService extends Service implements LocationListener {
    private static final long TIMEOUT_MS = 120_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private LocationManager locations;
    private PowerManager.WakeLock wake;
    private String slot;
    private long at;
    private boolean finished;
    private final Runnable timeout = () -> finish("Absen " + Device.label(slot) + " belum direkam",
            "Lokasi tidak didapat dalam 2 menit. Buka GreatDay.");

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || slot != null) return START_NOT_STICKY;
        slot = intent.getStringExtra("slot");
        at = intent.getLongExtra("at", 0);
        try {
            android.app.Notification n = Device.build(this, "Absen " + Device.label(slot), "Mengambil lokasi…");
            if (Build.VERSION.SDK_INT >= 29) startForeground(910719, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(910719, n);
            wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Dika:attendance");
            wake.acquire(TIMEOUT_MS + 10_000L);
            locations = getSystemService(LocationManager.class);
            handler.postDelayed(timeout, TIMEOUT_MS);
            for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                if (finished || !locations.getAllProviders().contains(provider)) continue;
                locations.requestLocationUpdates(provider, 1000L, 0f, this, Looper.getMainLooper());
            }
        } catch (Exception e) {
            finish("Absen " + Device.label(slot) + " belum direkam", "Lokasi tidak dapat diakses. Periksa izin di GreatDay.");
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
            finish("Absen " + Device.label(slot) + " direkam " + clock.format(new Date(now)),
                    "Tersimpan di HP. Buka GreatDay untuk memasukkan dan mengirim.");
        } catch (Exception e) {
            finish("Absen " + Device.label(slot) + " belum direkam", "Penyimpanan gagal. Buka GreatDay.");
        }
    }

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
        if (locations != null) try { locations.removeUpdates(this); } catch (Exception ignored) { }
        if (wake != null && wake.isHeld()) wake.release();
    }

    @Override public void onDestroy() { release(); super.onDestroy(); }
    @Override public void onProviderEnabled(String provider) { }
    @Override public void onProviderDisabled(String provider) { }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }
}
