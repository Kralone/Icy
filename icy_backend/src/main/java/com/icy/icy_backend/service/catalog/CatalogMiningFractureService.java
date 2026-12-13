package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;

/**
 * Caractéristiques de fracture des têtes, modules et gadgets de minage vaisseau, lues dans les fiches
 * Star Citizen Wiki que le catalogue conserve telles quelles.
 *
 * <p>Une fiche sans la donnée indispensable au calcul (puissance d'une tête) est écartée plutôt que complétée.
 */
@Service
public class CatalogMiningFractureService {

    /** Têtes de taille 1 et plus : les lasers de taille 0 (ROC, outil à main) suivent d'autres règles. */
    private static final int SHIP_LASER_MIN_SIZE = 1;

    /** Fiches du jeu que les joueurs ne peuvent pas équiper : essais, gabarits, bras d'un engin non jouable. */
    private static final String EXCLUDED_CLASS = "(?i).*(test|template|mpuv_arm|vehiclemod).*";

    private static final String SQL = """
            SELECT external_id AS key, name, manufacturer,
                   CASE WHEN image_is_fallback THEN NULL ELSE image_url END AS image_url,
                   source_version, source_payload::text AS payload
            FROM catalog.entries
            WHERE active = TRUE
              AND (source_payload->>'type' IN ('WeaponMining', 'MiningModifier')
                   OR source_payload->>'classification' IN ('Ship.Mining.Gun', 'Mining.Module', 'Mining.Gadget'))
            ORDER BY LOWER(name), (source_payload->>'is_base_variant' = 'true') DESC NULLS LAST, id
            """;

    public record Laser(String key, String className, String name, String manufacturer, String imageUrl, int size,
                        double power, int moduleSlots, Double optimalRange, Double maxRange,
                        Map<String, Double> modifiers) {
    }

    public record Module(String key, String name, String manufacturer, String imageUrl, boolean active,
                         double powerMultiplier, Integer charges, Double durationSeconds,
                         Map<String, Double> modifiers) {
    }

    public record Gadget(String key, String name, String manufacturer, String imageUrl,
                         Map<String, Double> modifiers) {
    }

    public record Ship(String name, String manufacturer, String imageUrl) {
    }

    public record Equipment(String gameVersion, List<Ship> ships, List<Laser> lasers, List<Module> modules,
                            List<Gadget> gadgets) {
    }

    record Row(String key, String name, String manufacturer, String imageUrl, String version, JsonNode payload) {
    }

    private final JdbcTemplate jdbc;
    private final CatalogMiningService miningService;
    private final ObjectMapper objectMapper;

    public CatalogMiningFractureService(JdbcTemplate jdbc, CatalogMiningService miningService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.miningService = miningService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Equipment equipment() {
        List<Row> rows = jdbc.query(SQL, (rs, index) -> new Row(rs.getString("key"), rs.getString("name"),
                rs.getString("manufacturer"), rs.getString("image_url"), rs.getString("source_version"),
                parse(rs.getString("payload"))));
        return build(rows, ships());
    }

    /** Trie les fiches du catalogue en têtes, modules et gadgets utilisables par le calculateur. */
    static Equipment build(List<Row> rows, List<Ship> ships) {
        List<Laser> lasers = new ArrayList<>();
        List<Module> modules = new ArrayList<>();
        List<Gadget> gadgets = new ArrayList<>();
        Map<String, Integer> versions = new LinkedHashMap<>();
        for (Row row : rows) {
            JsonNode payload = row.payload();
            String className = text(payload, "class_name");
            if (className != null && className.matches(EXCLUDED_CLASS)) continue;
            boolean kept = switch (kind(payload)) {
                case "laser" -> laser(row, className).map(lasers::add).orElse(false);
                case "module" -> modules.add(module(row));
                case "gadget" -> gadgets.add(new Gadget(row.key(), row.name(), row.manufacturer(), row.imageUrl(),
                        modifiers(payload.path("mining_modifier").path("modifier_map"))));
                default -> false;
            };
            if (kept && row.version() != null) versions.merge(row.version(), 1, Integer::sum);
        }
        // Version du jeu portée par le plus grand nombre de fiches retenues.
        String gameVersion = versions.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(null);
        return new Equipment(gameVersion, ships, distinct(lasers, laser -> laser.name() + "|" + laser.size()),
                distinct(modules, Module::name), distinct(gadgets, Gadget::name));
    }

    private static Optional<Laser> laser(Row row, String className) {
        JsonNode payload = row.payload();
        JsonNode laser = payload.path("mining_laser");
        Double power = firstNumber(laser.path("laser_power").path("max"), laser.path("laser_power").path("maximum"),
                laser.path("power_transfer"));
        Double size = number(payload.path("size"));
        if (power == null || power <= 0 || size == null || size < SHIP_LASER_MIN_SIZE) return Optional.empty();
        Double slots = number(laser.path("module_slots"));
        return Optional.of(new Laser(row.key(), className, row.name(), row.manufacturer(), row.imageUrl(),
                size.intValue(), power, slots == null ? 0 : Math.max(0, slots.intValue()),
                number(laser.path("optimal_range")), number(laser.path("maximum_range")),
                modifiers(laser.path("modifier_map"))));
    }

    private static Module module(Row row) {
        JsonNode payload = row.payload();
        JsonNode modifier = payload.path("mining_modifier");
        Double multiplier = number(payload.path("weapon_modifier").path("damage_multiplier"));
        Double charges = number(modifier.path("charges"));
        boolean active = "active".equalsIgnoreCase(modifier.path("type").asText(""));
        return new Module(row.key(), row.name(), row.manufacturer(), row.imageUrl(), active,
                multiplier == null || multiplier <= 0 ? 1.0 : multiplier,
                active && charges != null ? charges.intValue() : null,
                active ? number(modifier.path("duration")) : null,
                modifiers(modifier.path("modifier_map")));
    }

    /** Vaisseaux de minage volables du catalogue, pour illustrer les configurations proposées. */
    private List<Ship> ships() {
        return miningService.list().stream()
                .filter(row -> "ship".equals(row.get("kind")))
                .map(row -> new Ship(Objects.toString(row.get("name"), ""), (String) row.get("manufacturer"),
                        (String) row.get("imageUrl")))
                .toList();
    }

    private static String kind(JsonNode payload) {
        String type = payload.path("type").asText("");
        String classification = payload.path("classification").asText("");
        if ("Mining.Gadget".equals(classification)) return "gadget";
        if ("WeaponMining".equals(type) || "Ship.Mining.Gun".equals(classification)) return "laser";
        if ("MiningModifier".equals(type) || "Mining.Module".equals(classification)) return "module";
        return "";
    }

    /** Modificateurs en pourcentage, tels que la fiche les porte ; les valeurs nulles ou non numériques sont ignorées. */
    private static Map<String, Double> modifiers(JsonNode map) {
        Map<String, Double> modifiers = new LinkedHashMap<>();
        if (map.isObject()) {
            map.fields().forEachRemaining(entry -> {
                Double value = number(entry.getValue());
                if (value != null && value != 0) modifiers.put(entry.getKey(), value);
            });
        }
        return modifiers;
    }

    /** Une même tête peut exister en plusieurs fiches (variantes) : la requête place la variante de base en premier, elle est gardée. */
    private static <T> List<T> distinct(List<T> items, Function<T, String> identity) {
        Map<String, T> byIdentity = new LinkedHashMap<>();
        for (T item : items) byIdentity.putIfAbsent(identity.apply(item).toLowerCase(Locale.ROOT), item);
        return byIdentity.values().stream().sorted(Comparator.comparing(item -> identity.apply(item).toLowerCase(Locale.ROOT))).toList();
    }

    private static Double firstNumber(JsonNode... nodes) {
        for (JsonNode node : nodes) {
            Double value = number(node);
            if (value != null) return value;
        }
        return null;
    }

    private static Double number(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        if (node.isNumber()) return node.asDouble();
        if (node.isTextual()) {
            try {
                return Double.valueOf(node.asText().trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isTextual() && !value.asText().isBlank() ? value.asText() : null;
    }

    private JsonNode parse(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (Exception exception) {
            return objectMapper.createObjectNode();
        }
    }
}
