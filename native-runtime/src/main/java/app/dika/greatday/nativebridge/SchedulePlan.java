/* SPDX-License-Identifier: GPL-3.0-only */
package app.dika.greatday.nativebridge;

import java.util.Calendar;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** Android-free scheduling rules, also exercised by a host JVM test. */
public final class SchedulePlan {
    public static final String ZONE = "Asia/Makassar";
    public static final long GRACE_MS = 15 * 60_000L;
    private SchedulePlan() {}

    public static int minute(String time) {
        if (time == null || !time.matches("([01][0-9]|2[0-3]):[0-5][0-9]"))
            throw new IllegalArgumentException("Jam tidak valid");
        return Integer.parseInt(time.substring(0, 2)) * 60 + Integer.parseInt(time.substring(3));
    }

    /** Next occurrence after now on a selected ISO weekday (bit 0 = Monday), or 0 when there is none. */
    public static long next(long now, String time, int daysMask, Set<String> skipDates) {
        int minute = minute(time);
        Calendar day = calendar(now);
        day.set(Calendar.HOUR_OF_DAY, minute / 60);
        day.set(Calendar.MINUTE, minute % 60);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        for (int i = 0; i < 120; i++, day.add(Calendar.DAY_OF_MONTH, 1)) {
            int isoDay = (day.get(Calendar.DAY_OF_WEEK) + 5) % 7;
            long at = day.getTimeInMillis();
            if (at > now && (daysMask & (1 << isoDay)) != 0 && !skipDates.contains(date(at))) return at;
        }
        return 0;
    }

    public static String date(long at) {
        Calendar c = calendar(at);
        return String.format(Locale.ROOT, "%04d-%02d-%02d", c.get(Calendar.YEAR),
                c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    public static boolean isDue(long now, long scheduledAt) {
        return scheduledAt > 0 && now >= scheduledAt && now - scheduledAt <= GRACE_MS;
    }

    private static Calendar calendar(long at) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone(ZONE), Locale.ROOT);
        c.setTimeInMillis(at);
        return c;
    }
}
