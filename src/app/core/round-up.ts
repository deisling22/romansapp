/**
 * Calories and grams of a dish are shown as whole numbers and rounded up, the same way on every screen.
 * The tolerance keeps 20.000000000000004 from becoming 21.
 */
export const roundUp = (value: number): number => Math.ceil(value - 1e-6);
