package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class WikeloShipLoadoutsTest {
    private final ObjectMapper mapper = new ObjectMapper();

    private List<WikeloShipLoadouts.Item> tiburon() throws Exception {
        try (var input = getClass().getResourceAsStream("/wikelo/tiburon-wikelo-loadout-5.0.json")) {
            return WikeloShipLoadouts.parse(mapper.readTree(input));
        }
    }
    private WikeloShipLoadouts.Item named(List<WikeloShipLoadouts.Item> items, String name) {
        return items.stream().filter(item -> name.equals(item.name())).findFirst().orElseThrow();
    }

    @Test void describesEachComponentWithItsCatalogIdentityGradeAndClass() throws Exception {
        var items = tiburon();
        assertThat(items.stream().filter(item -> "COMPONENT".equals(item.category())))
                .extracting(WikeloShipLoadouts.Item::name, WikeloShipLoadouts.Item::type, WikeloShipLoadouts.Item::quantity,
                        WikeloShipLoadouts.Item::size, WikeloShipLoadouts.Item::grade, WikeloShipLoadouts.Item::itemClass)
                .containsExactlyInAnyOrder(
                        org.assertj.core.groups.Tuple.tuple("Tempest", "Cooler", 2, 3, "B", "Military"),
                        org.assertj.core.groups.Tuple.tuple("ComfortAir Max", "LifeSupportGenerator", 1, 3, "C", "Civilian"),
                        org.assertj.core.groups.Tuple.tuple("Fulgur", "PowerPlant", 2, 3, "B", "Military"),
                        org.assertj.core.groups.Tuple.tuple("Devoue", "Radar", 1, 3, "B", "Military"),
                        org.assertj.core.groups.Tuple.tuple("FullBlock", "Shield", 2, 3, "B", "Military"),
                        org.assertj.core.groups.Tuple.tuple("Balandin", "QuantumDrive", 1, 3, "B", "Military"),
                        org.assertj.core.groups.Tuple.tuple("Exodus", "JumpDrive", 1, 3, "C", "Civilian"));
        var tempest = named(items, "Tempest");
        assertThat(tempest.uuid()).isEqualTo("3a5723b0-17f6-4741-b421-43ed7cb7dd29");
        assertThat(tempest.manufacturer()).isEqualTo("Aegis Dynamics");
        assertThat(tempest.sourceUrl()).isEqualTo("https://api.star-citizen.wiki/items/tempest");
        assertThat(tempest.subType()).isNull();
        assertThat(tempest.imageUrl()).isNull();
    }

    @Test void keepsOnlyStatsTheSourceActuallyGives() throws Exception {
        var items = tiburon();
        assertThat(named(items, "Tempest").stats()).containsEntry("coolantGeneration", 56d)
                .containsEntry("powerUsage", 5d).containsEntry("mass", 1900d);
        assertThat(named(items, "Fulgur").stats()).containsEntry("powerGeneration", 24d).doesNotContainKey("powerUsage");
        assertThat(named(items, "FullBlock").stats()).containsEntry("shieldHealth", 126720d)
                .containsEntry("shieldRegen", 6864d).containsEntry("shieldDamageDelay", 9.5).containsEntry("shieldDownedDelay", 17.8);
        assertThat(named(items, "Balandin").stats()).containsEntry("quantumSpeed", 431299700d)
                .containsEntry("quantumSpoolTime", 7d).containsEntry("quantumCooldown", 17.8);
        // Le moteur de saut ne consomme rien de mesuré dans la source : aucune valeur à zéro n'est inventée.
        assertThat(named(items, "Exodus").stats()).doesNotContainKeys("powerUsage", "coolantUsage", "emSignature");
    }

    @Test void countsNestedWeaponsWithoutGivingThemAComponentGrade() throws Exception {
        var items = tiburon();
        var cannon = named(items, "C-07T Cannon");
        assertThat(cannon.category()).isEqualTo("WEAPON");
        assertThat(cannon.quantity()).isEqualTo(4);
        assertThat(cannon.size()).isEqualTo(7);
        assertThat(cannon.detail()).isEqualTo("Ballistic Cannon");
        assertThat(cannon.grade()).isNull();
        assertThat(cannon.itemClass()).isNull();
        assertThat(cannon.stats()).containsEntry("damagePerShot", 9936d).containsEntry("damagePerSecond", 5796d)
                .containsEntry("fireRate", 35d).containsEntry("range", 9097d);
        assertThat(named(items, "Arrester III Missile").quantity()).isEqualTo(16);
        assertThat(named(items, "MSD-543 Missile Rack").stats()).isEqualTo(Map.of("missileCount", 4d, "missileSize", 3d, "mass", 20d));
        assertThat(items.indexOf(named(items, "Exodus"))).isLessThan(items.indexOf(cannon));
    }

    @Test void countsIdenticalEquipmentTogetherAndOrdersItByType() throws Exception {
        // Les quatre tourelles ont chacune leur identifiant dans la source mais la même fiche affichée.
        assertThat(tiburon()).extracting(WikeloShipLoadouts.Item::name, WikeloShipLoadouts.Item::quantity).containsExactly(
                org.assertj.core.groups.Tuple.tuple("Fulgur", 2), org.assertj.core.groups.Tuple.tuple("Tempest", 2),
                org.assertj.core.groups.Tuple.tuple("FullBlock", 2), org.assertj.core.groups.Tuple.tuple("Balandin", 1),
                org.assertj.core.groups.Tuple.tuple("Exodus", 1), org.assertj.core.groups.Tuple.tuple("Devoue", 1),
                org.assertj.core.groups.Tuple.tuple("ComfortAir Max", 1),
                org.assertj.core.groups.Tuple.tuple("Supremacy-10T Laser Beam", 1), org.assertj.core.groups.Tuple.tuple("C-07T Cannon", 4),
                org.assertj.core.groups.Tuple.tuple("CF-447 Rhino Repeater", 4),
                org.assertj.core.groups.Tuple.tuple("VariPuck S7 Gimbal Mount", 4), org.assertj.core.groups.Tuple.tuple("Remote Turret", 4),
                org.assertj.core.groups.Tuple.tuple("VariPuck S4 Gimbal Mount", 4),
                org.assertj.core.groups.Tuple.tuple("MSD-543 Missile Rack", 8),
                org.assertj.core.groups.Tuple.tuple("Arrester III Missile", 16), org.assertj.core.groups.Tuple.tuple("Viper III Missile", 16),
                org.assertj.core.groups.Tuple.tuple("Aegis Hammerhead - Decoy Launcher", 2),
                org.assertj.core.groups.Tuple.tuple("Aegis Hammerhead - Noise Launcher", 2));
    }

    @Test void readsTheSheetVersionLikeTheContractImport() throws Exception {
        assertThat(WikeloShipLoadouts.version(mapper.readTree("{\"version\":\"5.0.0-LIVE.1\",\"game_version\":\"old\"}")))
                .isEqualTo("5.0.0-LIVE.1");
        assertThat(WikeloShipLoadouts.version(mapper.readTree("{\"game_version\":\"4.10.3-LIVE.2\"}"))).isEqualTo("4.10.3-LIVE.2");
        assertThat(WikeloShipLoadouts.version(mapper.readTree("{}"))).isNull();
    }

    @Test void ignoresPlaceholdersAndVehiclesWithoutPorts() throws Exception {
        JsonNode vehicle = mapper.readTree("""
                {"ports":[{"equipped_item":{"uuid":"a","name":"<= PLACEHOLDER =>","type":"Cooler"}},
                          {"equipped_item":{"uuid":"b","name":"Seat","type":"Seat"}}]}""");
        assertThat(WikeloShipLoadouts.parse(vehicle)).isEmpty();
        assertThat(WikeloShipLoadouts.parse(mapper.readTree("{}"))).isEmpty();
    }
}
