package com.icy.icy_backend.service.craft;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.service.catalog.CatalogRawStore;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.io.InputStream;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Run only on the explicitly supplied migrated validation database. Every change is rolled back. */
@EnabledIfEnvironmentVariable(named = "CATALOG_TEST_JDBC_URL", matches = ".+")
class CraftBlueprintDatabaseTest {
    private static final String WIKI = "STAR_CITIZEN_WIKI";
    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private Connection connection;
    private JdbcTemplate jdbc;
    private CatalogRawStore rawStore;
    private CraftBlueprintService service;
    private long run;

    @BeforeEach
    void setup() throws Exception {
        connection = DriverManager.getConnection(System.getenv("CATALOG_TEST_JDBC_URL"),
                System.getenv("CATALOG_TEST_DB_USER"), System.getenv("CATALOG_TEST_DB_PASSWORD"));
        connection.setAutoCommit(false);
        var dataSource = new SingleConnectionDataSource(connection, true);
        jdbc = new JdbcTemplate(dataSource);
        var named = new NamedParameterJdbcTemplate(dataSource);
        rawStore = new CatalogRawStore(named, mapper);
        service = new CraftBlueprintService(named, mapper);
        run = newRun();
        jdbc.update("UPDATE catalog.raw_records SET active = FALSE WHERE source = ? AND dataset_key IN ('blueprints', 'blueprint_missions')", WIKI);
        List<JsonNode> plans = new ArrayList<>();
        try (InputStream stream = getClass().getResourceAsStream("/craft/blueprints.json")) {
            mapper.readTree(stream).forEach(plans::add);
        }
        assertThat(rawStore.upsert(WIKI, "blueprints", plans, run)).isEqualTo(5);
    }

    @AfterEach
    void cleanup() throws Exception {
        if (connection != null) {
            connection.rollback();
            connection.close();
        }
    }

    @Test
    void readsPlansWithCatalogImagesAndMaterialEntries() {
        long item = entry("26838ca7-418a-47d2-8429-7339ebbb8993", "items", "SHIP_WEAPON", "Omnisky III Cannon", "/images/omnisky.webp");
        long ore = entry("fc1ec740-3047-48d8-81f0-396f4c9a90ef", "commodities", "ITEM", "Agricium", "/images/agricium.webp");
        assertThat(item).isPositive();

        var catalog = service.catalog();

        assertThat(catalog.blueprints()).hasSize(4);
        assertThat(catalog.gameVersion()).isEqualTo("5.0.0-LIVE.13486822");
        var cannon = catalog.blueprints().stream().filter(plan -> plan.name().equals("Omnisky III Cannon")).findFirst().orElseThrow();
        assertThat(cannon.imageUrl()).isEqualTo("/images/omnisky.webp");
        assertThat(cannon.manufacturer()).isEqualTo("Test");
        var agricium = catalog.materials().get(cannon.slots().getFirst().material());
        assertThat(agricium.catalogEntryId()).isEqualTo(ore);
        assertThat(agricium.imageUrl()).isEqualTo("/images/agricium.webp");
    }

    @Test
    void unchangedPlansStayActiveWhenTouchedAndMissingOnesAreRetired() {
        String cannon = "280f47b7-8434-410c-b854-380768fdccec";
        jdbc.update("UPDATE catalog.raw_records SET payload = payload || '{\"summary_digest\":\"abc\"}'::jsonb "
                + "WHERE source = ? AND dataset_key = 'blueprints' AND external_id = ?", WIKI, cannon);
        assertThat(rawStore.activePayloadField(WIKI, "blueprints", "summary_digest")).containsExactly(java.util.Map.entry(cannon, "abc"));

        long next = newRun();
        assertThat(rawStore.touch(WIKI, "blueprints", List.of(cannon), next)).isEqualTo(1);
        rawStore.deactivateMissing(WIKI, "blueprints", next);

        assertThat(service.catalog().blueprints()).extracting(CraftBlueprintService.Blueprint::name)
                .containsExactly("Omnisky III Cannon");
    }

    @Test
    void followsEveryPageWrittenByARunningSync() throws Exception {
        var live = new CraftBlueprintService(new NamedParameterJdbcTemplate(new SingleConnectionDataSource(connection, true)), mapper, 0);
        String cannon = "280f47b7-8434-410c-b854-380768fdccec";
        assertThat(live.catalog().blueprints()).extracting(CraftBlueprintService.Blueprint::name).contains("Breton");

        // Première page de la synchronisation suivante : un plan inchangé est confirmé, puis la page est demandée.
        long next = newRun();
        rawStore.touch(WIKI, "blueprints", List.of(cannon), next);
        assertThat(live.catalog().blueprints()).extracting(CraftBlueprintService.Blueprint::name).contains("Breton");

        // Page suivante : un plan existant est modifié sans ajout ni retrait.
        com.fasterxml.jackson.databind.node.ObjectNode breton = null;
        try (InputStream stream = getClass().getResourceAsStream("/craft/blueprints.json")) {
            for (JsonNode plan : mapper.readTree(stream)) {
                if ("Breton".equals(plan.path("output_name").asText())) breton = plan.deepCopy();
            }
        }
        breton.put("output_name", "Breton II");
        rawStore.upsert(WIKI, "blueprints", List.of(breton), next);

        assertThat(live.catalog().blueprints()).extracting(CraftBlueprintService.Blueprint::name)
                .contains("Breton II").doesNotContain("Breton");
    }

    @Test
    void followsMissionGiversImportedAfterThePlans() throws Exception {
        var live = new CraftBlueprintService(new NamedParameterJdbcTemplate(new SingleConnectionDataSource(connection, true)), mapper, 0);
        assertThat(live.catalog().missions().getFirst().giver()).isNull();

        // Les missions sont lues juste après les plans, dans la même synchronisation.
        rawStore.upsert(WIKI, "blueprint_missions", List.of(mapper.readTree("""
                {"uuid": "24ac3c24-ed16-43f5-bb1c-626f0261fcb5", "mission_giver": "Foxwell Enforcement",
                 "star_systems": ["Stanton"], "variant_uuids": []}
                """)), run);

        var mission = live.catalog().missions().getFirst();
        assertThat(mission.giver()).isEqualTo("Foxwell Enforcement");
        assertThat(mission.systems()).containsExactly("Stanton");

        // Une mission retirée du jeu ne laisse pas son donneur derrière elle.
        rawStore.deactivateMissing(WIKI, "blueprint_missions", newRun());
        assertThat(live.catalog().missions().getFirst().giver()).isNull();
    }

    @Test
    void followsCatalogEntriesPublishedOrCorrectedAfterThePlans() {
        var live = new CraftBlueprintService(new NamedParameterJdbcTemplate(new SingleConnectionDataSource(connection, true)), mapper, 0);
        jdbc.update("UPDATE catalog.entries SET active = FALSE WHERE source = ? AND external_id = ?", WIKI,
                "26838ca7-418a-47d2-8429-7339ebbb8993");
        assertThat(cannonImage(live)).isNull();

        // Les objets sont publiés après la lecture des plans.
        long item = entry("26838ca7-418a-47d2-8429-7339ebbb8993", "items", "SHIP_WEAPON", "Omnisky III Cannon", "/images/omnisky.webp");
        assertThat(cannonImage(live)).isEqualTo("/images/omnisky.webp");

        // Une image est corrigée hors synchronisation.
        jdbc.update("UPDATE catalog.entries SET image_url = '/images/corrigee.webp' WHERE id = ?", item);
        assertThat(cannonImage(live)).isEqualTo("/images/corrigee.webp");
    }

    private static String cannonImage(CraftBlueprintService service) {
        return service.catalog().blueprints().stream().filter(plan -> plan.name().equals("Omnisky III Cannon"))
                .findFirst().orElseThrow().imageUrl();
    }

    private long newRun() {
        return jdbc.queryForObject(
                "INSERT INTO catalog.sync_runs(operation,status) VALUES('SCRAPE_AND_MAP','SUCCEEDED') RETURNING id", Long.class);
    }

    private long entry(String external, String dataset, String family, String name, String image) {
        return jdbc.queryForObject("INSERT INTO catalog.entries(source,dataset_key,external_id,family,name,manufacturer,"
                + "image_url,source_image_url,source_image_is_fallback,source_payload,last_seen_run_id) "
                + "VALUES('STAR_CITIZEN_WIKI',?,?,?,?,'Test',?,?,FALSE,'{}',?) "
                + "ON CONFLICT (source, external_id) DO UPDATE SET image_url = EXCLUDED.image_url, "
                + "image_is_fallback = FALSE, manufacturer = EXCLUDED.manufacturer, active = TRUE RETURNING id",
                Long.class, dataset, external, family, name, image, image, run);
    }
}
