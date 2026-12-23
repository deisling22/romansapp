package de.roman.speiseplan.starter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class StarterPlanControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void offersEveryDishOnceAndEnoughForEachDiet() throws Exception {
        assertThat(poolNames(tags -> true)).hasSizeGreaterThan(60).doesNotHaveDuplicates();
        assertThat(poolNames(StarterPlanControllerTest::isVegan)).hasSizeGreaterThanOrEqualTo(7);
        assertThat(poolNames(StarterPlanControllerTest::isMeatless)).hasSizeGreaterThanOrEqualTo(20);
        assertThat(getJson("/api/starter-plans").get("dishes").valueStream()
                        .filter(dish -> strings(dish.get("tags")).contains("eiweißreich")))
                .hasSizeGreaterThanOrEqualTo(14)
                .allSatisfy(dish -> assertThat(dish.get("protein").asInt()).isGreaterThanOrEqualTo(30));
    }

    @Test
    void theSetupBecomesTheOnlyActivePlanAndIsReadyForShopping() throws Exception {
        send(put("/api/taste"), "{\"likedTags\":[\"familie\",\"suppe\"]}", HttpStatus.OK);
        List<Long> dishIds = getJson("/api/starter-plans").get("dishes").valueStream()
                .filter(dish -> isVegan(strings(dish.get("tags"))))
                .map(dish -> dish.get("id").asLong())
                .limit(7)
                .toList();

        JsonNode home = send(post("/api/starter-plans"), body("Mein Start", dishIds), HttpStatus.CREATED);

        // Another test may already have cooked today, then the plan starts tomorrow
        List<JsonNode> meals = home.get("schedule").get("days").valueStream()
                .map(day -> day.get("meals").get(0))
                .filter(meal -> meal.get("status").stringValue().equals("PLANNED"))
                .toList();
        assertThat(meals).hasSizeGreaterThanOrEqualTo(6);
        assertThat(meals).extracting(meal -> meal.get("dishId").asLong())
                .containsExactlyElementsOf(dishIds.subList(0, meals.size()));
        int shoppingDays = home.get("schedule").get("shoppingWindowDays").asInt();
        assertThat(meals).filteredOn(meal -> meal.get("dayOffset").asInt() < shoppingDays).isNotEmpty().allSatisfy(
                meal -> assertThat(meal.get("ingredientStatus").stringValue()).isIn("AVAILABLE", "ON_LIST"));
        JsonNode kit = getJson("/api/starter-plans");
        assertThat(strings(kit.get("activePlanNames"))).containsExactly("Mein Start");
        assertThat(kit.get("householdSize").asInt()).isEqualTo(3);
        assertThat(strings(getJson("/api/taste").get("likedTags"))).containsExactly("schnell", "suppe", "vegan");
    }

    @Test
    void theDietAppliesToEverySuggestion() throws Exception {
        assertSuggestions("[\"vegan\"]", StarterPlanControllerTest::isVegan);
        assertSuggestions("[\"vegetarisch\",\"fisch\"]", tags -> isMeatless(tags)
                || tags.contains("fisch") && !tags.contains("fleisch"));
    }

    @Test
    void rejectsAnEmptyOrUnknownSelection() throws Exception {
        send(post("/api/starter-plans"), body("Leer", List.of()), HttpStatus.BAD_REQUEST);
        send(post("/api/starter-plans"), body("Unbekannt", List.of(999999L)), HttpStatus.NOT_FOUND);
    }

    private void assertSuggestions(String likedTags, Predicate<List<String>> fits) throws Exception {
        send(put("/api/taste"), "{\"likedTags\":" + likedTags + "}", HttpStatus.OK);
        // Own dishes without any tag stay available for every diet
        List<String> allowed = names(getJson("/api/dishes"), tags -> tags.isEmpty() || fits.test(tags));
        long entryId = getJson("/api/schedule").at("/days/0/meals/0/planEntryId").asLong();
        assertThat(names(getJson("/api/recommendations").get("dishes"))).isNotEmpty().isSubsetOf(allowed);
        assertThat(names(getJson("/api/plan-entries/" + entryId + "/replacement-suggestions")))
                .isNotEmpty().doesNotHaveDuplicates().isSubsetOf(allowed);
    }

    private static String body(String name, List<Long> dishIds) {
        return "{\"name\":\"" + name + "\",\"dishIds\":" + dishIds + ",\"householdSize\":3,"
                + "\"likedTags\":[\"schnell\",\"vegan\",\"unbekannt\"],\"shoppingList\":true}";
    }

    private List<String> poolNames(Predicate<List<String>> fits) throws Exception {
        return names(getJson("/api/starter-plans").get("dishes"), fits);
    }

    private JsonNode getJson(String url) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get(url))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode send(MockHttpServletRequestBuilder request, String body, HttpStatus expected) throws Exception {
        return objectMapper.readTree(mockMvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expected.value()))
                .andReturn().getResponse().getContentAsString());
    }

    private static boolean isVegan(List<String> tags) {
        return tags.contains("vegan");
    }

    private static boolean isMeatless(List<String> tags) {
        return isVegan(tags) || tags.contains("vegetarisch");
    }

    private static List<String> names(JsonNode dishes) {
        return dishes.valueStream().map(dish -> dish.get("name").stringValue()).toList();
    }

    private static List<String> names(JsonNode dishes, Predicate<List<String>> fits) {
        return dishes.valueStream()
                .filter(dish -> fits.test(strings(dish.get("tags"))))
                .map(dish -> dish.get("name").stringValue())
                .toList();
    }

    private static List<String> strings(JsonNode values) {
        return values.valueStream().map(JsonNode::stringValue).toList();
    }
}
