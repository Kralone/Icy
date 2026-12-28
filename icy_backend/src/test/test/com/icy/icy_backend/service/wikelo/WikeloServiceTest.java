package com.icy.icy_backend.service.wikelo;

import com.icy.icy_backend.db.entity.utils.WikeloShip;
import com.icy.icy_backend.db.repository.utils.WikeloShipRepository;
import com.icy.icy_backend.service.common.MessageService;
import org.junit.jupiter.api.Test;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class WikeloServiceTest {
    private final WikeloShipRepository repository = mock(WikeloShipRepository.class);
    private final WikeloShipRecipeScraper scraper = mock(WikeloShipRecipeScraper.class);
    private final WikeloEquipmentRecipeStore recipes = mock(WikeloEquipmentRecipeStore.class);
    private final WikeloShipLoadouts loadouts = mock(WikeloShipLoadouts.class);
    private final WikeloCatalogImages images = mock(WikeloCatalogImages.class);
    private final WikeloService service = new WikeloService(repository, scraper, mock(MessageService.class),
            recipes, loadouts, images);

    private WikeloShip offer(String mission) {
        WikeloShip ship = new WikeloShip();
        ship.setShipName("Polaris Wikelo Special");
        ship.setMissionId(mission);
        ship.setRewardUuid("bc4aa5c5-2e9b-40d6-aa95-0757a763efff");
        ship.setCostText("50 × Wikelo Favor");
        ship.setSourceVersion("4.10.1-LIVE.12660092");
        ship.setSourceUrl("https://api.star-citizen.wiki/missions/polaris");
        ship.setScrapedAt(LocalDateTime.now());
        return ship;
    }

    @Test void emptyOrFailedImportNeverDeletesPublishedOffers() {
        when(scraper.scrape()).thenReturn(List.of());
        assertThatThrownBy(service::rescrapeShips).isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(repository);
        when(scraper.scrape()).thenThrow(new IllegalStateException("API HTTP 503"));
        assertThatThrownBy(service::rescrapeShips).hasMessageContaining("503");
        verifyNoInteractions(repository);
    }

    @Test void rejectsLegacyOrDuplicateSnapshotBeforeDeletingPublishedOffers() {
        WikeloShip legacy = offer("contract"); legacy.setSourceVersion(null);
        assertThatThrownBy(() -> service.publishScrapedShips(List.of(legacy)))
                .isInstanceOf(IllegalStateException.class);
        WikeloShip ship = offer("contract");
        assertThatThrownBy(() -> service.publishScrapedShips(List.of(ship, ship)))
                .isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(repository);
    }

    @Test void preservesDifferentContractsForTheSameRewardShip() {
        var ships = List.of(offer("contract-a"), offer("contract-b"));
        when(repository.saveAll(ships)).thenReturn(new ArrayList<>(ships));
        assertThat(service.publishScrapedShips(ships)).hasSize(2);
        var order = inOrder(repository);
        order.verify(repository).deleteAllInBatch();
        order.verify(repository).saveAll(ships);
    }

    private WikeloEquipmentRecipe recipe(String mission, String version) {
        var craft = new WikeloEquipmentRecipe.Craft(70, List.of(new WikeloEquipmentRecipe.Slot("Lattice", List.of(
                new WikeloEquipmentRecipe.Material("elespo", "resource", "Elespo", "4 SCU", null, null),
                new WikeloEquipmentRecipe.Material("fang", "item", "Valakkar Fang (Apex)", "4", null, null)))));
        return new WikeloEquipmentRecipe(mission, "Tiburon? You want?", null, "https://api.star-citizen.wiki/missions/x",
                version, List.of(new WikeloEquipmentRecipe.Ingredient("Metamaterial Test #188", "11", "meta-188", craft, null)),
                List.of(new WikeloEquipmentRecipe.Reward("Tiburon Wikelo War Special", "1")), 250);
    }

    @Test void completesOffersWithCraftsEquipmentAndCatalogImages() {
        WikeloShip ship = offer("contract");
        var cooler = new WikeloShipLoadouts.Item("tempest", "Tempest", 2, "COMPONENT", "Cooler", null, 3, "B",
                "Military", "Aegis Dynamics", null, null, java.util.Map.of("coolantGeneration", 56d), null);
        when(recipes.published()).thenReturn(List.of(recipe("contract", ship.getSourceVersion())));
        when(loadouts.forVehicles(java.util.Set.of(ship.getRewardUuid())))
                .thenReturn(java.util.Map.of(ship.getRewardUuid(),
                        new WikeloShipLoadouts.Loadout(ship.getSourceVersion(), List.of(cooler))));
        when(images.byExternalId(java.util.Set.of("meta-188", "elespo", "fang", "tempest"))).thenReturn(java.util.Map.of(
                "fang", "https://media.example/fang.png", "tempest", "https://media.example/tempest.png"));

        var result = service.offers(List.of(ship)).get(0);

        assertThat(result.ship()).isSameAs(ship);
        var ingredient = result.ingredients().get(0);
        assertThat(ingredient.imageUrl()).isNull();
        assertThat(ingredient.craft().slots().get(0).options()).extracting(WikeloEquipmentRecipe.Material::imageUrl)
                .containsExactly(null, "https://media.example/fang.png");
        assertThat(result.equipment()).extracting(WikeloShipLoadouts.Item::imageUrl)
                .containsExactly("https://media.example/tempest.png");
        assertThat(result.equipment().get(0).quantity()).isEqualTo(2);
        assertThat(result.reputationGain()).isEqualTo(250);
    }

    @Test void keepsThePublishedCostWhenTheRecipeIsMissingOrFromAnotherVersion() {
        WikeloShip ship = offer("contract");
        when(recipes.published()).thenReturn(List.of(recipe("contract", "5.0.0-LIVE.13486822"), recipe("other", ship.getSourceVersion())));
        when(loadouts.forVehicles(any())).thenReturn(java.util.Map.of());
        when(images.byExternalId(any())).thenReturn(java.util.Map.of());

        var result = service.offers(List.of(ship)).get(0);

        assertThat(result.ingredients()).isNull();
        assertThat(result.equipment()).isNull();
        assertThat(result.reputationGain()).isNull();
    }

    @Test void keepsLegacyRecipesWithoutIdentifiersWhenNoImageIsKnown() {
        WikeloShip ship = offer("contract");
        var legacy = new WikeloEquipmentRecipe("contract", "Polaris", null, "https://api.star-citizen.wiki/missions/x",
                ship.getSourceVersion(), List.of(new WikeloEquipmentRecipe.Ingredient("Wikelo Favor", "50")),
                List.of(new WikeloEquipmentRecipe.Reward("Polaris Wikelo Special", "1")));
        var loadout = new WikeloShipLoadouts.Item(null, "Laser amélioré", 1, "WEAPON", "WeaponGun", null, null, null,
                null, null, null, null, null, null);
        when(recipes.published()).thenReturn(List.of(legacy));
        when(loadouts.forVehicles(any())).thenReturn(java.util.Map.of(ship.getRewardUuid(),
                new WikeloShipLoadouts.Loadout(ship.getSourceVersion(), List.of(loadout))));
        // Sans identifiant à chercher, le service d'images rend une table immuable qui refuse les clés nulles.
        when(images.byExternalId(java.util.Set.of())).thenReturn(java.util.Map.of());

        var result = service.offers(List.of(ship)).get(0);

        assertThat(result.ingredients()).containsExactly(new WikeloEquipmentRecipe.Ingredient("Wikelo Favor", "50"));
        assertThat(result.equipment()).containsExactly(loadout);
    }

    @Test void keepsThePublishedEquipmentWhenTheCatalogSheetIsFromAnotherVersion() {
        WikeloShip ship = offer("contract");
        var cooler = new WikeloShipLoadouts.Item("tempest", "Tempest", 2, "COMPONENT", "Cooler", null, 3, "B",
                "Military", "Aegis Dynamics", null, null, null, null);
        when(recipes.published()).thenReturn(List.of());
        when(images.byExternalId(any())).thenReturn(java.util.Map.of());
        for (String version : new String[] {"5.0.0-LIVE.13486822", null}) {
            when(loadouts.forVehicles(any())).thenReturn(java.util.Map.of(ship.getRewardUuid(),
                    new WikeloShipLoadouts.Loadout(version, List.of(cooler))));
            assertThat(service.offers(List.of(ship)).get(0).equipment()).isNull();
        }
    }
}
