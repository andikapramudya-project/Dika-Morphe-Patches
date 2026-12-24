/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** Alarms, permissions, connectivity and notifications. */
final class Device {
    static final String ACTION = "app.dika.greatday.ATTENDANCE";
    static final String[] SLOTS = {"in", "out"};
    private static final String CHANNEL = "dika_attendance";
    private Device() {}

    static String label(String slot) { return "in".equals(slot) ? "masuk" : "pulang"; }

    private static PendingIntent alarm(Context c, String slot, long at) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(ACTION + "." + slot)
                .putExtra("slot", slot).putExtra("at", at);
        return PendingIntent.getBroadcast(c, "in".equals(slot) ? 910701 : 911901, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Re-registers both alarms from the stored configuration. */
    static void rearm(Context c) {
        Store store = new Store(c);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        JSONObject config = store.config();
        long now = System.currentTimeMillis();
        for (String slot : SLOTS) {
            long previous = store.expected(slot), at = 0;
            alarms.cancel(alarm(c, slot, 0));
            if (config.optBoolean("enabled") && exact(c)) {
                at = SchedulePlan.next(now, config.optString(slot + "Time"), Store.daysMask(config), Store.skipDates(config));
                // An alarm lost to a restart still runs while its window is open.
                if (SchedulePlan.isDue(now, previous) && !store.done(SchedulePlan.date(previous) + ":" + slot)
                        && !Store.skipDates(config).contains(SchedulePlan.date(previous))) at = previous;
            }
            store.expected(slot, at); // Stored before Android can deliver it.
            if (at > 0) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c, slot, at));
        }
    }

    static boolean online(Context c) {
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        NetworkCapabilities n = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return n != null && n.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && n.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    static boolean granted(Context c, String permission) {
        return c.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }
    static boolean exact(Context c) {
        return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }
    static boolean gps(Context c) {
        LocationManager lm = c.getSystemService(LocationManager.class);
        return lm != null && lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
    }
    static boolean notifications(Context c) {
        return (Build.VERSION.SDK_INT < 33 || granted(c, Manifest.permission.POST_NOTIFICATIONS))
                && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    /** What still prevents the schedule from working, in the order it is requested. */
    static List<String> missing(Context c, boolean record) {
        List<String> list = new ArrayList<>();
        if (record && !granted(c, Manifest.permission.ACCESS_FINE_LOCATION)) list.add("Lokasi presisi");
        if (record && Build.VERSION.SDK_INT >= 29 && !granted(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION))
            list.add("Lokasi sepanjang waktu");
        if (!notifications(c)) list.add("Notifikasi");
        if (!exact(c)) list.add("Alarm & pengingat");
        if (record && !gps(c)) list.add("GPS");
        return list;
    }

    /** Asks for the first missing permission; called only from the visible app. */
    static void request(Activity a, boolean record) {
        List<String> list = missing(a, record);
        if (list.isEmpty()) return;
        Uri app = Uri.parse("package:" + a.getPackageName());
        switch (list.get(0)) {
            case "Lokasi presisi":
                a.requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, 7101); break;
            case "Lokasi sepanjang waktu":
                a.requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 7102); break;
            case "Notifikasi":
                if (Build.VERSION.SDK_INT >= 33 && !granted(a, Manifest.permission.POST_NOTIFICATIONS))
                    a.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7103);
                else a.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName()));
                break;
            case "Alarm & pengingat":
                if (Build.VERSION.SDK_INT >= 31) a.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app)); break;
            default:
                a.startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
        }
    }

    static Notification build(Context c, String title, String text) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Jadwal absen", NotificationManager.IMPORTANCE_HIGH));
        // The patch adds this icon to the APK; the system one is only a fallback.
        int icon = c.getResources().getIdentifier("dika_ic_attendance", "drawable", c.getPackageName());
        Notification.Builder b = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_popup_reminder).setColor(0xFFF68A22).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) b.setContentIntent(PendingIntent.getActivity(c, 910720, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return b.build();
    }

    static void show(Context c, String slot, String title, String text) {
        if (notifications(c)) c.getSystemService(NotificationManager.class)
                .notify("in".equals(slot) ? 910730 : 910731, build(c, title, text));
    }
}
