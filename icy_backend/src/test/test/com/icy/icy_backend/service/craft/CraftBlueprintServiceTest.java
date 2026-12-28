package com.icy.icy_backend.service.craft;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.service.craft.CraftBlueprintService.Blueprint;
import com.icy.icy_backend.service.craft.CraftBlueprintService.Catalog;
import com.icy.icy_backend.service.craft.CraftBlueprintService.Effect;
import com.icy.icy_backend.service.craft.CraftBlueprintService.MaterialEntry;
import com.icy.icy_backend.service.craft.CraftBlueprintService.Slot;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Fiches réelles de l'API Star Citizen Wiki (5.0.0-LIVE), réduites aux champs enregistrés. */
class CraftBlueprintServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private Catalog catalog;

    @BeforeEach
    void buildCatalog() throws Exception {
        var builder = new CraftBlueprintService.Builder();
        try (InputStream stream = getClass().getResourceAsStream("/craft/blueprints.json")) {
            for (JsonNode plan : mapper.readTree(stream)) {
                boolean cannon = "Omnisky III Cannon".equals(plan.path("output_name").asText());
                builder.add(plan, cannon ? "Amon & Reese Co." : null, cannon ? "1" : " ",
                        cannon ? "https://images.test/omnisky.webp" : null);
                builder.seen(plan.path("version").asText(), OffsetDateTime.parse("2026-12-28T05:30:00Z"));
            }
        }
        catalog = builder.build(Map.of("fc1ec740-3047-48d8-81f0-396f4c9a90ef",
                new MaterialEntry(77L, "https://images.test/agricium.webp")));
    }

    @Test
    void keepsNamedPlansAndSharesMaterialsBetweenThem() {
        assertThat(catalog.blueprints()).extracting(Blueprint::name)
                .containsExactly("Omnisky III Cannon", "Aztalan Legs", "Testudo Core Purgatory Camo", "Breton");
        assertThat(catalog.gameVersion()).isEqualTo("5.0.0-LIVE.13486822");
        assertThat(catalog.updatedAt()).isEqualTo(OffsetDateTime.parse("2026-12-28T05:30:00Z"));
        // Aslarite sert à deux plans mais n'apparaît qu'une fois.
        assertThat(catalog.materials()).filteredOn(material -> "Aslarite".equals(material.name())).hasSize(1);
        var agricium = catalog.materials().getFirst();
        assertThat(agricium.name()).isEqualTo("Agricium");
        assertThat(agricium.kind()).isEqualTo("resource");
        assertThat(agricium.id()).isEqualTo("fc1ec740-3047-48d8-81f0-396f4c9a90ef");
        assertThat(agricium.catalogEntryId()).isEqualTo(77L);
        assertThat(agricium.imageUrl()).isEqualTo("https://images.test/agricium.webp");
    }

    @Test
    void attachesGiverAndSystemsFromTheMissionList() throws Exception {
        String cited = "24ac3c24-ed16-43f5-bb1c-626f0261fcb5";
        Map<String, CraftBlueprintService.MissionOrigin> origins = new java.util.HashMap<>();
        CraftBlueprintService.Builder.origin(mapper.readTree("""
                {"uuid": "9e21b3ba-2cd0-43c1-bcb7-3c9a6c20f0e1", "mission_giver": "Foxwell Enforcement",
                 "star_systems": ["Stanton", "Pyro", "Stanton"], "variant_uuids": ["%s"]}
                """.formatted(cited)), origins);
        // Donneur resté à l'état de jeton du jeu et aucun système : rien à afficher.
        CraftBlueprintService.Builder.origin(mapper.readTree("""
                {"uuid": "091ffb61-7733-4ebe-8cef-66ec15de2320", "mission_giver": "~mission(Contractor|SalvageContractorFrom)",
                 "star_systems": [], "variant_uuids": []}
                """), origins);
        assertThat(origins.get("091ffb61-7733-4ebe-8cef-66ec15de2320"))
                .isEqualTo(new CraftBlueprintService.MissionOrigin(null, List.of()));

        var builder = new CraftBlueprintService.Builder(origins);
        try (InputStream stream = getClass().getResourceAsStream("/craft/blueprints.json")) {
            for (JsonNode plan : mapper.readTree(stream)) builder.add(plan, null, null, null);
        }
        var mission = builder.build(Map.of()).missions().getFirst();

        // Le plan cite une variante de la mission : elle hérite du donneur et des systèmes de la mission.
        assertThat(mission.title()).isEqualTo("Tactical Strike Group Needed");
        assertThat(mission.giver()).isEqualTo("Foxwell Enforcement");
        assertThat(mission.systems()).containsExactly("Stanton", "Pyro");
        // Sans liste de missions importée, la mission reste citée sans donneur ni système.
        assertThat(catalog.missions().getFirst().giver()).isNull();
        assertThat(catalog.missions().getFirst().systems()).isNull();
    }

    @Test
    void ignoresPlaceholderPlans() throws Exception {
        var builder = new CraftBlueprintService.Builder();
        builder.add(mapper.readTree("""
                {"uuid": "11111111-2222-3333-4444-555555555555", "output_name": "<= PLACEHOLDER =>",
                 "output": {"type": "Cooler"}, "craft_time_seconds": 1140}
                """), null, null, null);

        assertThat(builder.build(Map.of()).blueprints()).isEmpty();
    }

    @Test
    void projectsQuantitiesEffectsAndGuaranteedMission() {
        Blueprint cannon = catalog.blueprints().getFirst();
        assertThat(cannon.type()).isEqualTo("WeaponGun");
        assertThat(cannon.manufacturer()).isEqualTo("Amon & Reese Co.");
        assertThat(cannon.imageUrl()).isEqualTo("https://images.test/omnisky.webp");
        assertThat(cannon.craftSeconds()).isEqualTo(540);
        assertThat(cannon.knownByDefault()).isFalse();
        assertThat(cannon.slots()).extracting(Slot::name).containsExactly("Frame", "Emitter", "Aperture Iris");

        Slot frame = cannon.slots().getFirst();
        assertThat(catalog.materials().get(frame.material()).name()).isEqualTo("Agricium");
        assertThat(frame.scu()).isEqualTo(0.36);
        assertThat(frame.quantity()).isNull();
        assertThat(frame.minQuality()).isEqualTo(1);
        Effect integrity = catalog.effects().get(frame.effects().getFirst());
        assertThat(integrity.label()).isEqualTo("Integrity");
        assertThat(integrity.better()).isEqualTo("higher");
        assertThat(integrity.curve()).containsExactly(List.of(0d, 1000d, 0.9, 1.1));

        Slot emitter = cannon.slots().get(1);
        assertThat(catalog.materials().get(emitter.material()).kind()).isEqualTo("item");
        assertThat(emitter.quantity()).isEqualTo(7);
        assertThat(emitter.scu()).isNull();
        // Les deux pièces qui agissent sur la même statistique partagent la même définition d'effet.
        assertThat(emitter.effects()).isEqualTo(cannon.slots().get(2).effects());

        assertThat(cannon.dismantle()).singleElement()
                .satisfies(part -> {
                    assertThat(part.material()).isEqualTo("Agricium");
                    assertThat(part.scu()).isEqualTo(0.18);
                });
        assertThat(cannon.sources()).singleElement().satisfies(source -> {
            assertThat(catalog.missions().get(source.mission()).title()).isEqualTo("Tactical Strike Group Needed");
            assertThat(catalog.missions().get(source.mission()).scope()).isEqualTo("Assassination");
            assertThat(source.chance()).isEqualTo(1d);
        });
    }

    @Test
    void marksChoiceGroupsAndIgnoresEffectsWithoutValue() {
        Blueprint legs = catalog.blueprints().get(1);
        assertThat(legs.slots()).hasSize(3).allSatisfy(slot -> {
            assertThat(slot.choiceKey()).isEqualTo("ASPECTS");
            assertThat(slot.choiceRequired()).isEqualTo(2);
        });
        assertThat(legs.slots()).extracting(Slot::selected).containsExactly(null, null, false);
        // « Panel Covering » porte un modificateur sans valeur : rien n'est affirmé sur son effet.
        assertThat(legs.slots().get(2).effects()).isEmpty();
        assertThat(legs.sources()).isEmpty();
    }

    @Test
    void readsSegmentedCurvesAndDropsConstantModifiers() {
        Blueprint breton = catalog.blueprints().get(3);
        Effect integrity = catalog.effects().get(breton.slots().getFirst().effects().getFirst());
        assertThat(integrity.curve()).containsExactly(List.of(0d, 500d, 0.8, 1d), List.of(501d, 1000d, 1d, 1.2));

        // « Power Pips » vaut 1 à toute qualité, la qualité n'y change donc rien.
        assertThat(breton.subType()).isEqualTo("Power");
        assertThat(breton.slots()).flatExtracting(Slot::effects)
                .extracting(index -> catalog.effects().get(index).key())
                .doesNotContain("itemresource_powergeneration")
                .isNotEmpty();
    }

    @Test
    void serialisesWithoutEmptyFields() throws Exception {
        JsonNode json = mapper.findAndRegisterModules().valueToTree(catalog);
        JsonNode legs = json.path("blueprints").get(1);
        assertThat(legs.has("manufacturer")).isFalse();
        assertThat(legs.has("imageUrl")).isFalse();
        assertThat(legs.path("slots").get(0).has("selected")).isFalse();
        assertThat(legs.path("slots").get(2).path("selected").asBoolean(true)).isFalse();
        assertThat(json.path("blueprints").get(0).path("slots").get(0).has("choiceKey")).isFalse();
    }
}
