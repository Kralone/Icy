package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import java.util.ArrayList;
import java.util.List;

/** Imports released, deterministic contracts from the versioned Wiki game-data API. */
@Service
public class WikeloEquipmentRecipeScraper {
    private static final Logger logger = LoggerFactory.getLogger(WikeloEquipmentRecipeScraper.class);
    private final WikeloMissionScraper missions;

    public WikeloEquipmentRecipeScraper(WikeloMissionScraper missions) { this.missions = missions; }

    public List<WikeloEquipmentRecipe> scrape() {
        List<WikeloEquipmentRecipe> result = new ArrayList<>();
        for (JsonNode mission : missions.scrape()) {
            WikeloEquipmentRecipe recipe = parseMission(mission);
            if (recipe != null) result.add(recipe);
        }
        if (result.isEmpty()) throw new IllegalStateException("Aucune recette Wikelo complète; données publiées conservées");
        return List.copyOf(result);
    }

    WikeloEquipmentRecipe parseMission(JsonNode mission) {
        if (!released(mission) || !"Wikelo Emporium".equals(mission.path("faction").path("name").asText())) return null;
        // Multiple reward groups represent alternatives; never present their union as a guaranteed set.
        JsonNode groups = mission.path("reward_groups");
        if (!groups.isArray() || groups.size() != 1) return null;
        // The API leaves weight null for unweighted groups. Only an explicit
        // nonpositive weight disables this single group; no alternative is merged.
        JsonNode weight = groups.get(0).path("weight");
        if (!weight.isMissingNode() && !weight.isNull()) {
            if (!weight.isNumber()) throw new IllegalStateException("Pondération de récompense invalide");
            if (weight.asDouble() <= 0) return null;
        }
        JsonNode orders = mission.path("hauling_orders"), rewards = groups.get(0).path("items");
        if (!orders.isArray() || orders.isEmpty() || !rewards.isArray() || rewards.isEmpty()) return null;
        var ingredients = new ArrayList<WikeloEquipmentRecipe.Ingredient>();
        for (JsonNode order : orders) {
            if (order.path("items").size() > 0 || order.path("or_options").size() > 0) return null; // Alternative item pools require a richer contract.
            boolean scu = !order.path("max_scu").isNull() && order.has("max_scu");
            ingredients.add(new WikeloEquipmentRecipe.Ingredient(required(order, "name"),
                    amount(order, scu ? "min_scu" : "min_amount", scu ? "max_scu" : "max_amount") + (scu ? " SCU" : ""),
                    blankToNull(order.path("uuid").asText("")), craft(order), null));
        }
        var items = new ArrayList<WikeloEquipmentRecipe.Reward>();
        for (JsonNode reward : rewards) {
            String amount = required(reward, "amount");
            if (!reward.path("amount").isNumber() || reward.path("amount").asDouble() <= 0)
                throw new IllegalStateException("Quantité de récompense absente");
            items.add(new WikeloEquipmentRecipe.Reward(required(reward, "name"), amount));
        }
        return new WikeloEquipmentRecipe(required(mission, "uuid"), required(mission, "title"), requiredStanding(mission),
                required(mission, "web_url"), WikeloMissionScraper.version(mission), ingredients, items,
                reputationGain(mission));
    }

    /** Rang exigé : {@code min_standing}, sinon le rang minimal du prérequis de réputation avec son seuil. */
    static String requiredStanding(JsonNode mission) {
        String direct = mission.path("min_standing").asText("").strip();
        if (!direct.isEmpty()) return direct;
        JsonNode standing = mission.path("reputation_prerequisite").path("min_standing");
        String name = standing.path("name").asText("").strip();
        if (name.isEmpty()) return null;
        JsonNode threshold = standing.path("min_reputation");
        return threshold.isIntegralNumber() && threshold.asInt() > 0 ? name + " (" + threshold.asInt() + ")" : name;
    }

    /**
     * Réputation Wikelo rapportée par le contrat. Sans gain annoncé, la valeur reste absente : la source ne dit
     * pas « zéro ». Un gain d'une autre forme (négatif, non entier) est écarté plutôt que arrondi.
     */
    static Integer reputationGain(JsonNode mission) {
        JsonNode gains = mission.path("reputation_gained");
        if (!gains.isArray()) return null;
        long total = 0;
        for (JsonNode gain : gains) {
            if (!"Wikelo".equals(gain.path("scope").asText())) continue;
            JsonNode amount = gain.path("amount");
            if (!amount.isIntegralNumber() || amount.asLong() <= 0 || amount.asLong() > 1_000_000) return null;
            total += amount.asLong();
        }
        return total > 0 && total <= 1_000_000 ? (int) total : null;
    }

    /**
     * Fabrication de l'ingrédient, lue dans le plan rattaché par {@link WikeloMissionScraper}. Chaque groupe
     * du plan devient un emplacement à remplir avec un seul de ses matériaux. Un plan d'une autre forme
     * n'est pas affiché plutôt que d'être simplifié à tort.
     */
    static WikeloEquipmentRecipe.Craft craft(JsonNode order) {
        JsonNode blueprint = order.path("craft_blueprint");
        JsonNode groups = blueprint.path("requirement_groups");
        if (!blueprint.isObject()) return null;
        var slots = new ArrayList<WikeloEquipmentRecipe.Slot>();
        if (groups.isArray()) for (JsonNode group : groups) {
            JsonNode children = group.path("children");
            String name = group.path("name").asText("").strip();
            if (group.path("required_count").asInt(0) != 1 || !children.isArray() || children.isEmpty() || name.isBlank())
                return unsupported(order);
            var options = new ArrayList<WikeloEquipmentRecipe.Material>();
            for (JsonNode child : children) {
                String kind = child.path("kind").asText("");
                JsonNode quantity = child.path("resource".equals(kind) ? "quantity_scu" : "quantity");
                String material = child.path("name").asText("").strip();
                if (!("resource".equals(kind) || "item".equals(kind)) || material.isBlank()
                        || !quantity.isNumber() || quantity.asDouble() <= 0) return unsupported(order);
                int quality = child.path("min_quality").asInt(0);
                options.add(new WikeloEquipmentRecipe.Material(blankToNull(child.path("uuid").asText("")), kind, material,
                        quantity.asText() + ("resource".equals(kind) ? " SCU" : ""), quality > 0 ? quality : null, null));
            }
            slots.add(new WikeloEquipmentRecipe.Slot(name, List.copyOf(options)));
        }
        if (slots.isEmpty()) return unsupported(order);
        JsonNode seconds = blueprint.path("craft_time_seconds");
        return new WikeloEquipmentRecipe.Craft(seconds.isNumber() && seconds.asInt() > 0 ? seconds.asInt() : null,
                List.copyOf(slots));
    }

    private static WikeloEquipmentRecipe.Craft unsupported(JsonNode order) {
        logger.warn("Plan de fabrication Wikelo non pris en charge pour {} : recette non affichée",
                order.path("name").asText());
        return null;
    }

    private static String blankToNull(String value) { return value == null || value.isBlank() ? null : value; }

    private boolean released(JsonNode node) {
        return node.path("released").asBoolean(false) && !node.path("not_for_release").asBoolean()
                && !node.path("work_in_progress").asBoolean();
    }
    private String amount(JsonNode node, String minKey, String maxKey) {
        JsonNode max = node.path(maxKey), min = node.path(minKey);
        if (!max.isNumber() || max.asDouble() <= 0) throw new IllegalStateException("Quantité d’ingrédient absente");
        if (min.isNumber() && min.asDouble() != max.asDouble()) return min.asText() + "–" + max.asText();
        return max.asText();
    }
    private String required(JsonNode node, String field) {
        String value = node.path(field).asText("").strip();
        if (value.isBlank()) throw new IllegalStateException("Champ de contrat Wikelo absent : " + field);
        return value;
    }
}
