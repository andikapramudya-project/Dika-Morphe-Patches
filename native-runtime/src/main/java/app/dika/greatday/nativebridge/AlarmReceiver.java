/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** At the scheduled minute: online only reminds, offline records the location. */
public final class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String slot = intent.getStringExtra("slot");
        if (!"in".equals(slot) && !"out".equals(slot)) return;
        try {
            Store store = new Store(context);
            JSONObject config = store.config();
            long at = intent.getLongExtra("at", 0);
            if (!config.optBoolean("enabled") || store.expected(slot) != at) return;
            store.expected(slot, 0);
            Device.rearm(context);
            if (!SchedulePlan.isDue(System.currentTimeMillis(), at) || store.done(SchedulePlan.date(at) + ":" + slot)) return;
            String title = "Waktunya absen " + Device.label(slot);
            String missed = "Absen " + Device.label(slot) + " belum tercatat";
            if (Device.online(context)) {
                Device.show(context, slot, title, "Ketuk, lalu tekan tombol absen.");
            } else if (!config.optBoolean("record")) {
                Device.show(context, slot, title, "Ketuk untuk mencatat kehadiran.");
            } else if (!Device.missing(context, true).stream().allMatch("Notifikasi"::equals)) {
                Device.show(context, slot, missed, "Periksa izin atau GPS.");
            } else {
                context.startForegroundService(new Intent(context, CaptureService.class)
                        .putExtra("slot", slot).putExtra("at", at));
            }
        } catch (Exception e) {
            // A failure here must never crash GreatDay.
            try { Device.show(context, slot, "Absen " + Device.label(slot) + " belum tercatat", "Ketuk untuk absen."); }
            catch (Exception ignored) { }
        }
    }
}
