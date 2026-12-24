package app.dika.greatday.nativebridge;

import java.time.Instant;
import java.util.Collections;

public final class SchedulePlanTest {
    private static long at(String iso) { return Instant.parse(iso).toEpochMilli(); }
    private static void equal(Object a, Object b) { if (!a.equals(b)) throw new AssertionError(a + " != " + b); }
    public static void main(String[] args) {
        int weekdays = 31;
        long thursday = at("2026-12-23T23:00:00Z"); // Thu 24 Dec 07:00 WITA
        equal(SchedulePlan.next(thursday, "07:30", weekdays, Collections.emptySet()), at("2026-12-23T23:30:00Z"));
        equal(SchedulePlan.next(at("2026-12-23T23:30:00Z"), "07:30", weekdays, Collections.emptySet()), at("2026-12-24T23:30:00Z"));
        // Friday is a holiday and the weekend is not selected.
        equal(SchedulePlan.next(at("2026-12-23T23:30:00Z"), "07:30", weekdays, Collections.singleton("2026-12-25")), at("2026-12-27T23:30:00Z"));
        equal(SchedulePlan.next(thursday, "07:30", 0, Collections.emptySet()), 0L);
        equal(SchedulePlan.date(at("2026-12-23T16:00:00Z")), "2026-12-24");
        equal(SchedulePlan.isDue(thursday + SchedulePlan.GRACE_MS, thursday), true);
        equal(SchedulePlan.isDue(thursday + SchedulePlan.GRACE_MS + 1, thursday), false);
        System.out.println("PASS native schedule rules");
    }
}
