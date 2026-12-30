package de.roman.speiseplan.plan;

import java.time.LocalTime;
import java.util.List;

/** Meals in the order of the day; a slot only shows up when an active plan fills it or something was eaten. */
public enum MealSlot {
    BREAKFAST,
    MORNING_SNACK,
    LUNCH,
    AFTERNOON_SNACK,
    DINNER,
    EVENING_SNACK;

    /** Tags that say where a dish belongs in the day; all other dishes are main meals. */
    public static final String SNACK_TAG = "snack";
    public static final String BREAKFAST_TAG = "frühstück";

    public boolean isSnack() {
        return this == MORNING_SNACK || this == AFTERNOON_SNACK || this == EVENING_SNACK;
    }

    public static MealSlot snackAt(LocalTime time) {
        if (time.isBefore(LocalTime.of(11, 30))) {
            return MORNING_SNACK;
        }
        return time.isBefore(LocalTime.of(17, 30)) ? AFTERNOON_SNACK : EVENING_SNACK;
    }

    /** Where a dish goes unless someone says otherwise. */
    public static MealSlot forTags(List<String> tags) {
        if (tags.contains(SNACK_TAG)) {
            return AFTERNOON_SNACK;
        }
        return tags.contains(BREAKFAST_TAG) ? BREAKFAST : DINNER;
    }
}
