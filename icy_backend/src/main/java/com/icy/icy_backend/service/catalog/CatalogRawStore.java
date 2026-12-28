package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class CatalogRawStore {
    private static final int BATCH_SIZE = 250;
    private static final String UPSERT_SQL = """
            INSERT INTO catalog.raw_records (
                source, dataset_key, external_id, source_version, payload,
                active, last_seen_at, last_seen_run_id
            ) VALUES (
                :source, :datasetKey, :externalId, :sourceVersion, CAST(:payload AS jsonb),
                TRUE, NOW(), :runId
            )
            ON CONFLICT (source, dataset_key, external_id) DO UPDATE SET
                source_version = EXCLUDED.source_version,
                payload = EXCLUDED.payload,
                active = TRUE,
                last_seen_at = NOW(),
                last_seen_run_id = EXCLUDED.last_seen_run_id
            """;

    private final NamedParameterJdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public CatalogRawStore(NamedParameterJdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    public int upsert(String source, String datasetKey, List<JsonNode> records, long runId) {
        if (records == null || records.isEmpty()) {
            return 0;
        }

        List<MapSqlParameterSource> batch = new ArrayList<>(BATCH_SIZE);
        int storedCount = 0;
        for (JsonNode record : records) {
            String externalId = externalId(record);
            if (externalId == null) {
                continue;
            }
            batch.add(new MapSqlParameterSource()
                    .addValue("source", source)
                    .addValue("datasetKey", datasetKey)
                    .addValue("externalId", externalId)
                    .addValue("sourceVersion", text(record, "version"))
                    .addValue("payload", toJson(record))
                    .addValue("runId", runId));
            if (batch.size() == BATCH_SIZE) {
                storedCount += flushBatch(batch);
            }
        }
        storedCount += flushBatch(batch);
        return storedCount;
    }

    private int flushBatch(List<MapSqlParameterSource> batch) {
        if (batch.isEmpty()) return 0;
        int count = batch.size();
        jdbcTemplate.batchUpdate(UPSERT_SQL, batch.toArray(MapSqlParameterSource[]::new));
        batch.clear();
        return count;
    }

    public void deactivateMissing(String source, String datasetKey, long runId) {
        jdbcTemplate.update("""
                UPDATE catalog.raw_records
                SET active = FALSE
                WHERE source = :source
                  AND dataset_key = :datasetKey
                  AND last_seen_run_id <> :runId
                  AND active = TRUE
                """, new MapSqlParameterSource()
                .addValue("source", source)
                .addValue("datasetKey", datasetKey)
                .addValue("runId", runId));
    }

    /** Marque comme vues des lignes dont la source n'a pas changé, sans réécrire leur contenu. */
    public int touch(String source, String datasetKey, List<String> externalIds, long runId) {
        if (externalIds == null || externalIds.isEmpty()) return 0;
        return jdbcTemplate.update("""
                UPDATE catalog.raw_records
                SET active = TRUE, last_seen_at = NOW(), last_seen_run_id = :runId
                WHERE source = :source AND dataset_key = :datasetKey AND external_id IN (:externalIds)
                """, new MapSqlParameterSource()
                .addValue("source", source)
                .addValue("datasetKey", datasetKey)
                .addValue("externalIds", externalIds)
                .addValue("runId", runId));
    }

    /** Valeur texte d'un champ du contenu, par identifiant externe, pour les lignes actives qui le portent. */
    public Map<String, String> activePayloadField(String source, String datasetKey, String field) {
        Map<String, String> values = new HashMap<>();
        jdbcTemplate.query("""
                SELECT external_id, payload->>:field AS value
                FROM catalog.raw_records
                WHERE source = :source AND dataset_key = :datasetKey AND active = TRUE
                  AND payload->>:field IS NOT NULL
                """, new MapSqlParameterSource()
                .addValue("source", source)
                .addValue("datasetKey", datasetKey)
                .addValue("field", field),
                resultSet -> { values.put(resultSet.getString("external_id"), resultSet.getString("value")); });
        return values;
    }

    public List<JsonNode> loadActive(String source, String datasetKey) {
        return jdbcTemplate.query("""
                SELECT payload::text
                FROM catalog.raw_records
                WHERE source = :source AND dataset_key = :datasetKey AND active = TRUE
                ORDER BY external_id
                """, new MapSqlParameterSource()
                .addValue("source", source)
                .addValue("datasetKey", datasetKey),
                (resultSet, rowNumber) -> parseJson(resultSet));
    }

    private JsonNode parseJson(ResultSet resultSet) throws SQLException {
        try {
            return objectMapper.readTree(resultSet.getString(1));
        } catch (JsonProcessingException exception) {
            throw new SQLException("Payload catalogue JSON invalide", exception);
        }
    }

    private String externalId(JsonNode node) {
        for (String field : List.of("uuid", "id", "slug", "shipName", "name")) {
            String value = text(node, field);
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    private String text(JsonNode node, String field) {
        if (node == null) {
            return null;
        }
        String value = node.path(field).asText("").trim();
        return value.isEmpty() ? null : value;
    }

    private String toJson(JsonNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException("Impossible de serialiser un record catalogue", exception);
        }
    }
}
