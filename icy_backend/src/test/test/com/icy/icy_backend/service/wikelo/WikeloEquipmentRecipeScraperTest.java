package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class WikeloEquipmentRecipeScraperTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final WikeloEquipmentRecipeScraper scraper = new WikeloEquipmentRecipeScraper(new WikeloMissionScraper(mapper, new com.icy.icy_backend.config.CatalogSyncProperties()));
    private ObjectNode ana() throws Exception {
        try (var input = getClass().getResourceAsStream("/wikelo/ana-mission.json")) {
            return (ObjectNode) mapper.readTree(input).path("data");
        }
    }
    @Test void importsCompleteVersionedAnaSet() throws Exception {
        var recipe = scraper.parseMission(ana());
        assertEquals(5, recipe.ingredients().size());
        assertEquals("Carinite (Pure)", recipe.ingredients().get(0).name());
        assertEquals("1", recipe.ingredients().get(0).quantity());
        assertEquals(4, recipe.rewards().size());
        assertEquals("Ana Arms Endro", recipe.rewards().get(0).name());
        assertEquals("4.10.0-LIVE.12519617", recipe.sourceVersion());
    }
    @Test void doesNotPublishUnreleasedOrRandomRewards() throws Exception {
        var mission = ana(); mission.put("released", false);
        assertNull(scraper.parseMission(mission));
        mission = ana(); mission.withArray("reward_groups").add(mission.path("reward_groups").get(0).deepCopy());
        assertNull(scraper.parseMission(mission));
    }
    @Test void rejectsMissingQuantityAndAlternativeIngredientPools() throws Exception {
        var mission = ana(); ((ObjectNode)mission.path("hauling_orders").get(0)).putNull("max_amount");
        assertThrows(IllegalStateException.class, () -> scraper.parseMission(mission));
        var alternative = ana(); ((ObjectNode)alternative.path("hauling_orders").get(0)).putArray("or_options").addArray().add("choice");
        assertNull(scraper.parseMission(alternative));
    }

    @Test void importsReleasedUnweightedYormandiContractFromSource() throws Exception {
        try (var input = getClass().getResourceAsStream("/wikelo/yormandi-mission.json")) {
            var recipe = scraper.parseMission(mapper.readTree(input).path("data"));
            assertNotNull(recipe);
            assertEquals("Yormandi Gun", recipe.name());
            assertEquals("Fresnel \"Yormandi\" Energy LMG", recipe.rewards().get(0).name());
            assertEquals(java.util.List.of("6", "3", "1"), recipe.ingredients().stream().map(WikeloEquipmentRecipe.Ingredient::quantity).toList());
        }
    }
    @Test void keepsCompleteUnweightedKopionBundleIncludingAmmunition() throws Exception {
        try (var input = getClass().getResourceAsStream("/wikelo/kopion-skull-mission.json")) {
            var recipe = scraper.parseMission(mapper.readTree(input).path("data"));
            assertNotNull(recipe);
            assertEquals(5, recipe.ingredients().size());
            assertEquals(2, recipe.rewards().size());
            assertEquals("20", recipe.rewards().get(1).quantity());
        }
    }
    @Test void distinguishesUnspecifiedWeightFromDisabledAndMalformedWeight() throws Exception {
        var missing = ana(); ((ObjectNode)missing.path("reward_groups").get(0)).remove("weight");
        assertNotNull(scraper.parseMission(missing));
        var disabled = ana(); ((ObjectNode)disabled.path("reward_groups").get(0)).put("weight", 0);
        assertNull(scraper.parseMission(disabled));
        var malformed = ana(); ((ObjectNode)malformed.path("reward_groups").get(0)).put("weight", "invalid");
        assertThrows(IllegalStateException.class, () -> scraper.parseMission(malformed));
        missing.withArray("reward_groups").add(missing.path("reward_groups").get(0).deepCopy());
        assertNull(scraper.parseMission(missing));
    }

    private ObjectNode ironcladWithBlueprints() throws Exception {
        try (var mission = getClass().getResourceAsStream("/wikelo/ironclad-assault-mission-5.0.json");
             var blueprints = getClass().getResourceAsStream("/wikelo/metamaterial-blueprints-5.0.json")) {
            var data = (ObjectNode) mapper.readTree(mission).path("data");
            for (var blueprint : mapper.readTree(blueprints))
                for (var order : data.path("hauling_orders"))
                    if (order.path("uuid").asText().equals(blueprint.path("output_item_uuid").asText()))
                        ((ObjectNode) order).set("craft_blueprint", blueprint);
            return data;
        }
    }

    @Test void importsMetamaterialCraftsWithQualityAndAlternatives() throws Exception {
        var recipe = scraper.parseMission(ironcladWithBlueprints());
        assertEquals(java.util.List.of("12", "7", "10"), recipe.ingredients().stream().map(WikeloEquipmentRecipe.Ingredient::quantity).toList());
        var first = recipe.ingredients().get(0);
        assertEquals("Metamaterial Test #152", first.name());
        assertEquals("8fbead8a-4e5b-4d63-bb80-442151e29094", first.uuid());
        assertEquals(70, first.craft().craftSeconds());
        assertEquals(java.util.List.of("Substrate", "Lattice", "Filament Coating"),
                first.craft().slots().stream().map(WikeloEquipmentRecipe.Slot::name).toList());
        var titanium = first.craft().slots().get(0).options().get(0);
        assertEquals("Titanium", titanium.name());
        assertEquals("6 SCU", titanium.quantity());
        assertEquals(700, titanium.minQuality());
        assertEquals("resource", titanium.kind());
        var eye = first.craft().slots().get(2).options().get(0);
        assertEquals("4", eye.quantity());
        assertNull(eye.minQuality());
        // Le groupe « Lattice » du #188 se remplit avec l'un ou l'autre matériau : les deux restent des options.
        var lattice = recipe.ingredients().get(2).craft().slots().get(1);
        assertEquals(java.util.List.of("Elespo", "Valakkar Fang (Apex)"),
                lattice.options().stream().map(WikeloEquipmentRecipe.Material::name).toList());
        assertEquals(java.util.List.of("4 SCU", "4"),
                lattice.options().stream().map(WikeloEquipmentRecipe.Material::quantity).toList());
    }

    @Test void readsTheReputationGainedAndTheRequiredStanding() throws Exception {
        var mission = ironcladWithBlueprints();
        var recipe = scraper.parseMission(mission);
        assertEquals(500, recipe.reputationGain());
        assertNull(recipe.reputation());
        assertTrue(mapper.writeValueAsString(recipe).contains("\"reputationGain\":500"));

        // Sans gain annoncé, rien n'est affirmé : ni zéro, ni valeur d'un autre barème.
        mission.putNull("reputation_gained");
        var silent = scraper.parseMission(mission);
        assertNull(silent.reputationGain());
        assertFalse(mapper.writeValueAsString(silent).contains("reputationGain"));
        ((ObjectNode) mission.putArray("reputation_gained").addObject()).put("scope", "Other").put("amount", 40);
        assertNull(scraper.parseMission(mission).reputationGain());
        ((ObjectNode) mission.withArray("reputation_gained").addObject()).put("scope", "Wikelo").put("amount", -5);
        assertNull(scraper.parseMission(mission).reputationGain());

        var standing = mission.putObject("reputation_prerequisite").putObject("min_standing");
        standing.put("name", "Very Good Customer").put("min_reputation", 340);
        assertEquals("Very Good Customer (340)", scraper.parseMission(mission).reputation());
        mission.put("min_standing", "None");
        assertEquals("None", scraper.parseMission(mission).reputation());
    }

    @Test void recipesPublishedBeforeTheReputationGainStillDecode() throws Exception {
        var legacy = mapper.readValue("""
                {"id":"a","name":"Ana","reputation":null,"sourceUrl":"https://example.org","sourceVersion":"4.10",
                 "ingredients":[{"name":"Carinite","quantity":"2"}],"rewards":[{"name":"Ana","quantity":"1"}]}
                """, WikeloEquipmentRecipe.class);
        assertNull(legacy.reputationGain());
        assertEquals("Carinite", legacy.ingredients().get(0).name());
    }

    @Test void doesNotSimplifyAnUnsupportedBlueprintShape() throws Exception {
        var mission = ironcladWithBlueprints();
        ((ObjectNode) mission.path("hauling_orders").get(2).path("craft_blueprint").path("requirement_groups").get(1))
                .put("required_count", 2);
        var recipe = scraper.parseMission(mission);
        assertNotNull(recipe.ingredients().get(0).craft());
        assertNull(recipe.ingredients().get(2).craft());
        assertEquals("10", recipe.ingredients().get(2).quantity());
    }

    @Test void craftSurvivesStorageAndLegacyIngredientsStillDecode() throws Exception {
        var recipe = scraper.parseMission(ironcladWithBlueprints());
        var json = mapper.writeValueAsString(recipe);
        assertFalse(json.contains("imageUrl"));
        assertEquals(recipe, mapper.readValue(json, WikeloEquipmentRecipe.class));
        var legacy = mapper.readValue("{\"name\":\"Wikelo Favor\",\"quantity\":\"50\"}", WikeloEquipmentRecipe.Ingredient.class);
        assertEquals(new WikeloEquipmentRecipe.Ingredient("Wikelo Favor", "50"), legacy);
    }
}
