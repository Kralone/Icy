package com.icy.icy_backend.service.craft;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.exception.definition.BadRequestException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Run only on the explicitly supplied migrated validation database. Every change is rolled back. */
@EnabledIfEnvironmentVariable(named = "CATALOG_TEST_JDBC_URL", matches = ".+")
class CraftListDatabaseTest {
    private static final String SWORD = "b04aff42-d892-4ca9-991e-101c869a7caa";
    private static final String HELMET = "0d7c1d0e-52f3-4d8a-9a55-2a2b8a1d3c10";
    private static final String IRON = "32c57a12-5de5-49b1-827a-9fd80278fbc4";

    private Connection connection;
    private JdbcTemplate jdbc;
    private CraftListService service;
    private final List<Object> published = new ArrayList<>();
    private UUID member;

    @BeforeEach
    void setup() throws Exception {
        connection = DriverManager.getConnection(System.getenv("CATALOG_TEST_JDBC_URL"),
                System.getenv("CATALOG_TEST_DB_USER"), System.getenv("CATALOG_TEST_DB_PASSWORD"));
        connection.setAutoCommit(false);
        jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
        ApplicationEventPublisher events = published::add;
        service = new CraftListService(jdbc, new ObjectMapper().findAndRegisterModules(), events);
        member = member("craft-" + UUID.randomUUID().toString().substring(0, 8));
    }

    @AfterEach
    void cleanup() throws Exception {
        if (connection != null) {
            connection.rollback();
            connection.close();
        }
    }

    private UUID member(String name) {
        return jdbc.queryForObject("""
                INSERT INTO core.users(username, discord_id, password, description, specialty)
                VALUES (?, ?, 'hash', 'Bio', 'INDUSTRIE') RETURNING id
                """, UUID.class, name, "discord-" + name);
    }

    @Test
    void aMemberWithoutAListReadsAnEmptyUnsavedOne() {
        CraftList list = service.get(member);

        assertThat(list.saved()).isFalse();
        assertThat(list.version()).isZero();
        assertThat(list.entries()).isEmpty();
        assertThat(list.updatedAt()).isNull();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM core.user_craft_lists WHERE user_id = ?", Long.class, member)).isZero();
    }

    @Test
    void countsAreAddedChangedAndRemovedInOrder() {
        service.setCount(member, SWORD, 2);
        service.setCount(member, HELMET, 1);
        CraftList changed = service.setCount(member, SWORD, 5);

        assertThat(changed.entries()).containsExactly(new CraftList.Entry(SWORD, 5), new CraftList.Entry(HELMET, 1));
        assertThat(changed.version()).isEqualTo(3);
        assertThat(changed.saved()).isTrue();
        assertThat(changed.updatedAt()).isNotNull();

        CraftList removed = service.setCount(member, SWORD, 0);
        assertThat(removed.entries()).containsExactly(new CraftList.Entry(HELMET, 1));
        assertThat(service.get(member)).isEqualTo(removed);
        assertThat(published).containsExactly(
                new CraftListChangedEvent(member, 1), new CraftListChangedEvent(member, 2),
                new CraftListChangedEvent(member, 3), new CraftListChangedEvent(member, 4));
    }

    @Test
    void choicesAndGatheredMaterialsAreKeptAndClearedSeparately() {
        service.setCount(member, SWORD, 1);
        service.setChoice(member, SWORD, List.of(true, false, true));
        service.setGathered(member, IRON, 0.64);

        CraftList list = service.get(member);
        assertThat(list.choices()).containsExactly(Map.entry(SWORD, List.of(true, false, true)));
        assertThat(list.gathered()).containsExactly(Map.entry(IRON, 0.64));

        CraftList cleared = service.clear(member);
        assertThat(cleared.entries()).isEmpty();
        assertThat(cleared.gathered()).isEmpty();
        assertThat(cleared.choices()).containsKey(SWORD);

        assertThat(service.setChoice(member, SWORD, null).choices()).isEmpty();
        service.setGathered(member, IRON, 1.0);
        assertThat(service.setGathered(member, IRON, null).gathered()).isEmpty();
    }

    @Test
    void theBrowserListIsTakenOnlyWhileTheAccountHasNone() {
        CraftList imported = service.importLocal(member,
                List.of(new CraftList.Entry(SWORD, 2), new CraftList.Entry(HELMET, 0), new CraftList.Entry(SWORD, 3)),
                Map.of(SWORD, List.of(true, false)));

        assertThat(imported.saved()).isTrue();
        assertThat(imported.entries()).containsExactly(new CraftList.Entry(SWORD, 5));
        assertThat(imported.choices()).containsEntry(SWORD, List.of(true, false));

        CraftList second = service.importLocal(member, List.of(new CraftList.Entry(HELMET, 9)), Map.of());
        assertThat(second).isEqualTo(imported);
        assertThat(published).hasSize(1);
    }

    @Test
    void anEmptyBrowserListLeavesTheAccountUnsaved() {
        CraftList list = service.importLocal(member, List.of(), Map.of());

        assertThat(list.saved()).isFalse();
        assertThat(published).isEmpty();
    }

    @Test
    void invalidRequestsAreRefused() {
        assertThatThrownBy(() -> service.setCount(member, "plan", 1)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setCount(member, SWORD, -1)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setCount(member, SWORD, 1000)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setChoice(member, SWORD, List.of())).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setChoice(member, SWORD, Arrays.asList(true, null))).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setGathered(member, IRON, -1.0)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.setGathered(member, IRON, Double.NaN)).isInstanceOf(BadRequestException.class);
        assertThat(published).isEmpty();
    }

    @Test
    void theListIsFullAtTwoHundredPlans() {
        for (int index = 0; index < CraftListService.MAX_ENTRIES; index++) {
            service.setCount(member, new UUID(7, index).toString(), 1);
        }

        assertThatThrownBy(() -> service.setCount(member, SWORD, 1)).isInstanceOf(BadRequestException.class);
        assertThat(service.setCount(member, new UUID(7, 0).toString(), 4).entries()).hasSize(CraftListService.MAX_ENTRIES);
    }

    @Test
    void eachMemberHasTheirOwnList() {
        UUID other = member("craft-" + UUID.randomUUID().toString().substring(0, 8));
        service.setCount(member, SWORD, 1);

        assertThat(service.get(other).entries()).isEmpty();
        jdbc.update("DELETE FROM core.users WHERE id = ?", member);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM core.user_craft_lists WHERE user_id = ?", Long.class, member)).isZero();
    }
}
