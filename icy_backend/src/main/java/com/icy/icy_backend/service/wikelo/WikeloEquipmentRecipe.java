package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Source quantities remain textual so units and non-numeric conditions are not lost.
 * {@code reputation} est le rang exigé pour accepter le contrat, {@code reputationGain} la réputation Wikelo
 * qu'il rapporte ; absent quand la source n'en annonce pas.
 */
public record WikeloEquipmentRecipe(String id, String name, String reputation, String sourceUrl,
                                   String sourceVersion, List<Ingredient> ingredients, List<Reward> rewards,
                                   @JsonInclude(JsonInclude.Include.NON_NULL) Integer reputationGain) {
    @JsonCreator public WikeloEquipmentRecipe {}
    public WikeloEquipmentRecipe(String id, String name, String reputation, String sourceUrl, String sourceVersion,
                                 List<Ingredient> ingredients, List<Reward> rewards) {
        this(id, name, reputation, sourceUrl, sourceVersion, ingredients, rewards, null);
    }

    /**
     * {@code uuid} est l'identifiant de l'objet dans l'API, {@code craft} sa fabrication quand le contrat
     * fournit le plan de cet ingrédient. {@code imageUrl} n'est jamais stocké : il est lu dans le catalogue.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Ingredient(String name, String quantity, String uuid, Craft craft, String imageUrl) {
        @JsonCreator public Ingredient {}
        public Ingredient(String name, String quantity) { this(name, quantity, null, null, null); }
    }
    public record Reward(String name, String quantity) {}

    /** Fabrication d'un ingrédient : chaque emplacement se remplit avec un seul de ses matériaux. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Craft(Integer craftSeconds, List<Slot> slots) {}
    public record Slot(String name, List<Material> options) {}
    /** {@code kind} vaut {@code resource} (quantité en SCU) ou {@code item} (quantité en unités). */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Material(String uuid, String kind, String name, String quantity, Integer minQuality, String imageUrl) {}
}
