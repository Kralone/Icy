package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.icy.icy_backend.config.CatalogSyncProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

@Service
public class StarCitizenWikiScraper {
    private static final List<String> DATASETS = List.of("vehicles", "items", "locations", "commodities");
    public static final String BLUEPRINTS = "blueprints";
    /** Missions qui donnent un plan : donneur de mission et systèmes, que la fiche d'un plan ne porte pas. */
    public static final String BLUEPRINT_MISSIONS = "blueprint_missions";
    /** Empreinte de la ligne de liste, enregistrée avec la fiche pour ne relire que les plans modifiés. */
    static final String SUMMARY_DIGEST = "summary_digest";
    private static final List<String> BLUEPRINT_FIELDS = List.of(
            "uuid", "key", "output_item_uuid", "output_name", "output", "craft_time_seconds",
            "is_available_by_default", "dismantle", "dismantle_returns", "aspects",
            "unlocking_missions_grouped", "web_url");

    private final CatalogSyncProperties properties;
    private final CatalogRawStore rawStore;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;

    @Autowired
    public StarCitizenWikiScraper(
            CatalogSyncProperties properties,
            CatalogRawStore rawStore,
            ObjectMapper objectMapper
    ) {
        this(properties, rawStore, objectMapper, new RestTemplate());
    }

    StarCitizenWikiScraper(
            CatalogSyncProperties properties,
            CatalogRawStore rawStore,
            ObjectMapper objectMapper,
            RestTemplate restTemplate
    ) {
        this.properties = properties;
        this.rawStore = rawStore;
        this.objectMapper = objectMapper;
        this.restTemplate = restTemplate;
    }

    public List<String> datasets() {
        return DATASETS;
    }

    public int scrape(String datasetKey, long runId) {
        if (!DATASETS.contains(datasetKey)) {
            throw new IllegalArgumentException("Dataset Star Citizen Wiki inconnu: " + datasetKey);
        }

        int page = 1;
        int lastPage = 1;
        int imported = 0;
        List<JsonNode> vehicles = new ArrayList<>();
        do {
            JsonNode root = fetchPage(datasetKey, page);
            JsonNode data = root.path("data");
            if (!data.isArray() || (page == 1 && data.isEmpty())) {
                throw new IllegalStateException("Reponse vide ou invalide pour " + datasetKey + " page " + page);
            }

            List<JsonNode> records = new ArrayList<>(data.size());
            for (JsonNode record : data) {
                if ("commodities".equals(datasetKey) && record.path("is_mineable").asBoolean(false)) {
                    String uuid = record.path("uuid").asText("");
                    if (!uuid.matches("[0-9a-fA-F-]{36}")) throw new IllegalStateException("UUID minerai invalide");
                    JsonNode detail = fetchPage("commodities/" + uuid, 1);
                    record = detail.path("data");
                    if (!record.isObject() || !uuid.equals(record.path("uuid").asText())) {
                        throw new IllegalStateException("Fiche minerai invalide : " + uuid);
                    }
                    String processed = detail.path("meta").path("processed_at").asText("");
                    if (!processed.isBlank()) ((com.fasterxml.jackson.databind.node.ObjectNode) record)
                            .put("updated_at", processed.replace(' ', 'T') + "Z");
                    String gameVersion = gameVersion(detail);
                    if (gameVersion != null) ((com.fasterxml.jackson.databind.node.ObjectNode) record).put("version", gameVersion);
                }
                if ("commodities".equals(datasetKey) && properties.getWikiVersion() != null
                        && !properties.getWikiVersion().isBlank()) {
                    ((com.fasterxml.jackson.databind.node.ObjectNode) record).put("version", properties.getWikiVersion());
                }
                records.add(record);
            }
            if ("vehicles".equals(datasetKey)) vehicles.addAll(records);
            else imported += rawStore.upsert(CatalogMapper.WIKI_SOURCE, datasetKey, records, runId);
            lastPage = Math.max(1, root.path("meta").path("last_page").asInt(1));
            page++;
        } while (page <= lastPage);

        if ("vehicles".equals(datasetKey)) {
            var enrichment = new WikiVehicleEnrichment(restTemplate, properties.getUserAgent());
            for (int i = 0; i < vehicles.size(); i++) {
                JsonNode vehicle = vehicles.get(i);
                if (WikiVehicleEnrichment.isSpecial(vehicle)) {
                    String uuid = vehicle.path("uuid").asText();
                    if (!uuid.matches("[0-9a-fA-F-]{36}")) throw new IllegalStateException("UUID véhicule invalide");
                    JsonNode detail = fetchPage("vehicles/" + uuid, 1).path("data");
                    if (!detail.isObject() || !uuid.equals(detail.path("uuid").asText()))
                        throw new IllegalStateException("Fiche véhicule invalide : " + uuid);
                    vehicles.set(i, detail);
                }
            }
            enrichment.enrich(vehicles);
            imported = rawStore.upsert(CatalogMapper.WIKI_SOURCE, datasetKey, vehicles, runId);
        }

        if (imported == 0) {
            throw new IllegalStateException("Le scan Wiki n'a importe aucun record pour " + datasetKey);
        }
        rawStore.deactivateMissing(CatalogMapper.WIKI_SOURCE, datasetKey, runId);
        return imported;
    }

    /**
     * Plans de fabrication. La liste paginée suffit à repérer ce qui a changé : la fiche détaillée
     * (effets de la qualité, missions) n'est relue que pour un plan nouveau ou modifié.
     */
    public int scrapeBlueprints(long runId) {
        Map<String, String> known = rawStore.activePayloadField(CatalogMapper.WIKI_SOURCE, BLUEPRINTS, SUMMARY_DIGEST);
        int page = 1;
        int lastPage = 1;
        int imported = 0;
        do {
            JsonNode root = fetchPage(BLUEPRINTS, page);
            JsonNode data = root.path("data");
            if (!data.isArray() || (page == 1 && data.isEmpty())) {
                throw new IllegalStateException("Reponse vide ou invalide pour les plans de fabrication page " + page);
            }
            List<JsonNode> changed = new ArrayList<>();
            List<String> unchanged = new ArrayList<>();
            for (JsonNode summary : data) {
                String uuid = summary.path("uuid").asText("");
                if (!uuid.matches("[0-9a-fA-F-]{36}")) throw new IllegalStateException("UUID plan de fabrication invalide");
                String digest = digest(summary);
                if (digest.equals(known.get(uuid))) {
                    unchanged.add(uuid);
                    continue;
                }
                JsonNode detail = fetchPage(BLUEPRINTS + "/" + uuid, 1).path("data");
                if (!detail.isObject() || !uuid.equals(detail.path("uuid").asText())) {
                    throw new IllegalStateException("Fiche plan de fabrication invalide : " + uuid);
                }
                changed.add(blueprintRecord(detail, digest));
            }
            imported += rawStore.upsert(CatalogMapper.WIKI_SOURCE, BLUEPRINTS, changed, runId);
            imported += rawStore.touch(CatalogMapper.WIKI_SOURCE, BLUEPRINTS, unchanged, runId);
            lastPage = Math.max(1, root.path("meta").path("last_page").asInt(1));
            page++;
        } while (page <= lastPage);

        if (imported == 0) {
            throw new IllegalStateException("Le scan Wiki n'a importe aucun plan de fabrication");
        }
        rawStore.deactivateMissing(CatalogMapper.WIKI_SOURCE, BLUEPRINTS, runId);
        return imported;
    }

    /**
     * Donneur et systèmes des missions qui débloquent un plan. La liste des missions les donne sans requête par mission ;
     * seules les missions à plan sont gardées, avec leurs variantes, qu'un plan peut citer à la place de la mission.
     */
    public int scrapeBlueprintMissions(long runId) {
        int page = 1;
        int lastPage = 1;
        int imported = 0;
        do {
            JsonNode root = fetchPage("missions", page);
            JsonNode data = root.path("data");
            if (!data.isArray() || (page == 1 && data.isEmpty())) {
                throw new IllegalStateException("Reponse vide ou invalide pour les missions page " + page);
            }
            List<JsonNode> records = new ArrayList<>();
            for (JsonNode mission : data) {
                String uuid = mission.path("uuid").asText("");
                if (!mission.path("has_blueprints").asBoolean(false) || !uuid.matches("[0-9a-fA-F-]{36}")) continue;
                ObjectNode record = objectMapper.createObjectNode();
                record.put("uuid", uuid);
                if (mission.path("mission_giver").isTextual()) record.put("mission_giver", mission.path("mission_giver").asText());
                if (mission.path("star_systems").isArray()) record.set("star_systems", mission.path("star_systems"));
                ArrayNode variants = record.putArray("variant_uuids");
                for (JsonNode variant : mission.path("variants")) {
                    String variantUuid = variant.path("uuid").asText("");
                    if (variantUuid.matches("[0-9a-fA-F-]{36}")) variants.add(variantUuid);
                }
                records.add(record);
            }
            imported += rawStore.upsert(CatalogMapper.WIKI_SOURCE, BLUEPRINT_MISSIONS, records, runId);
            lastPage = Math.max(1, root.path("meta").path("last_page").asInt(1));
            page++;
        } while (page <= lastPage);

        if (imported == 0) {
            throw new IllegalStateException("Le scan Wiki n'a importe aucune mission a plan de fabrication");
        }
        rawStore.deactivateMissing(CatalogMapper.WIKI_SOURCE, BLUEPRINT_MISSIONS, runId);
        return imported;
    }

    /** Garde les champs utiles à l'outil de craft ; les listes redondantes de la fiche (jusqu'à 110 missions) sont écartées. */
    private ObjectNode blueprintRecord(JsonNode detail, String digest) {
        ObjectNode record = objectMapper.createObjectNode();
        for (String field : BLUEPRINT_FIELDS) {
            if (detail.hasNonNull(field)) record.set(field, detail.get(field));
        }
        String version = detail.path("game_version").asText("").trim();
        if (!version.isEmpty() && version.length() <= 80) record.put("version", version);
        record.put(SUMMARY_DIGEST, digest);
        return record;
    }

    static String digest(JsonNode summary) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(summary.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 indisponible", exception);
        }
    }

    /** Version du jeu annoncée par l'API (ex. 4.10.3-LIVE.13165946), limitée à la colonne source_version. */
    static String gameVersion(JsonNode detail) {
        for (JsonNode candidate : List.of(detail.path("data").path("version"),
                detail.path("meta").path("version"), detail.path("meta").path("resource").path("version"))) {
            String value = candidate.isTextual() ? candidate.asText().trim() : "";
            if (!value.isEmpty() && value.length() <= 40 && value.matches("[0-9A-Za-z.\\-_]+")) return value;
        }
        return null;
    }

    private JsonNode fetchPage(String datasetKey, int page) {
        String baseUrl = properties.getWikiBaseUrl().replaceAll("/+$", "");
        int pageSize = Math.max(1, Math.min(200, properties.getPageSize()));
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(baseUrl + "/" + datasetKey)
                .queryParam("page[number]", page)
                .queryParam("page[size]", pageSize);
        if (properties.getWikiVersion() != null && !properties.getWikiVersion().isBlank())
            builder.queryParam("version", properties.getWikiVersion());
        URI url = builder.build()
                .encode()
                .toUri();

        HttpHeaders headers = new HttpHeaders();
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        headers.set(HttpHeaders.USER_AGENT, properties.getUserAgent());
        ResponseEntity<String> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                new HttpEntity<>(headers),
                String.class
        );
        if (!response.getStatusCode().is2xxSuccessful()
                || response.getBody() == null
                || response.getBody().isBlank()) {
            throw new IllegalStateException("Star Citizen Wiki indisponible pour " + datasetKey + " page " + page);
        }
        try {
            return objectMapper.readTree(response.getBody());
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException(
                    "Reponse JSON Star Citizen Wiki invalide pour " + datasetKey + " page " + page,
                    exception
            );
        }
    }
}
