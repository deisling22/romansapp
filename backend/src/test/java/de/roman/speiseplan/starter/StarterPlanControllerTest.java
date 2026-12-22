package de.roman.speiseplan.starter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.recommendation.ContentTagResolver;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
class StarterPlanControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DishRepository dishRepository;

    @Test
    void offersDistinctShortPlansWithoutAnyPreference() throws Exception {
        JsonNode starter = starterPlans("");

        assertThat(starter.get("plans").size()).isEqualTo(3);
        Set<Set<String>> dishSets = new HashSet<>();
        for (JsonNode plan : starter.get("plans")) {
            List<String> names = names(plan.get("dishes"));
            assertThat(names).hasSizeBetween(4, 7).doesNotHaveDuplicates();
            dishSets.add(new HashSet<>(names));
        }
        assertThat(dishSets).hasSize(3);
        assertThat(names(starter.get("alternatives"))).hasSize(24).doesNotHaveDuplicates();
    }

    @Test
    void dietsAreNeverMixedWithOtherDishes() throws Exception {
        for (String diet : List.of("vegan", "vegetarisch")) {
            JsonNode starter = starterPlans(diet + ",schnell");
            assertThat(starter.get("plans").size()).isPositive();
            List<JsonNode> dishes = new ArrayList<>();
            starter.get("alternatives").forEach(dishes::add);
            starter.get("plans").forEach(plan -> plan.get("dishes").forEach(dishes::add));
            assertThat(dishes).allSatisfy(dish -> assertThat(ContentTagResolver.splitTags(
                    dishRepository.findById(dish.get("id").asLong()).orElseThrow().getTags()))
                    .containsAnyOf("vegan", diet));
        }
        assertThat(names(starterPlans("vegan").get("alternatives"))).hasSizeGreaterThan(7);
    }

    @Test
    void theSwipedSelectionBecomesTheOnlyActivePlanInItsOrder() throws Exception {
        List<Long> previouslyActive = activePlanIds();
        JsonNode source = starterPlans("familie").get("plans").get(0);
        List<Long> dishIds = new ArrayList<>();
        source.get("dishes").forEach(dish -> dishIds.add(dish.get("id").asLong()));
        Collections.reverse(dishIds);

        String created = mockMvc.perform(post("/api/starter-plans")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Mein Start\",\"sourcePlanId\":" + source.get("sourcePlanId")
                                + ",\"dishIds\":" + dishIds + "}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long planId = objectMapper.readTree(created).get("id").asLong();

        assertThat(activePlanIds()).containsExactly(planId);
        List<Long> storedIds = new ArrayList<>();
        read(mockMvc.perform(get("/api/plans/{id}/dishes", planId)).andReturn().getResponse().getContentAsString())
                .forEach(dish -> storedIds.add(dish.get("id").asLong()));
        assertThat(storedIds).containsExactlyElementsOf(dishIds);
        assertThat(names(starterPlans("").get("activePlanNames"))).containsExactly("Mein Start");

        mockMvc.perform(delete("/api/plans/{id}", planId)).andExpect(status().isNoContent());
        for (Long id : previouslyActive) {
            mockMvc.perform(put("/api/plans/{id}/settings", id)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"active\":true}"))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void rejectsAnEmptyOrUnknownSelection() throws Exception {
        mockMvc.perform(post("/api/starter-plans")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Leer\",\"dishIds\":[]}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/starter-plans")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Unbekannt\",\"dishIds\":[999999]}"))
                .andExpect(status().isNotFound());
    }

    private JsonNode starterPlans(String tags) throws Exception {
        return read(mockMvc.perform(get("/api/starter-plans").param("tags", tags))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private List<Long> activePlanIds() throws Exception {
        List<Long> ids = new ArrayList<>();
        read(mockMvc.perform(get("/api/plans")).andReturn().getResponse().getContentAsString()).forEach(plan -> {
            if (plan.get("active").asBoolean()) {
                ids.add(plan.get("id").asLong());
            }
        });
        return ids;
    }

    private JsonNode read(String json) {
        return objectMapper.readTree(json);
    }

    private static List<String> names(JsonNode items) {
        List<String> names = new ArrayList<>();
        items.forEach(item -> names.add(item.isString() ? item.stringValue() : item.get("name").stringValue()));
        return names;
    }
}
