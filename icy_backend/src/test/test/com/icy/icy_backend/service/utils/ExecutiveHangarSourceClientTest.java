package com.icy.icy_backend.service.utils;

import com.icy.icy_backend.config.CatalogSyncProperties;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class ExecutiveHangarSourceClientTest {
    private static final String SOURCE = "https://exec.xyxyll.com/";

    @Test
    void downloadsThePageThenTheScriptItDeclares() throws IOException {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo(SOURCE)).andExpect(method(HttpMethod.GET))
                .andExpect(header("User-Agent", "IceForge/1.0 (https://iceforge.fr)"))
                .andRespond(withSuccess(ExecutiveHangarSourceParserTest.resource("source-index.html"), MediaType.TEXT_HTML));
        server.expect(once(), requestTo(SOURCE + "app.js")).andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(ExecutiveHangarSourceParserTest.resource("source-app.js"),
                        MediaType.parseMediaType("application/javascript")));

        ExecutiveHangarSourceTimer timer = new ExecutiveHangarSourceClient(SOURCE, "app.js", new CatalogSyncProperties(), rest).fetch();

        server.verify();
        assertThat(timer.gameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(timer.openDurationMs()).isEqualTo(3_900_098L);
    }

    @Test
    void neverCallsAnAddressNamedByThePage() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        String html = """
                <script src="https://cdn.example.org/bootstrap.js"></script>
                <script src="/js/elsewhere.js"></script>
                """;
        server.expect(once(), requestTo(SOURCE)).andRespond(withSuccess(html, MediaType.TEXT_HTML));
        server.expect(once(), requestTo(SOURCE + "timer.js")).andRespond(withSuccess("""
                const OPEN_DURATION = 3900338;
                const CLOSE_DURATION = 7200623;
                const INITIAL_OPEN_TIME = new Date('2026-12-23T19:49:17.924-04:00');
                """, MediaType.TEXT_PLAIN));

        ExecutiveHangarSourceTimer timer =
                new ExecutiveHangarSourceClient(SOURCE, "timer.js", new CatalogSyncProperties(), rest).fetch();

        server.verify();
        assertThat(timer.closeDurationMs()).isEqualTo(7_200_623L);
    }

    @Test
    void readsATimerWrittenInThePageItself() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        String html = """
                <div class="version-info">Updated January 4, 2027 for Star Citizen Patch 5.0.1-LIVE</div>
                <script>
                const OPEN_DURATION = 3900338;
                const CLOSE_DURATION = 7200623;
                const INITIAL_OPEN_TIME = new Date('2026-12-23T19:49:17.924-04:00');
                </script>
                """;
        server.expect(once(), requestTo(SOURCE)).andRespond(withSuccess(html, MediaType.TEXT_HTML));

        ExecutiveHangarSourceTimer timer =
                new ExecutiveHangarSourceClient(SOURCE, "app.js", new CatalogSyncProperties(), rest).fetch();

        server.verify();
        assertThat(timer.gameVersion()).isEqualTo("5.0.1-LIVE");
        assertThat(timer.openDurationMs()).isEqualTo(3_900_338L);
    }

    @Test
    void doesNotFollowARedirect() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo(SOURCE)).andRespond(withStatus(HttpStatus.FOUND)
                .header("Location", "https://elsewhere.example.org/"));

        assertThatThrownBy(() -> new ExecutiveHangarSourceClient(SOURCE, "app.js", new CatalogSyncProperties(), rest).fetch())
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("Réponse inattendue (302)");
        server.verify();
    }

    @Test
    void reportsAnUnreachableSource() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo(SOURCE)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));

        assertThatThrownBy(() -> new ExecutiveHangarSourceClient(SOURCE, "app.js", new CatalogSyncProperties(), rest).fetch())
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("Source injoignable");
    }

    @Test
    void reportsAPageWhoseScriptNoLongerHoldsTheTimer() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer server = MockRestServiceServer.bindTo(rest).build();
        server.expect(once(), requestTo(SOURCE)).andRespond(withSuccess("<script src=\"app.js\"></script>", MediaType.TEXT_HTML));
        server.expect(once(), requestTo(SOURCE + "app.js")).andRespond(withSuccess("console.log('moved');", MediaType.TEXT_PLAIN));

        assertThatThrownBy(() -> new ExecutiveHangarSourceClient(SOURCE, "app.js", new CatalogSyncProperties(), rest).fetch())
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("Script du minuteur introuvable");
    }
}
