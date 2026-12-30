package de.roman.speiseplan.pantry;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.time.Instant;
import java.time.LocalDate;

/** Stock a meal has taken, complete enough to put it back even after the pantry item was used up. */
@Embeddable
public record UsedStock(
        @Column(name = "pantry_item_id") Long pantryItemId,
        @Column(name = "ingredient_name", nullable = false, length = 120) String ingredientName,
        @Column(nullable = false) double quantity,
        @Column(nullable = false, length = 20) String unit,
        @Column(name = "purchased_at", nullable = false) Instant purchasedAt,
        @Column(name = "expires_on") LocalDate expiresOn) {
}
