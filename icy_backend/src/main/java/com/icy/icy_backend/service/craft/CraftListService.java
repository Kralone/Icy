package com.icy.icy_backend.service.craft;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.exception.definition.BadRequestException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;

/**
 * Liste de fabrication enregistrée sur le compte du membre : la même liste sur le site et dans Icy Companion.
 * Chaque geste est une écriture courte, appliquée sous verrou de ligne : deux écrans ouverts ne s'écrasent pas.
 * Les identifiants de plans et de matériaux ne sont pas vérifiés contre le catalogue, qui change à chaque
 * synchronisation : un identifiant disparu est ignoré à l'affichage.
 */
@Service
public class CraftListService {
    static final int MAX_ENTRIES = 200;
    static final int MAX_COUNT = 999;
    static final int MAX_CHOICES = 200;
    static final int MAX_SLOTS = 40;
    static final int MAX_GATHERED = 100;
    static final double MAX_AMOUNT = 1_000_000;
    private static final Pattern ID = Pattern.compile("[0-9a-fA-F-]{8,64}");
    private static final TypeReference<List<CraftList.Entry>> ENTRIES = new TypeReference<>() {};
    private static final TypeReference<LinkedHashMap<String, List<Boolean>>> CHOICES = new TypeReference<>() {};
    private static final TypeReference<LinkedHashMap<String, Double>> GATHERED = new TypeReference<>() {};

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final ApplicationEventPublisher events;

    public CraftListService(JdbcTemplate jdbc, ObjectMapper mapper, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.events = events;
    }

    @Transactional(readOnly = true)
    public CraftList get(UUID userId) {
        return read(userId, false);
    }

    /** Quantité d'un plan ; zéro le retire de la liste. */
    @Transactional
    public CraftList setCount(UUID userId, String planId, int count) {
        String id = requireId(planId);
        if (count < 0 || count > MAX_COUNT) throw new BadRequestException("Quantité de 0 à " + MAX_COUNT + ".");
        return change(userId, list -> {
            List<CraftList.Entry> entries = new ArrayList<>(list.entries());
            int index = indexOf(entries, id);
            if (count == 0) {
                if (index >= 0) entries.remove(index);
            } else if (index >= 0) {
                entries.set(index, new CraftList.Entry(id, count));
            } else {
                if (entries.size() >= MAX_ENTRIES) throw new BadRequestException("Liste pleine : " + MAX_ENTRIES + " plans au plus.");
                entries.add(new CraftList.Entry(id, count));
            }
            return with(list, entries, list.choices(), list.gathered());
        });
    }

    /** Pièces retenues d'un plan à pièces au choix ; null revient au choix par défaut du jeu. */
    @Transactional
    public CraftList setChoice(UUID userId, String planId, List<Boolean> included) {
        String id = requireId(planId);
        if (included != null && !validChoice(included)) throw new BadRequestException("Choix de pièces invalide.");
        return change(userId, list -> {
            Map<String, List<Boolean>> choices = new LinkedHashMap<>(list.choices());
            if (included == null) {
                choices.remove(id);
            } else {
                if (!choices.containsKey(id) && choices.size() >= MAX_CHOICES) throw new BadRequestException("Trop de choix de pièces enregistrés.");
                choices.put(id, List.copyOf(included));
            }
            return with(list, list.entries(), choices, list.gathered());
        });
    }

    /** Coche un matériau comme réuni pour la quantité donnée ; null le décoche. */
    @Transactional
    public CraftList setGathered(UUID userId, String materialId, Double amount) {
        String id = requireId(materialId);
        if (amount != null && !(amount >= 0 && amount <= MAX_AMOUNT)) throw new BadRequestException("Quantité invalide.");
        return change(userId, list -> {
            Map<String, Double> gathered = new LinkedHashMap<>(list.gathered());
            if (amount == null) {
                gathered.remove(id);
            } else {
                if (!gathered.containsKey(id) && gathered.size() >= MAX_GATHERED) throw new BadRequestException("Trop de matériaux cochés.");
                gathered.put(id, amount);
            }
            return with(list, list.entries(), list.choices(), gathered);
        });
    }

    /** Vide la liste : plans et matériaux cochés. Les choix de pièces restent, comme sur la fiche d'un plan. */
    @Transactional
    public CraftList clear(UUID userId) {
        return change(userId, list -> with(list, List.of(), list.choices(), Map.of()));
    }

    /**
     * Reprend la liste tenue jusque-là dans le navigateur, à la première connexion du membre.
     * Sans effet dès que le compte porte une liste : celle du compte fait foi.
     */
    @Transactional
    public CraftList importLocal(UUID userId, List<CraftList.Entry> entries, Map<String, List<Boolean>> choices) {
        List<CraftList.Entry> cleanEntries = cleanEntries(entries);
        Map<String, List<Boolean>> cleanChoices = cleanChoices(choices);
        CraftList current = read(userId, true);
        if (current.saved() || (cleanEntries.isEmpty() && cleanChoices.isEmpty())) return current;
        return write(userId, with(current, cleanEntries, cleanChoices, Map.of()));
    }

    private CraftList change(UUID userId, UnaryOperator<CraftList> operation) {
        CraftList current = read(userId, true);
        return write(userId, operation.apply(current));
    }

    private static CraftList with(CraftList list, List<CraftList.Entry> entries, Map<String, List<Boolean>> choices, Map<String, Double> gathered) {
        return new CraftList(list.saved(), list.version(), entries, choices, gathered, list.updatedAt());
    }

    private CraftList read(UUID userId, boolean lock) {
        if (lock) {
            // La ligne existe avant le verrou : deux premières écritures simultanées s'attendent au lieu de se croiser.
            jdbc.update("INSERT INTO core.user_craft_lists (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING", userId);
        }
        List<CraftList> rows = jdbc.query("""
                SELECT entries::text AS entries, choices::text AS choices, gathered::text AS gathered, version, updated_at
                FROM core.user_craft_lists WHERE user_id = ?
                """ + (lock ? " FOR UPDATE" : ""), (resultSet, row) -> {
            long version = resultSet.getLong("version");
            return new CraftList(version > 0, version,
                    parse(resultSet.getString("entries"), ENTRIES),
                    parse(resultSet.getString("choices"), CHOICES),
                    parse(resultSet.getString("gathered"), GATHERED),
                    version > 0 ? resultSet.getObject("updated_at", OffsetDateTime.class) : null);
        }, userId);
        return rows.isEmpty() ? CraftList.empty() : rows.get(0);
    }

    private CraftList write(UUID userId, CraftList next) {
        OffsetDateTime updatedAt = jdbc.queryForObject("""
                UPDATE core.user_craft_lists
                SET entries = CAST(? AS jsonb), choices = CAST(? AS jsonb), gathered = CAST(? AS jsonb),
                    version = version + 1, updated_at = now()
                WHERE user_id = ?
                RETURNING updated_at
                """, OffsetDateTime.class, json(next.entries()), json(next.choices()), json(next.gathered()), userId);
        CraftList saved = new CraftList(true, next.version() + 1, next.entries(), next.choices(), next.gathered(), updatedAt);
        events.publishEvent(new CraftListChangedEvent(userId, saved.version()));
        return saved;
    }

    private static List<CraftList.Entry> cleanEntries(List<CraftList.Entry> entries) {
        if (entries == null) return List.of();
        if (entries.size() > MAX_ENTRIES) throw new BadRequestException("Liste trop longue : " + MAX_ENTRIES + " plans au plus.");
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (CraftList.Entry entry : entries) {
            if (entry == null || entry.count() <= 0) continue;
            counts.merge(requireId(entry.id()), entry.count(), (left, right) -> Math.min(MAX_COUNT, left + right));
        }
        return counts.entrySet().stream().map(entry -> new CraftList.Entry(entry.getKey(), Math.min(MAX_COUNT, entry.getValue()))).toList();
    }

    private static Map<String, List<Boolean>> cleanChoices(Map<String, List<Boolean>> choices) {
        if (choices == null) return Map.of();
        if (choices.size() > MAX_CHOICES) throw new BadRequestException("Trop de choix de pièces.");
        Map<String, List<Boolean>> clean = new LinkedHashMap<>();
        choices.forEach((id, included) -> {
            if (!validChoice(included)) throw new BadRequestException("Choix de pièces invalide.");
            clean.put(requireId(id), List.copyOf(included));
        });
        return clean;
    }

    private static boolean validChoice(List<Boolean> included) {
        // Pas de contains(null) : une liste immuable le refuse.
        return included != null && !included.isEmpty() && included.size() <= MAX_SLOTS
                && included.stream().noneMatch(java.util.Objects::isNull);
    }

    private static String requireId(String id) {
        if (id == null || !ID.matcher(id).matches()) throw new BadRequestException("Identifiant invalide.");
        return id.toLowerCase(java.util.Locale.ROOT);
    }

    private static int indexOf(List<CraftList.Entry> entries, String id) {
        for (int index = 0; index < entries.size(); index++) {
            if (entries.get(index).id().equals(id)) return index;
        }
        return -1;
    }

    private <T> T parse(String json, TypeReference<T> type) {
        try {
            return mapper.readValue(json, type);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Liste de fabrication illisible", exception);
        }
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Liste de fabrication non enregistrable", exception);
        }
    }
}
