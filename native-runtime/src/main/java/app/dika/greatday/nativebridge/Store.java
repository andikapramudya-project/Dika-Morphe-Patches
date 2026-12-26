/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Private state of the background schedule. GreatDay's own storage is never
 * touched here: captured locations wait until the web app imports them.
 */
final class Store {
    private static final int LIMIT = 40;
    private final SharedPreferences prefs;
    Store(Context c) { prefs = c.getSharedPreferences("dika_native", Context.MODE_PRIVATE); }

    JSONObject config() {
        try { return new JSONObject(prefs.getString("config", "{}")); }
        catch (JSONException e) { return new JSONObject(); }
    }

    /** Returns true when the configuration changed. */
    boolean configure(JSONObject config) throws JSONException {
        SchedulePlan.minute(config.getString("inTime"));
        SchedulePlan.minute(config.getString("outTime"));
        config.getJSONArray("days");
        config.getJSONArray("skipDates");
        config.getString("account");
        String next = config.toString();
        if (next.equals(prefs.getString("config", null))) return false;
        commit(prefs.edit().putString("config", next));
        return true;
    }

    static int daysMask(JSONObject config) {
        JSONArray days = config.optJSONArray("days");
        int mask = 0;
        for (int i = 0; days != null && i < days.length(); i++) {
            int day = days.optInt(i);
            if (day >= 1 && day <= 7) mask |= 1 << (day - 1);
        }
        return mask;
    }

    static Set<String> skipDates(JSONObject config) {
        JSONArray dates = config.optJSONArray("skipDates");
        Set<String> set = new HashSet<>();
        for (int i = 0; dates != null && i < dates.length(); i++) set.add(dates.optString(i));
        return set;
    }

    long expected(String slot) { return prefs.getLong("next_" + slot, 0); }
    void expected(String slot, long at) { commit(prefs.edit().putLong("next_" + slot, at)); }

    JSONArray captures() {
        try { return new JSONArray(prefs.getString("captures", "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    /** One capture per date and slot; changing the hour never opens a second one. */
    boolean done(String key) { return prefs.getStringSet("done", new HashSet<>()).contains(key); }

    /** Diagnostics only: lets a slot be tried again on the same day. */
    void reset(String key) {
        Set<String> done = new HashSet<>(prefs.getStringSet("done", new HashSet<>()));
        if (done.remove(key)) commit(prefs.edit().putStringSet("done", done));
    }

    void capture(String key, JSONObject capture) {
        JSONArray list = captures().put(capture);
        while (list.length() > LIMIT) list.remove(0);
        Set<String> done = new HashSet<>(prefs.getStringSet("done", new HashSet<>()));
        done.add(key);
        // Keys start with the date, so the smallest one is the oldest.
        while (done.size() > LIMIT) done.remove(java.util.Collections.min(done));
        commit(prefs.edit().putString("captures", list.toString()).putStringSet("done", done));
    }

    void acknowledge(JSONArray ids) {
        Set<String> remove = new HashSet<>();
        for (int i = 0; ids != null && i < ids.length(); i++) remove.add(ids.optString(i));
        JSONArray list = captures(), kept = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item != null && !remove.contains(item.optString("id"))) kept.put(item);
        }
        commit(prefs.edit().putString("captures", kept.toString()));
    }

    private static void commit(SharedPreferences.Editor editor) {
        if (!editor.commit()) throw new IllegalStateException("Penyimpanan jadwal gagal");
    }
}
