package com.icy.icy_backend.service.craft;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.service.catalog.CatalogMapper;
import com.icy.icy_backend.service.catalog.StarCitizenWikiScraper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Plans de fabrication lus dans les lignes brutes de l'API Star Citizen Wiki.
 * Matériaux, effets et missions sont partagés entre les plans : chaque plan n'en porte que l'indice,
 * ce qui garde la réponse autour d'un mégaoctet pour 1 700 plans.
 */
@Service
public class CraftBlueprintService {
    /** Durée pendant laquelle on ne redemande pas à la base si une synchronisation a eu lieu. */
    private static final long STAMP_CHECK_MILLIS = 60_000;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final long stampCheckMillis;
    private volatile Snapshot snapshot;

    @Autowired
    public CraftBlueprintService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        this(jdbc, mapper, STAMP_CHECK_MILLIS);
    }

    CraftBlueprintService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper, long stampCheckMillis) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.stampCheckMillis = stampCheckMillis;
    }

    public Catalog catalog() {
        Snapshot current = snapshot;
        long now = System.currentTimeMillis();
        if (current != null && now - current.checkedAt < stampCheckMillis) return current.catalog;
        synchronized (this) {
            current = snapshot;
            if (current != null && now - current.checkedAt < stampCheckMillis) return current.catalog;
            String stamp = stamp();
            Catalog catalog = current != null && current.stamp.equals(stamp) ? current.catalog : load();
            snapshot = new Snapshot(stamp, now, catalog);
            return catalog;
        }
    }

    /**
     * Change à chaque écriture qui touche ce que lit {@link #load()}.
     * Plans et missions à plan : la somme des numéros de run avance à chaque plan relu ou confirmé, y compris sur les pages qui suivent
     * la première, et le nombre de plans change quand un plan est retiré.
     * Fiches du catalogue : les plans sont lus avant que les objets soient publiés, et une image peut être corrigée
     * hors synchronisation ; l'empreinte couvre donc aussi les champs repris des fiches (image, fabricant, taille).
     */
    private String stamp() {
        return jdbc.queryForObject("""
                SELECT (SELECT COUNT(*) || ':' || COALESCE(SUM(last_seen_run_id), 0) || ':' || COALESCE(MAX(id), 0)
                        FROM catalog.raw_records
                        WHERE source = :source AND dataset_key IN (:dataset, :missions) AND active = TRUE)
                    || '|' ||
                       (SELECT COUNT(*) || ':' || COALESCE(SUM(hashtext(id || '|' || image_url || '|' || image_is_fallback
                               || '|' || COALESCE(manufacturer, '') || '|' || COALESCE(size, ''))::bigint), 0)
                        FROM catalog.entries
                        WHERE source = :source AND active = TRUE)
                """, source(), String.class);
    }

    private Catalog load() {
        Builder builder = new Builder(missionOrigins());
        jdbc.query("""
                SELECT r.payload::text AS payload, r.source_version, r.last_seen_at,
                       e.manufacturer, e.size,
                       CASE WHEN e.image_is_fallback THEN NULL ELSE e.image_url END AS image_url
                FROM catalog.raw_records r
                LEFT JOIN catalog.entries e
                       ON e.source = r.source AND e.external_id = r.payload->>'output_item_uuid' AND e.active = TRUE
                WHERE r.source = :source AND r.dataset_key = :dataset AND r.active = TRUE
                ORDER BY LOWER(r.payload->>'output_name'), r.external_id
                """, source(), resultSet -> {
            try {
                builder.add(mapper.readTree(resultSet.getString("payload")), resultSet.getString("manufacturer"),
                        resultSet.getString("size"), resultSet.getString("image_url"));
            } catch (IOException exception) {
                throw new IllegalStateException("Plan de fabrication illisible", exception);
            }
            builder.seen(resultSet.getString("source_version"), resultSet.getObject("last_seen_at", OffsetDateTime.class));
        });
        return builder.build(materialEntries(builder.materialIds()));
    }

    /** Donneur et systèmes de chaque mission à plan, sous son identifiant et sous celui de ses variantes. */
    private Map<String, MissionOrigin> missionOrigins() {
        Map<String, MissionOrigin> origins = new HashMap<>();
        jdbc.query("""
                SELECT payload::text AS payload
                FROM catalog.raw_records
                WHERE source = :source AND dataset_key = :missions AND active = TRUE
                ORDER BY external_id
                """, source(), resultSet -> {
            try {
                Builder.origin(mapper.readTree(resultSet.getString("payload")), origins);
            } catch (IOException exception) {
                throw new IllegalStateException("Mission a plan illisible", exception);
            }
        });
        return origins;
    }

    /** Fiche catalogue de chaque matériau : image et lien vers les zones de minage. */
    private Map<String, MaterialEntry> materialEntries(List<String> ids) {
        Map<String, MaterialEntry> entries = new LinkedHashMap<>();
        if (ids.isEmpty()) return entries;
        jdbc.query("""
                SELECT external_id, id, CASE WHEN image_is_fallback THEN NULL ELSE image_url END AS image_url
                FROM catalog.entries
                WHERE source = :source AND active = TRUE AND external_id IN (:ids)
                """, new MapSqlParameterSource().addValue("source", CatalogMapper.WIKI_SOURCE).addValue("ids", ids),
                resultSet -> {
                    entries.put(resultSet.getString("external_id"),
                            new MaterialEntry(resultSet.getLong("id"), resultSet.getString("image_url")));
                });
        return entries;
    }

    private static MapSqlParameterSource source() {
        return new MapSqlParameterSource()
                .addValue("source", CatalogMapper.WIKI_SOURCE)
                .addValue("dataset", StarCitizenWikiScraper.BLUEPRINTS)
                .addValue("missions", StarCitizenWikiScraper.BLUEPRINT_MISSIONS);
    }

    private record Snapshot(String stamp, long checkedAt, Catalog catalog) {}

    record MaterialEntry(long id, String imageUrl) {}

    /** Qui donne une mission et dans quels systèmes ; l'un ou l'autre peut manquer dans les données du jeu. */
    record MissionOrigin(String giver, List<String> systems) {}

    /** Construit le catalogue plan par plan, sans garder les fiches brutes en mémoire. */
    static final class Builder {
        private final Map<String, Integer> materialIndexes = new HashMap<>();
        private final List<Material> materials = new ArrayList<>();
        private final Map<Effect, Integer> effects = new LinkedHashMap<>();
        private final Map<Mission, Integer> missions = new LinkedHashMap<>();
        private final List<Blueprint> blueprints = new ArrayList<>();
        private final Map<String, MissionOrigin> origins;
        private String gameVersion;
        private boolean mixedVersions;
        private OffsetDateTime updatedAt;

        Builder() {
            this(Map.of());
        }

        Builder(Map<String, MissionOrigin> origins) {
            this.origins = origins;
        }

        /** Range une mission à plan sous son identifiant et sous celui de ses variantes. */
        static void origin(JsonNode mission, Map<String, MissionOrigin> origins) {
            // Quelques donneurs sont restés à l'état de jeton du jeu (« ~mission(Contractor|…) ») : ce n'est pas un nom.
            String giver = text(mission.path("mission_giver"));
            if (giver != null && (giver.startsWith("~") || giver.startsWith("[") || giver.startsWith("<"))) giver = null;
            List<String> systems = new ArrayList<>();
            for (JsonNode system : mission.path("star_systems")) {
                String name = text(system);
                if (name != null && !systems.contains(name)) systems.add(name);
            }
            MissionOrigin origin = new MissionOrigin(giver, List.copyOf(systems));
            origins.put(mission.path("uuid").asText(""), origin);
            for (JsonNode variant : mission.path("variant_uuids")) origins.putIfAbsent(variant.asText(""), origin);
        }

        void seen(String version, OffsetDateTime seenAt) {
            if (version != null && !version.isBlank()) {
                if (gameVersion == null) gameVersion = version;
                else if (!gameVersion.equals(version)) mixedVersions = true;
            }
            if (seenAt != null && (updatedAt == null || seenAt.isAfter(updatedAt))) updatedAt = seenAt;
        }

        void add(JsonNode plan, String manufacturer, String size, String imageUrl) {
            String id = plan.path("uuid").asText("").trim();
            String name = plan.path("output_name").asText("").trim();
            // Le jeu contient quelques plans de test, sans objet nommé ou nommés « <= PLACEHOLDER => » :
            // ils ne sont pas fabricables par un joueur.
            if (id.isEmpty() || name.isEmpty() || name.toUpperCase(Locale.ROOT).contains("PLACEHOLDER")) return;
            List<Slot> slots = new ArrayList<>();
            for (JsonNode aspect : plan.path("aspects").path("aspects")) {
                Slot slot = slot(aspect);
                if (slot != null) slots.add(slot);
            }
            List<Return> dismantle = new ArrayList<>();
            for (JsonNode item : plan.path("dismantle_returns")) {
                String material = item.path("name").asText("").trim();
                Double scu = number(item.path("quantity_scu"));
                if (!material.isEmpty() && scu != null) dismantle.add(new Return(material, scu));
            }
            List<Source> sources = new ArrayList<>();
            for (JsonNode group : plan.path("unlocking_missions_grouped")) {
                Double chance = number(group.path("chance"));
                for (JsonNode mission : group.path("missions")) {
                    String title = mission.path("title").asText("").trim();
                    if (title.isEmpty()) continue;
                    MissionOrigin origin = origins.get(String.valueOf(lastSegment(mission.path("web_url").asText(""))));
                    Mission key = new Mission(title, text(mission.path("reward_scope")),
                            origin == null ? null : origin.giver(),
                            origin == null || origin.systems().isEmpty() ? null : origin.systems());
                    Integer index = missions.computeIfAbsent(key, ignored -> missions.size());
                    sources.add(new Source(index, chance));
                }
            }
            JsonNode output = plan.path("output");
            blueprints.add(new Blueprint(id, name, text(output.path("type")), subType(output), text(output.path("grade")),
                    blank(manufacturer), blank(size), blank(imageUrl),
                    plan.path("craft_time_seconds").isNumber() ? plan.path("craft_time_seconds").asInt() : null,
                    plan.path("is_available_by_default").asBoolean(false), slots, dismantle, sources));
        }

        private Slot slot(JsonNode aspect) {
            JsonNode input = aspect.path("input");
            String name = input.path("name").asText("").trim();
            if (name.isEmpty()) return null;
            String materialId = lastSegment(input.path("web_url").asText(""));
            if (materialId == null) materialId = input.path("uuid").asText(name);
            Integer material = materialIndexes.get(materialId);
            if (material == null) {
                material = materials.size();
                materialIndexes.put(materialId, material);
                materials.add(new Material(materialId, name,
                        "item".equals(input.path("kind").asText()) ? "item" : "resource", null, null));
            }
            List<Integer> slotEffects = new ArrayList<>();
            for (JsonNode modifier : aspect.path("modifiers")) {
                Effect effect = effect(modifier);
                if (effect != null) slotEffects.add(effects.computeIfAbsent(effect, ignored -> effects.size()));
            }
            JsonNode group = aspect.path("selection_group");
            boolean choice = group.isObject() && group.path("option_count").asInt(1) > group.path("required_count").asInt(1);
            int minQuality = Math.max(input.path("min_quality").asInt(0), aspect.path("slider_min").asInt(0));
            return new Slot(text(aspect.path("name")), material, number(input.path("quantity_scu")),
                    input.path("quantity").isNumber() ? input.path("quantity").asInt() : null,
                    Math.max(0, Math.min(1000, minQuality)), slotEffects,
                    choice ? text(group.path("key")) : null,
                    choice ? group.path("required_count").asInt(1) : null,
                    choice && !aspect.path("is_selected").asBoolean(true) ? Boolean.FALSE : null);
        }

        /**
         * Effet de la qualité d'un matériau sur une statistique. Seuls les effets chiffrés et variables sont gardés :
         * un modificateur sans valeur ou constant ne dit rien de l'influence de la qualité.
         */
        static Effect effect(JsonNode modifier) {
            if (!"linear".equals(modifier.path("value_range_type").asText())) return null;
            List<List<Double>> curve = new ArrayList<>();
            JsonNode segments = modifier.path("value_segments");
            if (segments.isArray() && !segments.isEmpty()) {
                for (JsonNode segment : segments) {
                    curve.add(segment(segment.path("quality_min"), segment.path("quality_max"),
                            segment.path("modifier_at_start"), segment.path("modifier_at_end")));
                }
            } else {
                curve.add(segment(modifier.path("quality_range").path("min"), modifier.path("quality_range").path("max"),
                        modifier.path("modifier_range").path("at_min_quality"),
                        modifier.path("modifier_range").path("at_max_quality")));
            }
            if (curve.stream().anyMatch(Objects::isNull)) return null;
            double first = curve.getFirst().get(2);
            if (curve.stream().allMatch(part -> part.get(2) == first && part.get(3) == first)) return null;
            String key = modifier.path("property_key").asText("").trim();
            String label = modifier.path("label").asText("").trim();
            if (key.isEmpty() || label.isEmpty()) return null;
            String better = modifier.path("better_when").asText("");
            return new Effect(key, label, "higher".equals(better) || "lower".equals(better) ? better : "neutral", curve);
        }

        private static List<Double> segment(JsonNode qualityMin, JsonNode qualityMax, JsonNode start, JsonNode end) {
            Double from = number(qualityMin);
            Double to = number(qualityMax);
            Double atStart = number(start);
            Double atEnd = number(end);
            if (from == null || to == null || atStart == null || atEnd == null || to < from) return null;
            return List.of(from, to, atStart, atEnd);
        }

        List<String> materialIds() {
            return materials.stream().map(Material::id).toList();
        }

        Catalog build(Map<String, MaterialEntry> entries) {
            List<Material> resolved = materials.stream().map(material -> {
                MaterialEntry entry = entries.get(material.id());
                return entry == null ? material
                        : new Material(material.id(), material.name(), material.kind(), entry.id(), blank(entry.imageUrl()));
            }).toList();
            return new Catalog(mixedVersions ? null : gameVersion, updatedAt, resolved,
                    List.copyOf(effects.keySet()), List.copyOf(missions.keySet()), List.copyOf(blueprints));
        }

        private static String subType(JsonNode output) {
            String value = text(output.path("sub_type"));
            return value == null || "UNDEFINED".equalsIgnoreCase(value) ? null : value;
        }

        private static String lastSegment(String url) {
            String trimmed = url.replaceAll("/+$", "");
            int slash = trimmed.lastIndexOf('/');
            String segment = slash < 0 ? "" : trimmed.substring(slash + 1);
            return segment.matches("[0-9a-fA-F-]{36}") ? segment : null;
        }

        private static Double number(JsonNode value) {
            return value.isNumber() && Double.isFinite(value.asDouble()) ? value.asDouble() : null;
        }

        private static String text(JsonNode value) {
            return value.isTextual() ? blank(value.asText()) : null;
        }

        private static String blank(String value) {
            return value == null || value.isBlank() ? null : value.trim();
        }
    }

    public record Catalog(String gameVersion, OffsetDateTime updatedAt, List<Material> materials,
                          List<Effect> effects, List<Mission> missions, List<Blueprint> blueprints) {}

    /** kind : resource (minerai compté en SCU) ou item (objet compté à l'unité). */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Material(String id, String name, String kind, Long catalogEntryId, String imageUrl) {}

    /** curve : tronçons [qualité min, qualité max, multiplicateur au début, multiplicateur à la fin]. */
    public record Effect(String key, String label, String better, List<List<Double>> curve) {}

    /** giver et systems viennent de la liste des missions ; absents si la mission n'y figure pas ou ne les précise pas. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Mission(String title, String scope, String giver, List<String> systems) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Blueprint(String id, String name, String type, String subType, String grade, String manufacturer,
                            String size, String imageUrl, Integer craftSeconds, boolean knownByDefault,
                            List<Slot> slots, List<Return> dismantle, List<Source> sources) {}

    /** material et effects sont des indices dans les listes du catalogue. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Slot(String name, int material, Double scu, Integer quantity, int minQuality, List<Integer> effects,
                       String choiceKey, Integer choiceRequired, Boolean selected) {}

    public record Return(String material, double scu) {}

    /** mission est un indice dans la liste des missions ; chance vaut 1 pour un plan garanti. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Source(int mission, Double chance) {}
}
