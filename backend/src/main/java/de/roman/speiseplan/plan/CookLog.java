package de.roman.speiseplan.plan;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.pantry.UsedStock;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "cook_log")
@org.hibernate.annotations.Filter(name = de.roman.speiseplan.household.HouseholdScope.FILTER)
public class CookLog {
    @Column(name = "household_id", nullable = false)
    private Long householdId = de.roman.speiseplan.household.HouseholdContext.currentId();

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Name of the meal for the client, which may choose it: a repeated request then books only once. */
    @Column(name = "client_id", nullable = false, length = 40)
    private String clientId;

    @Column(name = "plan_entry_id")
    private Long planEntryId;

    @Column(name = "plan_id")
    private Long planId;

    @ManyToOne(optional = false)
    @JoinColumn(name = "dish_id", nullable = false)
    private Dish dish;

    @Enumerated(EnumType.STRING)
    @Column(name = "meal_slot", nullable = false, length = 20)
    private MealSlot mealSlot;

    @Column(nullable = false)
    private boolean leftovers;

    @Column(name = "cooked_at", nullable = false)
    private Instant cookedAt;

    /** What one person ate; null in rows from before portions were recorded. */
    private Double portions;

    /** What the whole household took from the pantry; 0 for leftovers of the day before. */
    @Column(name = "cooked_portions")
    private Double cookedPortions;

    /** Place of the plan entry before it was ticked off. */
    @Column(name = "priority_order")
    private Integer priorityOrder;

    /** When the plan entry had been eaten before in the same round; null if it was still open. */
    @Column(name = "previous_cooked_at")
    private Instant previousCookedAt;

    @ElementCollection
    @CollectionTable(name = "cook_log_stock", joinColumns = @JoinColumn(name = "cook_log_id"))
    private List<UsedStock> usedStock = new ArrayList<>();

    protected CookLog() {
    }

    /** A dish eaten outside of any plan. */
    public CookLog(Dish dish, MealSlot mealSlot, Eaten eaten) {
        this.dish = dish;
        this.mealSlot = mealSlot;
        this.clientId = eaten.clientId() == null ? UUID.randomUUID().toString() : eaten.clientId();
        this.portions = eaten.portions();
        this.cookedAt = eaten.at();
    }

    /**
     * To be created before the entry is ticked off. The dish is usually the one of the entry, unless the plan
     * was changed after the meal had been eaten.
     */
    public CookLog(PlanEntry entry, Dish dish, boolean leftovers, Eaten eaten) {
        this(dish, entry.getMealSlot(), eaten);
        this.planEntryId = entry.getId();
        this.planId = entry.getPlan().getId();
        this.priorityOrder = entry.getPriorityOrder();
        this.previousCookedAt = entry.isCooked() ? entry.getCookedAt() : null;
        this.leftovers = leftovers;
    }

    /** Without a {@code clientId} the server names the meal. */
    public record Eaten(String clientId, double portions, Instant at) {
    }

    public Long getId() {
        return id;
    }

    public String getClientId() {
        return clientId;
    }

    public Long getPlanEntryId() {
        return planEntryId;
    }

    public Long getPlanId() {
        return planId;
    }

    public Dish getDish() {
        return dish;
    }

    public MealSlot getMealSlot() {
        return mealSlot;
    }

    public boolean isLeftovers() {
        return leftovers;
    }

    public Instant getCookedAt() {
        return cookedAt;
    }

    public Double getPortions() {
        return portions;
    }

    /** Portions one person ate; older rows count as the usual portion. */
    public double portionsOr(double usual) {
        return portions == null ? usual : portions;
    }

    public void setPortions(double portions) {
        this.portions = portions;
    }

    public Double getCookedPortions() {
        return cookedPortions;
    }

    public Integer getPriorityOrder() {
        return priorityOrder;
    }

    public Instant getPreviousCookedAt() {
        return previousCookedAt;
    }

    public List<UsedStock> getUsedStock() {
        return usedStock;
    }

    public void cooked(double cookedPortions, List<UsedStock> usedStock) {
        this.cookedPortions = cookedPortions;
        this.usedStock.clear();
        this.usedStock.addAll(usedStock);
    }

    /** An unplanned snack comes on top; everything else is the meal of its slot. */
    public boolean fillsSlot() {
        return planEntryId != null || !mealSlot.isSnack();
    }
}
