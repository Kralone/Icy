package com.icy.icy_backend.service.wikelo;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Lit l'équipement et les images sur la base de validation migrée fournie. Toute modification est annulée. */
@EnabledIfEnvironmentVariable(named = "CATALOG_TEST_JDBC_URL", matches = ".+")
class WikeloShipOffersDatabaseTest {
    private static final String TIBURON = "5e370ce1-4dc9-4637-8f2f-e5944e049ab2";
    private static final String TEMPEST = "3a5723b0-17f6-4741-b421-43ed7cb7dd29";
    private static final String FULGUR = "4364d2ea-3516-474b-8f45-ae146c120ee7";

    private Connection connection;
    private JdbcTemplate jdbc;
    private NamedParameterJdbcTemplate named;
    private long run;

    @BeforeEach void setup() throws Exception {
        connection = DriverManager.getConnection(System.getenv("CATALOG_TEST_JDBC_URL"),
                System.getenv("CATALOG_TEST_DB_USER"), System.getenv("CATALOG_TEST_DB_PASSWORD"));
        connection.setAutoCommit(false);
        var dataSource = new SingleConnectionDataSource(connection, true);
        jdbc = new JdbcTemplate(dataSource);
        named = new NamedParameterJdbcTemplate(dataSource);
        run = newRun();
    }

    @AfterEach void cleanup() throws Exception {
        if (connection != null) { connection.rollback(); connection.close(); }
    }

    private long newRun() {
        return jdbc.queryForObject(
                "INSERT INTO catalog.sync_runs(operation,status) VALUES('SCRAPE_AND_MAP','SUCCEEDED') RETURNING id", Long.class);
    }

    private void entry(String dataset, String externalId, String family, String name, String imageUrl, boolean fallback,
                       String payload) {
        jdbc.update("""
                INSERT INTO catalog.entries(source,dataset_key,external_id,family,name,image_url,image_is_fallback,
                    source_image_url,source_image_is_fallback,source_payload,last_seen_run_id)
                VALUES('STAR_CITIZEN_WIKI',?,?,?,?,?,?,?,?,CAST(? AS jsonb),?)
                ON CONFLICT (source, external_id) DO UPDATE SET image_url=EXCLUDED.image_url,
                    image_is_fallback=EXCLUDED.image_is_fallback, source_payload=EXCLUDED.source_payload,
                    last_seen_run_id=EXCLUDED.last_seen_run_id, active=TRUE
                """, dataset, externalId, family, name, imageUrl, fallback, imageUrl, fallback, payload, run);
    }

    private String tiburon() throws Exception {
        try (var input = getClass().getResourceAsStream("/wikelo/tiburon-wikelo-loadout-5.0.json")) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test void readsTheLoadoutOfTheExactVariantAndRereadsItAfterASync() throws Exception {
        entry("vehicles", TIBURON, "SHIP", "Tiburon Wikelo War Special", "https://media.example/tiburon.webp", false, tiburon());
        var loadouts = new WikeloShipLoadouts(named, new ObjectMapper());

        Map<String, WikeloShipLoadouts.Loadout> first = loadouts.forVehicles(List.of(TIBURON, "absent-vehicle"));
        assertThat(first).containsOnlyKeys(TIBURON);
        assertThat(first.get(TIBURON).sourceVersion()).isEqualTo("5.0.0-LIVE.13486822");
        assertThat(first.get(TIBURON).items()).extracting(WikeloShipLoadouts.Item::name)
                .contains("Tempest", "FullBlock", "C-07T Cannon");

        // Sans nouvelle synchronisation, la fiche n'est pas relue : la base peut changer sans effet.
        jdbc.update("UPDATE catalog.entries SET source_payload='{}'::jsonb WHERE external_id=?", TIBURON);
        assertThat(loadouts.forVehicles(List.of(TIBURON)).get(TIBURON)).isSameAs(first.get(TIBURON));

        run = newRun();
        jdbc.update("UPDATE catalog.entries SET last_seen_run_id=? WHERE external_id=?", run, TIBURON);
        assertThat(loadouts.forVehicles(List.of(TIBURON)).get(TIBURON))
                .isEqualTo(new WikeloShipLoadouts.Loadout(null, List.of()));

        jdbc.update("UPDATE catalog.entries SET active=FALSE WHERE external_id=?", TIBURON);
        assertThat(loadouts.forVehicles(List.of(TIBURON))).isEmpty();
    }

    @Test void givesCatalogImagesButNeverTheGenericFallback() {
        entry("items", TEMPEST, "SHIP_COMPONENT", "Tempest", "https://media.example/tempest.png", false, "{}");
        entry("items", FULGUR, "SHIP_COMPONENT", "Fulgur", "/assets/images/catalog/catalog-fallback.svg", true, "{}");
        entry("commodities", "wikelo-test-commodity", "COMMODITY", "Savrilium", "https://media.example/metal.png", false, "{}");
        // Image posée à la main par un administrateur sur une fiche que la source laisse sans visuel.
        entry("items", "wikelo-test-metamaterial", "ITEM", "Metamaterial Test #188", "/images/wikelo/metamaterial-188.webp", false, "{}");
        entry("items", "wikelo-test-insecure", "ITEM", "Sans HTTPS", "http://media.example/item.png", false, "{}");
        var images = new WikeloCatalogImages(named);

        assertThat(images.byExternalId(List.of(TEMPEST, FULGUR, "wikelo-test-commodity", "wikelo-test-metamaterial",
                "wikelo-test-insecure", "absent")))
                .isEqualTo(Map.of(TEMPEST, "https://media.example/tempest.png",
                        "wikelo-test-commodity", "https://media.example/metal.png",
                        "wikelo-test-metamaterial", "/images/wikelo/metamaterial-188.webp"));
        assertThat(images.byExternalId(List.of())).isEmpty();
    }
}
