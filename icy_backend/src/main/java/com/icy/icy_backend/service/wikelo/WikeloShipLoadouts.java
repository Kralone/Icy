package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.service.catalog.CatalogMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Équipement monté sur un vaisseau Wikelo, lu dans la fiche exacte de la variante (jamais celle du modèle
 * standard). Chaque élément garde l'identifiant de sa fiche du catalogue : type, taille, grade, classe et
 * caractéristiques viennent de cette source, une valeur absente reste absente.
 */
@Service
public class WikeloShipLoadouts {
    private static final Set<String> COMPONENT_TYPES = Set.of(
            "Cooler", "PowerPlant", "QuantumDrive", "Shield", "Radar", "JumpDrive", "LifeSupportGenerator");
    private static final Set<String> WEAPON_TYPES = Set.of(
            "WeaponGun", "Missile", "MissileLauncher", "WeaponDefensive", "Turret", "WeaponMining", "SalvageHead");

    private static final List<String> TYPE_ORDER = List.of(
            "PowerPlant", "Cooler", "Shield", "QuantumDrive", "JumpDrive", "Radar", "LifeSupportGenerator",
            "WeaponGun", "WeaponMining", "SalvageHead", "Turret", "MissileLauncher", "Missile", "WeaponDefensive");

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    /** Les fiches de vaisseau pèsent plusieurs centaines de ko : elles ne sont relues qu'après une synchronisation. */
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    public WikeloShipLoadouts(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /**
     * {@code category} vaut {@code COMPONENT} ou {@code WEAPON}. {@code stats} associe une clé stable à la
     * valeur brute de la source ; l'interface choisit le libellé et l'unité.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Item(String uuid, String name, int quantity, String category, String type, String subType,
                       Integer size, String grade, String itemClass, String manufacturer, String detail,
                       String sourceUrl, Map<String, Double> stats, String imageUrl) {
        Item withQuantity(int value) {
            return new Item(uuid, name, value, category, type, subType, size, grade, itemClass, manufacturer, detail,
                    sourceUrl, stats, imageUrl);
        }
        Item withImage(String url) {
            return new Item(uuid, name, quantity, category, type, subType, size, grade, itemClass, manufacturer, detail,
                    sourceUrl, stats, url);
        }
    }

    /** Équipement d'une fiche de vaisseau, avec la version du jeu que cette fiche décrit. */
    public record Loadout(String sourceVersion, List<Item> items) {}

    private record Cached(long runId, Loadout loadout) {}

    /** Équipement par UUID de vaisseau. Un vaisseau absent du catalogue n'a pas d'entrée. */
    public Map<String, Loadout> forVehicles(Collection<String> vehicleUuids) {
        Set<String> ids = new HashSet<>();
        for (String uuid : vehicleUuids) if (uuid != null && !uuid.isBlank()) ids.add(uuid);
        if (ids.isEmpty()) return Map.of();
        Map<String, Long> runs = new HashMap<>();
        jdbc.query("""
                SELECT external_id, last_seen_run_id FROM catalog.entries
                WHERE source = :source AND dataset_key = 'vehicles' AND active AND external_id IN (:ids)
                """, Map.of("source", CatalogMapper.WIKI_SOURCE, "ids", ids),
                rs -> { runs.put(rs.getString(1), rs.getLong(2)); });
        Set<String> stale = new HashSet<>();
        for (var entry : runs.entrySet()) {
            Cached cached = cache.get(entry.getKey());
            if (cached == null || cached.runId() != entry.getValue()) stale.add(entry.getKey());
        }
        if (!stale.isEmpty()) {
            jdbc.query("""
                    SELECT external_id, last_seen_run_id, source_payload::text FROM catalog.entries
                    WHERE source = :source AND dataset_key = 'vehicles' AND active AND external_id IN (:ids)
                    """, Map.of("source", CatalogMapper.WIKI_SOURCE, "ids", stale), rs -> {
                Loadout loadout;
                try {
                    JsonNode vehicle = mapper.readTree(rs.getString(3));
                    loadout = new Loadout(version(vehicle), parse(vehicle));
                } catch (java.io.IOException exception) {
                    // Une fiche illisible ne doit pas priver les autres offres de leur équipement.
                    loadout = new Loadout(null, List.of());
                }
                cache.put(rs.getString(1), new Cached(rs.getLong(2), loadout));
            });
        }
        Map<String, Loadout> result = new HashMap<>();
        for (String uuid : runs.keySet()) {
            Cached cached = cache.get(uuid);
            if (cached != null) result.put(uuid, cached.loadout());
        }
        cache.keySet().removeIf(uuid -> ids.contains(uuid) && !runs.containsKey(uuid));
        return result;
    }

    /** Version du jeu de la fiche, lue comme à l'import des contrats ({@code version}, sinon {@code game_version}). */
    static String version(JsonNode vehicle) {
        String version = text(vehicle.path("version"));
        return version != null ? version : text(vehicle.path("game_version"));
    }

    /** Composants puis armes, regroupés par fiche d'objet, dans l'ordre des emplacements du vaisseau. */
    static List<Item> parse(JsonNode vehicle) {
        Map<String, Item> components = new LinkedHashMap<>();
        Map<String, Item> weapons = new LinkedHashMap<>();
        if (vehicle != null) visitPorts(vehicle.path("ports"), components, weapons);
        List<Item> result = merged(components.values());
        result.addAll(merged(weapons.values()));
        return List.copyOf(result);
    }

    /**
     * La source donne un identifiant par emplacement à certains équipements identiques (tourelles) : ils sont
     * comptés ensemble quand tout ce qui est affiché est égal. Les éléments sont ensuite rangés par type.
     */
    private static List<Item> merged(Collection<Item> items) {
        Map<List<Object>, Item> byIdentity = new LinkedHashMap<>();
        for (Item item : items) {
            List<Object> identity = java.util.Arrays.asList(item.type(), item.subType(), item.name(), item.size(),
                    item.grade(), item.itemClass(), item.manufacturer(), item.detail(), item.stats());
            byIdentity.merge(identity, item, (first, next) -> first.withQuantity(first.quantity() + next.quantity()));
        }
        List<Item> result = new ArrayList<>(byIdentity.values());
        result.sort(java.util.Comparator.<Item>comparingInt(item -> {
            int rank = TYPE_ORDER.indexOf(item.type());
            return rank < 0 ? TYPE_ORDER.size() : rank;
        }).thenComparing(item -> item.size() == null ? 0 : -item.size()));
        return result;
    }

    private static void visitPorts(JsonNode ports, Map<String, Item> components, Map<String, Item> weapons) {
        if (!ports.isArray()) return;
        for (JsonNode port : ports) {
            JsonNode item = port.path("equipped_item");
            String type = item.path("type").asText("");
            String name = item.path("name").asText("").trim();
            boolean component = COMPONENT_TYPES.contains(type);
            Map<String, Item> target = component ? components : WEAPON_TYPES.contains(type) ? weapons : null;
            if (target != null && !name.isEmpty() && !name.contains("PLACEHOLDER")) {
                String uuid = text(item.path("uuid"));
                String key = uuid == null ? type + ":" + name : uuid;
                Item previous = target.get(key);
                target.put(key, previous != null ? previous.withQuantity(previous.quantity() + 1)
                        : item(item, uuid, name, type, component));
            }
            // Les armes sont montées sous des tourelles et des supports, même quand ceux-ci ne sont pas affichés.
            visitPorts(port.path("ports"), components, weapons);
        }
    }

    private static Item item(JsonNode item, String uuid, String name, String type, boolean component) {
        String subType = text(item.path("sub_type"));
        if ("UNDEFINED".equalsIgnoreCase(subType)) subType = null;
        JsonNode size = item.path("size");
        String sourceUrl = text(item.path("web_url"));
        return new Item(uuid, name, 1, component ? "COMPONENT" : "WEAPON", type, subType,
                size.isIntegralNumber() && size.intValue() > 0 ? size.intValue() : null,
                // Le grade et la classe ne décrivent que les composants : la source met « A » par défaut aux armes.
                component ? text(item.path("grade")) : null, component ? text(item.path("class")) : null,
                text(item.path("manufacturer").path("name")), text(item.path("vehicle_weapon").path("type")),
                sourceUrl != null && sourceUrl.startsWith("https://") ? sourceUrl : null, stats(item, type), null);
    }

    private static Map<String, Double> stats(JsonNode item, String type) {
        Map<String, Double> stats = new LinkedHashMap<>();
        switch (type) {
            case "Cooler" -> put(stats, "coolantGeneration", item.path("cooler").path("coolant_segment_generation"));
            case "PowerPlant" -> put(stats, "powerGeneration", item.path("power_plant").path("power_segment_generation"));
            case "Shield" -> {
                JsonNode shield = item.path("shield");
                put(stats, "shieldHealth", shield.path("max_health"));
                put(stats, "shieldRegen", shield.path("regen_rate"));
                put(stats, "shieldDamageDelay", shield.path("regen_delay").path("damage"));
                put(stats, "shieldDownedDelay", shield.path("regen_delay").path("downed"));
            }
            case "QuantumDrive" -> {
                JsonNode drive = item.path("quantum_drive");
                put(stats, "quantumSpeed", drive.path("standard_jump").path("drive_speed"));
                put(stats, "quantumSpoolTime", drive.path("standard_jump").path("spool_up_time"));
                put(stats, "quantumCooldown", drive.path("standard_jump").path("cooldown_time"));
            }
            case "JumpDrive" -> {
                put(stats, "jumpAlignmentRate", item.path("jump_drive").path("alignment_rate"));
                put(stats, "jumpTuningRate", item.path("jump_drive").path("tuning_rate"));
            }
            case "WeaponGun", "WeaponDefensive", "WeaponMining", "SalvageHead" -> {
                JsonNode weapon = item.path("vehicle_weapon");
                put(stats, "damagePerShot", weapon.path("damage_per_shot"));
                put(stats, "damagePerSecond", weapon.path("modes").path(0).path("damage_per_second"));
                put(stats, "fireRate", weapon.path("rpm"));
                put(stats, "range", weapon.path("range"));
                put(stats, "ammoCapacity", weapon.path("capacity"));
            }
            case "Missile" -> {
                JsonNode missile = item.path("missile");
                put(stats, "missileDamage", missile.path("damage_total"));
                put(stats, "missileSpeed", missile.path("speed"));
                put(stats, "lockRange", missile.path("lock_range_max"));
                put(stats, "lockTime", missile.path("lock_time"));
            }
            case "MissileLauncher" -> {
                put(stats, "missileCount", item.path("missile_rack").path("missile_count"));
                put(stats, "missileSize", item.path("missile_rack").path("missile_size"));
            }
            case "Turret" -> {
                put(stats, "turretMounts", item.path("turret").path("mounts"));
                put(stats, "turretMountSize", item.path("turret").path("max_size"));
            }
            default -> { }
        }
        JsonNode usage = item.path("resource_network").path("usage");
        if (!"PowerPlant".equals(type)) put(stats, "powerUsage", usage.path("power").path("max"));
        put(stats, "coolantUsage", usage.path("coolant").path("max"));
        put(stats, "emSignature", item.path("emission").path("em_max"));
        put(stats, "irSignature", item.path("emission").path("ir"));
        put(stats, "mass", item.path("mass"));
        return stats.isEmpty() ? null : java.util.Collections.unmodifiableMap(stats);
    }

    /** Une valeur nulle, non numérique ou à zéro dans la source n'est pas transmise. */
    private static void put(Map<String, Double> stats, String key, JsonNode value) {
        if (value.isNumber() && value.asDouble() > 0 && Double.isFinite(value.asDouble())) stats.put(key, value.asDouble());
    }

    private static String text(JsonNode node) {
        return node.isTextual() && !node.asText().isBlank() ? node.asText().strip() : null;
    }
}
