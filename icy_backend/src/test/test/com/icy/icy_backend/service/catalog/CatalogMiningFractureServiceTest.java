package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CatalogMiningFractureServiceTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String VERSION = "4.10.3-LIVE.13165946";

    @Test
    void readsLaserPowerSlotsRangesAndModifiers() {
        var equipment = build(row("helix-1", "Helix I Mining Laser", """
                {"class_name":"Mining_Laser_THCN_Helix_S1","type":"WeaponMining","classification":"Ship.Mining.Gun","size":1,
                 "mining_laser":{"laser_power":{"min":780,"max":3900},"module_slots":2,"optimal_range":15,"maximum_range":45,
                   "power_transfer":3900,"modifier_map":{"resistance":-30,"optimal_charge_window_size":-40,"inert_materials":-30}}}
                """));

        assertThat(equipment.gameVersion()).isEqualTo(VERSION);
        assertThat(equipment.lasers()).singleElement().satisfies(laser -> {
            assertThat(laser.key()).isEqualTo("helix-1");
            assertThat(laser.className()).isEqualTo("Mining_Laser_THCN_Helix_S1");
            assertThat(laser.size()).isEqualTo(1);
            assertThat(laser.power()).isEqualTo(3900);
            assertThat(laser.moduleSlots()).isEqualTo(2);
            assertThat(laser.optimalRange()).isEqualTo(15);
            assertThat(laser.maxRange()).isEqualTo(45);
            assertThat(laser.modifiers()).containsEntry("resistance", -30.0).containsEntry("optimal_charge_window_size", -40.0);
        });
    }

    @Test
    void readsModulePowerMultiplierAndActiveCharges() {
        var equipment = build(
                row("brandt", "Brandt Module", """
                        {"class_name":"Mining_Modules_Active_Brandt","type":"MiningModifier","classification":"Mining.Module",
                         "mining_modifier":{"type":"Active","item_type":"Module","charges":5,"duration":60,"power_modifier":0.35,
                           "modifier_map":{"resistance":15.5,"shatter_damage":-30}},
                         "weapon_modifier":{"damage_multiplier":1.35}}
                        """),
                row("deluge", "Deluge Module", """
                        {"class_name":"Mining_Modules_Passive_Deluge","type":"MiningModifier","classification":"Mining.Module",
                         "mining_modifier":{"type":"Passive","item_type":"Module","charges":1,"duration":null,"power_modifier":null,
                           "modifier_map":{"resistance":-15.5}},
                         "weapon_modifier":{"damage_multiplier":1.15}}
                        """),
                row("torrent", "Torrent Module", """
                        {"class_name":"Mining_Modules_Passive_Torrent_MK1","type":"MiningModifier",
                         "mining_modifier":{"type":"Passive","modifier_map":{"optimal_charge_window_size":-10,"shatter_damage":0}}}
                        """));

        assertThat(equipment.modules()).extracting(CatalogMiningFractureService.Module::name)
                .containsExactly("Brandt Module", "Deluge Module", "Torrent Module");
        var brandt = equipment.modules().get(0);
        assertThat(brandt.active()).isTrue();
        assertThat(brandt.powerMultiplier()).isEqualTo(1.35);
        assertThat(brandt.charges()).isEqualTo(5);
        assertThat(brandt.durationSeconds()).isEqualTo(60);
        assertThat(brandt.modifiers()).containsEntry("resistance", 15.5);
        var deluge = equipment.modules().get(1);
        assertThat(deluge.active()).isFalse();
        assertThat(deluge.powerMultiplier()).isEqualTo(1.15);
        assertThat(deluge.charges()).isNull();
        assertThat(deluge.durationSeconds()).isNull();
        // Sans multiplicateur dans la fiche, le module ne change pas la puissance ; un modificateur nul n'est pas listé.
        var torrent = equipment.modules().get(2);
        assertThat(torrent.powerMultiplier()).isEqualTo(1.0);
        assertThat(torrent.modifiers()).containsOnlyKeys("optimal_charge_window_size");
    }

    @Test
    void readsGadgetModifiers() {
        var equipment = build(row("boremax", "BoreMax", """
                {"class_name":"Mining_Gadget_THCN_BoreMax","type":"Gadget","classification":"Mining.Gadget","size":2,
                 "mining_modifier":{"type":"Passive","item_type":"Gadget",
                   "modifier_map":{"resistance":10,"laser_instability":-70,"cluster_factor":30}}}
                """));

        assertThat(equipment.gadgets()).singleElement().satisfies(gadget ->
                assertThat(gadget.modifiers()).containsEntry("resistance", 10.0).containsEntry("laser_instability", -70.0));
        assertThat(equipment.lasers()).isEmpty();
        assertThat(equipment.modules()).isEmpty();
    }

    @Test
    void leavesOutWhatPlayersCannotFitOrWhatCannotBeComputed() {
        String laser = """
                {"class_name":"%s","type":"WeaponMining","classification":"Ship.Mining.Gun","size":%s,
                 "mining_laser":{"laser_power":{"max":%s},"module_slots":1,"modifier_map":{}}}
                """;
        var equipment = build(
                row("test", "Arbor MH1 Mining Laser", laser.formatted("Mining_Laser_GRIN_Arbor_S1_Test_Active_1", 1, 2340)),
                row("mpuv", "Arbor MH1 Mining Laser", laser.formatted("Mining_Laser_MPUV_Arm", 1, 1850)),
                row("real", "Arbor MH1 Mining Laser", laser.formatted("Mining_Laser_GRIN_Arbor_S1", 1, 2340)),
                row("roc", "Arbor MHV Mining Laser", laser.formatted("Mining_Laser_GRIN_Arbor_S0", 0, 0.8)),
                row("no-power", "Unknown Mining Laser", laser.formatted("Mining_Laser_New_S2", 2, "null")),
                row("vehicle-module", "ROC-DS Module", """
                        {"class_name":"Mining_Modules_VehicleMod_ROCds","type":"MiningModifier","mining_modifier":{"type":"Active"}}
                        """));

        assertThat(equipment.lasers()).extracting(CatalogMiningFractureService.Laser::key).containsExactly("real");
        assertThat(equipment.modules()).isEmpty();
    }

    @Test
    void keepsOneEntryPerNameAndSize() {
        String laser = """
                {"class_name":"%s","type":"WeaponMining","size":%s,"mining_laser":{"laser_power":{"max":%s},"module_slots":1}}
                """;
        var equipment = build(
                row("s1-a", "Helix Mining Laser", laser.formatted("Mining_Laser_THCN_Helix_S1", 1, 3900)),
                row("s1-b", "Helix Mining Laser", laser.formatted("Mining_Laser_THCN_Helix_S1_Copy", 1, 3900)),
                row("s2", "Helix Mining Laser", laser.formatted("Mining_Laser_THCN_Helix_S2", 2, 4930)));

        assertThat(equipment.lasers()).extracting(CatalogMiningFractureService.Laser::key).containsExactly("s1-a", "s2");
    }

    @Test
    void anEmptyCatalogueGivesNoVersionAndKeepsTheShips() {
        var equipment = build();

        assertThat(equipment.gameVersion()).isNull();
        assertThat(equipment.ships()).extracting(CatalogMiningFractureService.Ship::name).containsExactly("Prospector");
    }

    private static CatalogMiningFractureService.Equipment build(CatalogMiningFractureService.Row... rows) {
        return CatalogMiningFractureService.build(List.of(rows),
                List.of(new CatalogMiningFractureService.Ship("Prospector", "MISC", null)));
    }

    private static CatalogMiningFractureService.Row row(String key, String name, String payload) {
        try {
            JsonNode node = JSON.readTree(payload);
            return new CatalogMiningFractureService.Row(key, name, "Thermyte Concern", "https://example.test/" + key + ".png", VERSION, node);
        } catch (Exception exception) {
            throw new IllegalArgumentException(exception);
        }
    }
}
