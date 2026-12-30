package de.roman.speiseplan.meallog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.roman.speiseplan.auth.TokenService;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** A day of somebody who trains: porridge, a shake in between, chicken in the evening. */
@SpringBootTest
@AutoConfigureMockMvc
class MealLogTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TokenService tokenService;

    private String token;
    private long planId;

    @BeforeEach
    void ownHousehold() throws Exception {
        token = tokenService.issueToken(Map.of("email", "athlete-" + UUID.randomUUID() + "@example.com"));
        profile("\"bodyWeightKg\":80,\"householdSize\":1");
        planId = json(send(post("/api/plans"), "{\"name\":\"Sport\"}")).get("id").asLong();
        send(put("/api/plans/{id}/settings", planId), "{\"active\":true}").andExpect(status().isOk());
    }

    @Test
    void anUnplannedShakeCountsButLeavesDinnerInThePlan() throws Exception {
        long oats = plan("Oats", "BREAKFAST", "Haferflocken", "g", 100);
        plan("Hähnchen mit Reis", "DINNER", "Hähnchenbrust", "g", 200);
        long shake = snackDish();
        send(patch("/api/plan-entries/{id}/cook", oats), "").andExpect(status().isOk());

        JsonNode home = log("shake", "{\"dishId\":" + shake + ",\"mealSlot\":\"AFTERNOON_SNACK\"}");

        assertThat(day(home)).containsExactly(
                "BREAKFAST COOKED Oats", "AFTERNOON_SNACK COOKED Shake", "DINNER PLANNED Hähnchen mit Reis");
        assertThat(home.at("/dashboard/proteinToday").asDouble()).isEqualTo(10 + 25);

        // The dish page books a snack the same way instead of taking the place of dinner
        send(post("/api/dishes/{id}/cook", shake), "{}").andExpect(status().isOk());
        assertThat(day(home())).hasSize(4).last().isEqualTo("DINNER PLANNED Hähnchen mit Reis");
    }

    @Test
    void repeatedRequestsBookOnceAndPortionsCanBeCorrected() throws Exception {
        long entry = plan("Reispfanne", "DINNER", "Reis", "g", 100);
        pantry("Reis", 1000);
        String meal = "{\"planEntryId\":" + entry + ",\"portions\":1.5}";

        log("dinner", meal);
        JsonNode home = log("dinner", meal);
        assertThat(day(home)).containsExactly("DINNER COOKED Reispfanne");
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isEqualTo(150);
        assertThat(stock()).containsExactly(850.0);

        home = log("dinner", "{\"planEntryId\":" + entry + ",\"portions\":0.5}");
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isEqualTo(50);
        assertThat(stock()).containsExactly(950.0);
    }

    @Test
    void takingAMealBackRestoresPantryPlanAndFigures() throws Exception {
        plan("Erstes", "DINNER", "Reis", "g", 100);
        long preferred = plan("Vorgezogenes", "DINNER", "Reis", "g", 300);
        send(post("/api/plan-entries/{id}/next", preferred), "").andExpect(status().isOk());
        pantry("Reis", 200);
        List<String> planned = List.of("DINNER PLANNED Vorgezogenes");
        assertThat(day(home())).isEqualTo(planned);

        log("dinner", "{\"planEntryId\":" + preferred + "}");
        assertThat(stock()).isEmpty();

        JsonNode home = json(send(delete("/api/meal-log/dinner").param("view", "home"), "").andExpect(status().isOk()));
        assertThat(day(home)).isEqualTo(planned);
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isZero();
        assertThat(stock()).containsExactly(200.0);
        // A repeated or unknown removal is not an error
        send(delete("/api/meal-log/dinner"), "").andExpect(status().isNoContent());
    }

    @Test
    void takingBackADishThatWasEatenBeforeInThisRoundKeepsTheOrder() throws Exception {
        long shake = plan("Shake", "LUNCH", "Milch", "ml", 100);
        plan("Quark", "LUNCH", "Quark", "g", 100);
        plan("Skyr", "LUNCH", "Skyr", "g", 100);
        log("yesterday", "{\"planEntryId\":" + shake + ",\"eatenAt\":\"" + Instant.now().minus(Duration.ofDays(1)) + "\"}");
        List<String> planned = lunches();
        assertThat(planned).startsWith("Quark", "Skyr", "Shake");

        log("today", "{\"planEntryId\":" + shake + "}");
        send(delete("/api/meal-log/today"), "").andExpect(status().isNoContent());

        assertThat(lunches()).isEqualTo(planned);
    }

    @Test
    void mealsBookedByOtherScreensCanBeTakenBackToo() throws Exception {
        long entry = plan("Suppe", "DINNER", "Reis", "g", 100);
        JsonNode home = json(send(patch("/api/plan-entries/{id}/cook", entry).param("view", "home"), ""));
        String logId = home.at("/schedule/days/0/meals/0/logId").stringValue();

        send(delete("/api/meal-log/{id}", logId), "").andExpect(status().isNoContent());

        assertThat(day(home())).containsExactly("DINNER PLANNED Suppe");
    }

    @Test
    void leftoversCountWithoutTouchingThePantryOrLaterEntries() throws Exception {
        send(put("/api/plans/{id}/settings", planId), "{\"leftoversForLunch\":true}").andExpect(status().isOk());
        long entry = plan("Eintopf", "DINNER", "Reis", "g", 100);
        plan("Anderes", "DINNER", "Reis", "g", 100);
        pantry("Reis", 1000);
        log("yesterday", "{\"planEntryId\":" + entry + ",\"eatenAt\":\"" + Instant.now().minus(Duration.ofDays(1)) + "\"}");
        assertThat(stock()).containsExactly(800.0);
        JsonNode leftovers = home().at("/schedule/days/0/meals/0");
        assertThat(leftovers.get("status").stringValue()).isEqualTo("LEFTOVERS");

        JsonNode home = log("lunch", "{\"dishId\":" + leftovers.get("dishId").asLong()
                + ",\"mealSlot\":\"LUNCH\",\"leftovers\":true}");

        assertThat(day(home)).containsExactly("LUNCH COOKED Eintopf", "DINNER PLANNED Anderes");
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isEqualTo(100);
        assertThat(stock()).containsExactly(800.0);
        assertThat(log("lunch", "{\"portions\":2}").at("/dashboard/caloriesToday").asDouble()).isEqualTo(200);
        assertThat(stock()).containsExactly(800.0);

        // The same leftovers ticked off on a second device
        home = log("lunch-tablet", "{\"dishId\":" + leftovers.get("dishId").asLong()
                + ",\"mealSlot\":\"LUNCH\",\"leftovers\":true}");
        assertThat(day(home)).containsExactly("LUNCH COOKED Eintopf", "DINNER PLANNED Anderes");
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isEqualTo(200);
    }

    @Test
    void aSnackIsForOnePersonWhileDinnerIsForTheHousehold() throws Exception {
        profile("\"householdSize\":3");
        long snack = plan("Reiswaffel", "MORNING_SNACK", "Reis", "g", 10);
        long dinner = plan("Risotto", "DINNER", "Reis", "g", 100);
        pantry("Reis", 1000);

        log("snack", "{\"planEntryId\":" + snack + "}");
        assertThat(stock()).containsExactly(990.0);
        log("dinner", "{\"planEntryId\":" + dinner + "}");
        assertThat(stock()).containsExactly(690.0);
    }

    @Test
    void aNewSnackNeedsNoPhotoAndIsRemembered() throws Exception {
        profile("\"bodyWeightKg\":80,\"nutritionTrackingEnabled\":true");
        String bar = "{\"snack\":{\"name\":\"Mein Riegel\",\"calories\":210,\"protein\":20}}";

        JsonNode home = log("first", bar);
        assertThat(home.at("/dashboard/proteinToday").asDouble()).isEqualTo(20);
        assertThat(home.at("/schedule/days/0/meals/0/mealSlot").stringValue()).endsWith("_SNACK");
        assertThat(home.at("/schedule/days/0/meals/0/imageUrl").stringValue()).isEmpty();
        assertThat(home.at("/snacks/0/name").stringValue()).isEqualTo("Mein Riegel");
        assertThat(home.at("/snacks/0/protein").asDouble()).isEqualTo(20);

        // Entered again with corrected values, for example while offline: still one dish
        log("second", bar.replace("210", "190"));
        JsonNode found = json(send(get("/api/snacks").param("search", "riegel"), "").andExpect(status().isOk()));
        assertThat(found.valueStream()
                .filter(dish -> dish.get("name").stringValue().equals("Mein Riegel"))
                .map(dish -> dish.get("calories").asDouble())).containsExactly(190.0);

        // Taken back as a mistake: the snacks that come with the app are offered first again
        send(delete("/api/meal-log/first"), "").andExpect(status().isNoContent());
        send(delete("/api/meal-log/second"), "").andExpect(status().isNoContent());
        assertThat(home().get("snacks").valueStream().map(dish -> dish.get("name").stringValue()))
                .startsWith("Protein-Shake").endsWith("Mein Riegel");

        send(put("/api/meal-log/invalid"), "{\"snack\":{\"name\":\" \",\"calories\":1,\"protein\":1}}")
                .andExpect(status().isBadRequest());
        send(put("/api/meal-log/invalid"), "{\"dishId\":999999}").andExpect(status().isNotFound());
    }

    @Test
    void aMealOfADeletedPlanStillCounts() throws Exception {
        long entry = plan("Offline gegessen", "DINNER", "Reis", "g", 100);
        long dish = home().at("/schedule/days/0/meals/0/dishId").asLong();
        send(delete("/api/plans/{id}", planId), "").andExpect(status().is2xxSuccessful());

        JsonNode home = log("late", "{\"planEntryId\":" + entry + ",\"dishId\":" + dish + ",\"mealSlot\":\"DINNER\"}");

        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isEqualTo(100);
    }

    @Test
    void piecesCountWithTheirWeightAndTheProteinGoalCanBeSet() throws Exception {
        profile("\"bodyWeightKg\":80,\"proteinGoal\":170");
        long rolls = plan("Brötchen", "BREAKFAST", "Brötchen", "Stk.", 2);

        JsonNode home = log("rolls", "{\"planEntryId\":" + rolls + "}");

        // Two rolls of 60 g with 100 kcal and 10 g protein per 100 g
        assertThat(home.at("/dashboard/caloriesToday").asDouble()).isCloseTo(120, within(0.001));
        assertThat(home.at("/dashboard/proteinToday").asDouble()).isCloseTo(12, within(0.001));
        assertThat(home.at("/dashboard/proteinGoal").asDouble()).isEqualTo(170);
        profile("\"bodyWeightKg\":80");
        assertThat(home().at("/dashboard/proteinGoal").asDouble()).isEqualTo(160);
    }

    @Test
    void theAppBringsSnacksThatNeverTakeThePlaceOfDinner() throws Exception {
        profile("\"nutritionTrackingEnabled\":true");
        JsonNode shake = named(home().get("snacks"), "Protein-Shake");
        assertThat(shake.get("protein").asDouble()).isCloseTo(33.2, within(0.01));
        assertThat(named(home().get("snacks"), "Proteinriegel").get("calories").asDouble()).isEqualTo(210);

        JsonNode starterKit = json(send(get("/api/starter-plans"), "")).get("dishes");
        assertThat(starterKit.valueStream().map(dish -> dish.get("name").stringValue()))
                .isNotEmpty().doesNotContain("Protein-Shake", "Overnight Oats");

        // Without a slot the tags decide where a dish goes, and a snack is only replaced by a snack
        send(post("/api/plans/{id}/entries", planId), "{\"dishId\":" + shake.get("dishId").asLong() + "}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.mealSlot").value("AFTERNOON_SNACK"));
        long entry = home().at("/schedule/days/0/meals/0/planEntryId").asLong();
        JsonNode suggestions = json(send(get("/api/plan-entries/{id}/replacement-suggestions", entry), ""));
        assertThat(suggestions.valueStream().map(dish -> dish.get("name").stringValue()))
                .contains("Quark mit Obst").doesNotContain("Protein-Shake", "Lasagne", "Overnight Oats");
        assertThat(named(suggestions, "Quark mit Obst").get("protein").asDouble()).isGreaterThan(30);
    }

    @Test
    void whoeverTracksFirstSeesReplacementsThatKeepTheProtein() throws Exception {
        long entry = plan("Hähnchen mit Reis", "DINNER", "Hähnchenbrust", "g", 300);
        long collection = json(send(post("/api/plans"), "{\"name\":\"Sammlung\"}")).get("id").asLong();
        dish(collection, "Apfelnudeln", "Nudeln", "g", 100);
        dish(collection, "Linsen-Bowl", "Linsen", "g", 280);
        pantry("Nudeln", 1000);
        pantry("Linsen", 1000);

        assertThat(replacements(entry)).startsWith("Apfelnudeln", "Linsen-Bowl");
        profile("\"nutritionTrackingEnabled\":true");
        assertThat(replacements(entry)).startsWith("Linsen-Bowl");
    }

    @Test
    void householdsDoNotSeeEachOthersMeals() throws Exception {
        long entry = plan("Privat", "DINNER", "Reis", "g", 100);
        log("mine", "{\"planEntryId\":" + entry + "}");
        String owner = token;

        token = tokenService.issueToken(Map.of("email", "other-" + UUID.randomUUID() + "@example.com"));
        send(delete("/api/meal-log/mine"), "").andExpect(status().isNoContent());
        send(put("/api/meal-log/theirs"), "{\"planEntryId\":" + entry + "}").andExpect(status().isNotFound());

        token = owner;
        assertThat(day(home())).containsExactly("DINNER COOKED Privat");
    }

    /** Adds a dish with one ingredient (100 kcal and 10 g protein per 100 g) and returns its plan entry. */
    private long plan(String name, String slot, String ingredient, String unit, double quantity) throws Exception {
        long dish = dish(planId, name, ingredient, unit, quantity);
        JsonNode entries = json(send(get("/api/plans/{id}/dishes", planId), ""));
        long entry = entries.valueStream()
                .filter(candidate -> candidate.get("id").asLong() == dish)
                .findFirst().orElseThrow().get("planEntryId").asLong();
        send(put("/api/plan-entries/{id}/meal-slot", entry), "{\"mealSlot\":\"" + slot + "\"}")
                .andExpect(status().isNoContent());
        return entry;
    }

    private long snackDish() throws Exception {
        long collection = json(send(post("/api/plans"), "{\"name\":\"Sammlung\"}")).get("id").asLong();
        long dish = dish(collection, "Shake", "Milch", "ml", 250);
        send(put("/api/dishes/{id}/details", dish), "{\"servings\":1,\"tags\":[\"snack\"]}").andExpect(status().isOk());
        return dish;
    }

    private long dish(long plan, String name, String ingredient, String unit, double quantity) throws Exception {
        long dish = json(mockMvc.perform(multipart("/api/plans/{id}/dishes", plan)
                        .file(new MockMultipartFile("image", "dish.jpg", "image/jpeg", new byte[] {1, 2, 3}))
                        .param("name", name)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())).get("id").asLong();
        long ingredientId = json(send(post("/api/ingredients"), "{\"name\":\"" + ingredient
                + "\",\"kcalPer100\":100,\"proteinPer100\":10,\"unit\":\"" + unit + "\"}")).get("id").asLong();
        send(post("/api/dishes/{id}/ingredients", dish),
                "{\"ingredientId\":" + ingredientId + ",\"quantityGrams\":" + quantity + "}")
                .andExpect(status().isCreated());
        return dish;
    }

    private List<String> replacements(long entry) throws Exception {
        return json(send(get("/api/plan-entries/{id}/replacement-suggestions", entry), "")).valueStream()
                .map(dish -> dish.get("name").stringValue())
                .toList();
    }

    private void pantry(String name, double grams) throws Exception {
        send(post("/api/pantry/batches"), "{\"items\":[{\"ingredientName\":\"" + name + "\",\"quantity\":" + grams
                + ",\"unit\":\"g\"}]}").andExpect(status().isCreated());
    }

    private List<Double> stock() throws Exception {
        return json(send(get("/api/pantry"), "")).valueStream().map(item -> item.get("quantity").asDouble()).toList();
    }

    private void profile(String values) throws Exception {
        String tracking = values.contains("nutritionTrackingEnabled") ? "" : "\"nutritionTrackingEnabled\":false,";
        send(put("/api/profile"), "{\"defaultPortionSize\":1," + tracking + values + "}").andExpect(status().isOk());
    }

    private JsonNode log(String id, String meal) throws Exception {
        return json(send(put("/api/meal-log/{id}", id).param("view", "home"), meal)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.asOf").exists()));
    }

    private JsonNode home() throws Exception {
        return json(send(get("/api/home"), ""));
    }

    private static JsonNode named(JsonNode dishes, String name) {
        return dishes.valueStream().filter(dish -> dish.get("name").stringValue().equals(name)).findFirst().orElseThrow();
    }

    private static List<String> day(JsonNode home) {
        return home.at("/schedule/days/0/meals").valueStream()
                .map(meal -> String.join(" ", meal.get("mealSlot").stringValue(), meal.get("status").stringValue(),
                        meal.get("dishName").stringValue()))
                .toList();
    }

    private List<String> lunches() throws Exception {
        return home().at("/schedule/days").valueStream()
                .flatMap(day -> day.get("meals").valueStream())
                .filter(meal -> meal.get("mealSlot").stringValue().equals("LUNCH"))
                .map(meal -> meal.get("dishName").stringValue())
                .toList();
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mockMvc.perform(request
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }
}
