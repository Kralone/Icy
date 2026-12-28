package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.config.CatalogSyncProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class StarCitizenWikiScraperTest {

    @Test
    void fetchesMineableDetailsAndPreservesUnknownVersion() {
        var properties = new CatalogSyncProperties();
        properties.setWikiBaseUrl("https://catalog.test/api");
        var store = mock(CatalogRawStore.class);
        when(store.upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("commodities"), anyList(), org.mockito.ArgumentMatchers.eq(8L)))
                .thenReturn(1);
        var rest = new RestTemplate();
        var server = MockRestServiceServer.bindTo(rest).build();
        String uuid = "fc1ec740-3047-48d8-81f0-396f4c9a90ef";
        server.expect(requestTo("https://catalog.test/api/commodities?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":[{\"uuid\":\"" + uuid + "\",\"is_mineable\":true}]}",
                        org.springframework.http.MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://catalog.test/api/commodities/" + uuid + "?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":{\"uuid\":\"" + uuid + "\",\"systems_grouped\":[]},\"meta\":{\"processed_at\":\"2026-09-19 05:00:10\"}}",
                        org.springframework.http.MediaType.APPLICATION_JSON));
        assertThat(new StarCitizenWikiScraper(properties, store, new ObjectMapper(), rest).scrape("commodities", 8L))
                .isEqualTo(1);
        verify(store).upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("commodities"), org.mockito.ArgumentMatchers.argThat(rows ->
                        rows.getFirst().has("systems_grouped") && !rows.getFirst().has("version")
                                && "2026-09-19T05:00:10Z".equals(rows.getFirst().path("updated_at").asText())),
                org.mockito.ArgumentMatchers.eq(8L));
        server.verify();
    }

    @Test
    void declaresTheProductionConstructorForSpringInjection() throws NoSuchMethodException {
        var constructor = StarCitizenWikiScraper.class.getConstructor(
                CatalogSyncProperties.class,
                CatalogRawStore.class,
                ObjectMapper.class
        );

        assertThat(constructor.isAnnotationPresent(Autowired.class)).isTrue();
    }

    @Test
    void readsWikiJsonAsTextBeforeParsingItWithTheApplicationObjectMapper() {
        CatalogSyncProperties properties = new CatalogSyncProperties();
        properties.setWikiBaseUrl("https://catalog.test/api");
        properties.setPageSize(200);
        properties.setUserAgent("IceForge-Test/1.0");

        CatalogRawStore rawStore = mock(CatalogRawStore.class);
        when(rawStore.upsert(
                org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("vehicles"),
                anyList(),
                org.mockito.ArgumentMatchers.eq(42L)
        )).thenReturn(1);

        RestTemplate restTemplate = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(restTemplate).build();
        server.expect(once(), requestTo("https://catalog.test/api/vehicles?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("User-Agent", "IceForge-Test/1.0"))
                .andRespond(withSuccess("""
                        {
                          "data": [{"uuid": "ship-1", "name": "Test Ship", "images":[{"original_url":"https://images.test/ship.jpg"}]}],
                          "meta": {"last_page": 1}
                        }
                        """, org.springframework.http.MediaType.APPLICATION_JSON));

        StarCitizenWikiScraper scraper = new StarCitizenWikiScraper(
                properties,
                rawStore,
                new ObjectMapper(),
                restTemplate
        );

        assertThat(scraper.scrape("vehicles", 42L)).isEqualTo(1);
        server.verify();
        verify(rawStore).deactivateMissing(CatalogMapper.WIKI_SOURCE, "vehicles", 42L);
    }

    @Test
    void keepsGiverAndSystemsOfMissionsThatGrantABlueprint() {
        var properties = new CatalogSyncProperties();
        properties.setWikiBaseUrl("https://catalog.test/api");
        String granting = "9e21b3ba-2cd0-43c1-bcb7-3c9a6c20f0e1";
        String variant = "f5affede-fed9-4d8b-a1ad-80f29f4ff216";
        var store = mock(CatalogRawStore.class);
        when(store.upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("blueprint_missions"), anyList(), org.mockito.ArgumentMatchers.eq(9L)))
                .thenAnswer(call -> ((java.util.List<?>) call.getArgument(2)).size());
        var rest = new RestTemplate();
        var server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo("https://catalog.test/api/missions?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":[{\"uuid\":\"" + granting + "\",\"title\":\"Assistance needed at [Location]\","
                                + "\"description\":\"long texte\",\"mission_giver\":\"Citizens for Prosperity\","
                                + "\"star_systems\":[\"Pyro\"],\"has_blueprints\":true,"
                                + "\"variants\":[{\"uuid\":\"" + variant + "\",\"link\":\"x\"}]},"
                                + "{\"uuid\":\"091ffb61-7733-4ebe-8cef-66ec15de2320\",\"mission_giver\":\"Wallace Klim\","
                                + "\"star_systems\":[\"Stanton\"],\"has_blueprints\":false}],\"meta\":{\"last_page\":2}}",
                        org.springframework.http.MediaType.APPLICATION_JSON));
        server.expect(once(), requestTo("https://catalog.test/api/missions?page%5Bnumber%5D=2&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":[],\"meta\":{\"last_page\":2}}", org.springframework.http.MediaType.APPLICATION_JSON));

        assertThat(new StarCitizenWikiScraper(properties, store, new ObjectMapper(), rest).scrapeBlueprintMissions(9L)).isEqualTo(1);

        server.verify();
        verify(store).upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("blueprint_missions"), org.mockito.ArgumentMatchers.argThat(rows ->
                        rows.size() == 1
                                && granting.equals(rows.getFirst().path("uuid").asText())
                                && "Citizens for Prosperity".equals(rows.getFirst().path("mission_giver").asText())
                                && "Pyro".equals(rows.getFirst().path("star_systems").path(0).asText())
                                && variant.equals(rows.getFirst().path("variant_uuids").path(0).asText())
                                && !rows.getFirst().has("description")),
                org.mockito.ArgumentMatchers.eq(9L));
        verify(store).deactivateMissing(CatalogMapper.WIKI_SOURCE, "blueprint_missions", 9L);
    }

    @Test
    void rereadsOnlyNewOrChangedBlueprints() throws Exception {
        var properties = new CatalogSyncProperties();
        properties.setWikiBaseUrl("https://catalog.test/api");
        var mapper = new ObjectMapper();
        String known = "280f47b7-8434-410c-b854-380768fdccec";
        String fresh = "348f097c-8318-4e4f-81a5-2c7f0e02d586";
        String knownSummary = "{\"uuid\":\"" + known + "\",\"game_version\":\"5.0.0-LIVE.1\",\"craft_time_seconds\":540}";
        var store = mock(CatalogRawStore.class);
        when(store.activePayloadField(CatalogMapper.WIKI_SOURCE, "blueprints", "summary_digest"))
                .thenReturn(java.util.Map.of(known, StarCitizenWikiScraper.digest(mapper.readTree(knownSummary))));
        when(store.upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("blueprints"), anyList(), org.mockito.ArgumentMatchers.eq(9L)))
                .thenReturn(1);
        when(store.touch(CatalogMapper.WIKI_SOURCE, "blueprints", java.util.List.of(known), 9L)).thenReturn(1);
        var rest = new RestTemplate();
        var server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo("https://catalog.test/api/blueprints?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":[" + knownSummary + ",{\"uuid\":\"" + fresh
                                + "\",\"game_version\":\"5.0.0-LIVE.1\"}],\"meta\":{\"last_page\":1}}",
                        org.springframework.http.MediaType.APPLICATION_JSON));
        server.expect(once(), requestTo("https://catalog.test/api/blueprints/" + fresh + "?page%5Bnumber%5D=1&page%5Bsize%5D=200"))
                .andRespond(withSuccess("{\"data\":{\"uuid\":\"" + fresh + "\",\"game_version\":\"5.0.0-LIVE.1\","
                                + "\"output_name\":\"Testudo Core\",\"aspects\":{\"aspects\":[]},"
                                + "\"unlocking_missions\":[{\"title\":\"x\"}],\"tiers\":[]}}",
                        org.springframework.http.MediaType.APPLICATION_JSON));

        assertThat(new StarCitizenWikiScraper(properties, store, mapper, rest).scrapeBlueprints(9L)).isEqualTo(2);

        server.verify();
        verify(store).upsert(org.mockito.ArgumentMatchers.eq(CatalogMapper.WIKI_SOURCE),
                org.mockito.ArgumentMatchers.eq("blueprints"), org.mockito.ArgumentMatchers.argThat(rows ->
                        rows.size() == 1
                                && fresh.equals(rows.getFirst().path("uuid").asText())
                                && "5.0.0-LIVE.1".equals(rows.getFirst().path("version").asText())
                                && rows.getFirst().has("aspects")
                                && rows.getFirst().path("summary_digest").asText().length() == 64
                                && !rows.getFirst().has("unlocking_missions")
                                && !rows.getFirst().has("tiers")),
                org.mockito.ArgumentMatchers.eq(9L));
        verify(store).touch(CatalogMapper.WIKI_SOURCE, "blueprints", java.util.List.of(known), 9L);
        verify(store).deactivateMissing(CatalogMapper.WIKI_SOURCE, "blueprints", 9L);
    }

    @Test
    void readsGameVersionFromDetailWhenPresent() throws Exception {
        var mapper = new ObjectMapper();
        assertThat(StarCitizenWikiScraper.gameVersion(mapper.readTree(
                "{\"data\":{},\"meta\":{\"resource\":{\"version\":\"4.10.3-LIVE.13165946\"}}}")))
                .isEqualTo("4.10.3-LIVE.13165946");
        assertThat(StarCitizenWikiScraper.gameVersion(mapper.readTree("{\"data\":{\"version\":\"<b>\"}}"))).isNull();
        assertThat(StarCitizenWikiScraper.gameVersion(mapper.readTree("{\"data\":{}}"))).isNull();
    }
}
