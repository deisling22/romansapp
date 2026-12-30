package de.roman.speiseplan.profile;

/** {@code proteinGoal} is only set when it was entered by hand, see {@link #dailyProteinGoal()}. */
public record ProfileDto(
        double defaultPortionSize,
        Double bodyWeightKg,
        Double bodyHeightCm,
        boolean nutritionTrackingEnabled,
        Double calorieGoal,
        Integer age,
        String sex,
        Double activityLevel,
        int householdSize,
        int shoppingTripsPerWeek,
        boolean costTrackingEnabled,
        Double weeklyBudgetEur,
        int shoppingDays,
        Double proteinGoal) {
    private static final double PROTEIN_PER_KG = 2;

    public Double dailyProteinGoal() {
        if (proteinGoal != null) {
            return proteinGoal;
        }
        return bodyWeightKg == null ? null : bodyWeightKg * PROTEIN_PER_KG;
    }
}
