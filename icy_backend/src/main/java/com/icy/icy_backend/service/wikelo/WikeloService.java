package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.db.entity.utils.WikeloShip;
import com.icy.icy_backend.db.repository.utils.WikeloShipRepository;
import com.icy.icy_backend.service.common.MessageService;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

@Service
public class WikeloService {
    private final WikeloShipRepository repository;
    private final WikeloShipRecipeScraper scraper;
    private final MessageService messageService;
    private final WikeloEquipmentRecipeStore recipes;
    private final WikeloShipLoadouts loadouts;
    private final WikeloCatalogImages images;

    public WikeloService(WikeloShipRepository repository, WikeloShipRecipeScraper scraper,
                         MessageService messageService, WikeloEquipmentRecipeStore recipes,
                         WikeloShipLoadouts loadouts, WikeloCatalogImages images) {
        this.repository = repository;
        this.scraper = scraper;
        this.messageService = messageService;
        this.recipes = recipes;
        this.loadouts = loadouts;
        this.images = images;
    }

    /**
     * Offre publiée, complétée à la lecture : {@code ingredients} détaille le coût (image, fabrication des
     * méta-matériaux) quand la recette du contrat est publiée pour la même version, {@code equipment} décrit
     * l'équipement monté d'après la fiche du vaisseau, si elle est de la même version. Les deux sont absents quand
     * la source ne les donne pas.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ShipOffer(@JsonUnwrapped WikeloShip ship, List<WikeloEquipmentRecipe.Ingredient> ingredients,
                            List<WikeloShipLoadouts.Item> equipment, Integer reputationGain) {}

    @Transactional(readOnly = true)
    public ResponseEntity<MessageResponse<List<ShipOffer>>> getShips() {
        return messageService.buildResponse("wikelo.ships.found", offers(repository.findAllByOrderByShipNameAsc()));
    }

    List<ShipOffer> offers(List<WikeloShip> ships) {
        Map<String, WikeloEquipmentRecipe> byMission = new HashMap<>();
        for (WikeloEquipmentRecipe recipe : recipes.published()) byMission.put(recipe.id(), recipe);
        var rewardUuids = new HashSet<String>();
        var imageIds = new HashSet<String>();
        Map<WikeloShip, List<WikeloEquipmentRecipe.Ingredient>> costs = new java.util.IdentityHashMap<>();
        Map<WikeloShip, Integer> reputationGains = new java.util.IdentityHashMap<>();
        for (WikeloShip ship : ships) {
            if (ship.getRewardUuid() != null) rewardUuids.add(ship.getRewardUuid());
            WikeloEquipmentRecipe recipe = byMission.get(ship.getMissionId());
            // Une recette d'une autre version que l'offre ne la décrit plus : le coût publié fait foi.
            if (recipe == null || recipe.sourceVersion() == null
                    || !recipe.sourceVersion().equals(ship.getSourceVersion())) continue;
            if (recipe.reputationGain() != null) reputationGains.put(ship, recipe.reputationGain());
            if (recipe.ingredients() == null || recipe.ingredients().isEmpty()) continue;
            costs.put(ship, recipe.ingredients());
            for (var ingredient : recipe.ingredients()) {
                imageIds.add(ingredient.uuid());
                if (ingredient.craft() != null)
                    for (var slot : ingredient.craft().slots())
                        for (var material : slot.options()) imageIds.add(material.uuid());
            }
        }
        Map<String, WikeloShipLoadouts.Loadout> equipment = loadouts.forVehicles(rewardUuids);
        for (var loadout : equipment.values()) for (var item : loadout.items()) imageIds.add(item.uuid());
        imageIds.remove(null);
        Map<String, String> imageUrls = images.byExternalId(imageIds);

        var offers = new ArrayList<ShipOffer>(ships.size());
        for (WikeloShip ship : ships) {
            WikeloShipLoadouts.Loadout loadout = equipment.get(ship.getRewardUuid());
            // Une fiche synchronisée dans une autre version que l'offre ne la décrit pas : l'équipement publié fait foi.
            List<WikeloShipLoadouts.Item> items = loadout != null && loadout.sourceVersion() != null
                    && loadout.sourceVersion().equals(ship.getSourceVersion()) ? loadout.items() : null;
            offers.add(new ShipOffer(ship, withImages(costs.get(ship), imageUrls),
                    items == null || items.isEmpty() ? null
                            : items.stream().map(item -> item.withImage(image(imageUrls, item.uuid()))).toList(),
                    reputationGains.get(ship)));
        }
        return offers;
    }

    private static List<WikeloEquipmentRecipe.Ingredient> withImages(List<WikeloEquipmentRecipe.Ingredient> ingredients,
                                                                     Map<String, String> imageUrls) {
        if (ingredients == null) return null;
        return ingredients.stream().map(ingredient -> {
            WikeloEquipmentRecipe.Craft craft = ingredient.craft();
            if (craft != null) craft = new WikeloEquipmentRecipe.Craft(craft.craftSeconds(), craft.slots().stream()
                    .map(slot -> new WikeloEquipmentRecipe.Slot(slot.name(), slot.options().stream()
                            .map(material -> new WikeloEquipmentRecipe.Material(material.uuid(), material.kind(),
                                    material.name(), material.quantity(), material.minQuality(),
                                    image(imageUrls, material.uuid()))).toList())).toList());
            return new WikeloEquipmentRecipe.Ingredient(ingredient.name(), ingredient.quantity(), ingredient.uuid(),
                    craft, image(imageUrls, ingredient.uuid()));
        }).toList();
    }

    /** Les recettes publiées avant l'ajout des identifiants n'en ont pas : aucune image n'est alors cherchée. */
    private static String image(Map<String, String> imageUrls, String uuid) {
        return uuid == null ? null : imageUrls.get(uuid);
    }

    @Transactional
    public ResponseEntity<MessageResponse<List<WikeloShip>>> rescrapeShips() {
        List<WikeloShip> ships = publishScrapedShips(scrapeShips());
        return messageService.buildResponse("wikelo.ships.scraped", ships, ships.size());
    }

    @Transactional
    public List<WikeloShip> publishScrapedShips(List<WikeloShip> ships) {
        validate(ships);
        repository.deleteAllInBatch();
        List<WikeloShip> saved = repository.saveAll(ships);
        saved.sort(Comparator.comparing(WikeloShip::getShipName, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(WikeloShip::getMissionId));
        return saved;
    }

    public List<WikeloShip> scrapeShips() { return scraper.scrape(); }

    static void validate(List<WikeloShip> ships) {
        if (ships == null || ships.isEmpty())
            throw new IllegalStateException("Aucune offre Wikelo API ; les données publiées sont conservées.");
        var identities = new HashSet<String>();
        for (WikeloShip ship : ships) {
            if (ship == null || blank(ship.getShipName()) || blank(ship.getCostText())
                    || blank(ship.getMissionId()) || blank(ship.getRewardUuid()) || blank(ship.getSourceVersion())
                    || blank(ship.getSourceUrl()) || ship.getScrapedAt() == null
                    || !identities.add(ship.getMissionId() + ":" + ship.getRewardUuid()))
                throw new IllegalStateException("Offres Wikelo API incomplètes ou dupliquées ; publication conservée.");
        }
    }

    private static boolean blank(String value) { return value == null || value.isBlank(); }
}
