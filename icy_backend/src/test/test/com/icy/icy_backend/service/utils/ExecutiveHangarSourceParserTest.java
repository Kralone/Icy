package com.icy.icy_backend.service.utils;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ExecutiveHangarSourceParserTest {
    private static final OffsetDateTime NOW = OffsetDateTime.parse("2026-12-31T15:00:00Z");

    @Test
    void readsTheTimerPublishedBySourceSite() throws IOException {
        ExecutiveHangarSourceTimer timer = ExecutiveHangarSourceParser.parse(
                resource("source-index.html"), resource("source-app.js"), NOW);

        assertThat(timer.initialOpenTime().toInstant())
                .isEqualTo(OffsetDateTime.parse("2026-12-23T23:49:17.924Z").toInstant());
        // Cycle prévu de 185 min plus 279 ms de dérive, partagé au prorata 65/185 comme dans le script.
        assertThat(timer.openDurationMs()).isEqualTo(3_900_098L);
        assertThat(timer.closeDurationMs()).isEqualTo(7_200_181L);
        assertThat(timer.gameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(timer.serverVersion()).isEqualTo("13459838");
        assertThat(timer.sourceUpdatedOn()).isEqualTo(LocalDate.of(2026, 12, 23));
    }

    @Test
    void acceptsDurationsWrittenAsPlainNumbers() {
        String script = """
                const OPEN_DURATION = 3900338;
                const CLOSE_DURATION = 7200623;
                const INITIAL_OPEN_TIME = new Date("2026-02-01T17:09:54.775-05:00");
                """;

        ExecutiveHangarSourceTimer timer = ExecutiveHangarSourceParser.parse("<html></html>", script, NOW);

        assertThat(timer.openDurationMs()).isEqualTo(3_900_338L);
        assertThat(timer.closeDurationMs()).isEqualTo(7_200_623L);
        assertThat(timer.gameVersion()).isNull();
        assertThat(timer.serverVersion()).isNull();
        assertThat(timer.sourceUpdatedOn()).isNull();
    }

    @Test
    void keepsTheVersionWhenTheServerBuildIsNotPublished() {
        String html = "<div class=\"version-info\">Updated January 4, 2027 for Star Citizen Patch 5.0.1-LIVE</div>";
        String script = """
                const DESIGN_ONLINE_MIN  = 65;
                const DESIGN_OFFLINE_MIN = 120;
                const INITIAL_OPEN_TIME = new Date('2026-12-23T19:49:17.924-04:00');
                """;

        ExecutiveHangarSourceTimer timer = ExecutiveHangarSourceParser.parse(html, script, NOW);

        assertThat(timer.gameVersion()).isEqualTo("5.0.1-LIVE");
        assertThat(timer.serverVersion()).isNull();
        assertThat(timer.sourceUpdatedOn()).isEqualTo(LocalDate.of(2027, 1, 4));
        assertThat(timer.openDurationMs()).isEqualTo(3_900_000L);
        assertThat(timer.closeDurationMs()).isEqualTo(7_200_000L);
    }

    @Test
    void refusesAScriptWithoutCycleAnchor() {
        assertThatThrownBy(() -> ExecutiveHangarSourceParser.parse("", "const OPEN_DURATION = 3900338;", NOW))
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("Ancre du cycle introuvable");
    }

    @Test
    void refusesAnAnchorThatIsNotADate() {
        String script = "const INITIAL_OPEN_TIME = new Date('tomorrow');";

        assertThatThrownBy(() -> ExecutiveHangarSourceParser.parse("", script, NOW))
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("illisible");
    }

    @Test
    void refusesImplausibleDurations() {
        String script = """
                const OPEN_DURATION = 39;
                const CLOSE_DURATION = 72;
                const INITIAL_OPEN_TIME = new Date('2026-12-23T19:49:17.924-04:00');
                """;

        assertThatThrownBy(() -> ExecutiveHangarSourceParser.parse("", script, NOW))
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("hors limites");
    }

    @Test
    void refusesAScriptWithoutDurations() {
        String script = "const INITIAL_OPEN_TIME = new Date('2026-12-23T19:49:17.924-04:00');";

        assertThatThrownBy(() -> ExecutiveHangarSourceParser.parse("", script, NOW))
                .isInstanceOf(ExecutiveHangarSourceException.class)
                .hasMessageContaining("Durées du cycle introuvables");
    }

    static String resource(String name) throws IOException {
        try (InputStream input = ExecutiveHangarSourceParserTest.class.getResourceAsStream("/exec-hangar/" + name)) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
