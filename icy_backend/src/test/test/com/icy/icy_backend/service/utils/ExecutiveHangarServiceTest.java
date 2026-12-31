package com.icy.icy_backend.service.utils;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarConfigDTO;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarSourceStatusDTO;
import com.icy.icy_backend.db.entity.utils.ExecutiveHangarConfig;
import com.icy.icy_backend.db.entity.utils.UexDatasetCache;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.db.repository.utils.ExecutiveHangarConfigRepository;
import com.icy.icy_backend.db.repository.utils.ExecutiveHangarPlayerStatusRepository;
import com.icy.icy_backend.db.repository.utils.UexDatasetCacheRepository;
import com.icy.icy_backend.service.common.MessageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ExecutiveHangarServiceTest {
    private static final ExecutiveHangarSourceTimer SOURCE_TIMER = new ExecutiveHangarSourceTimer(
            OffsetDateTime.parse("2026-12-23T19:49:17.924-04:00"), 3_900_098L, 7_200_181L,
            "5.0.0-LIVE", "13459838", LocalDate.of(2026, 12, 23));

    private final ExecutiveHangarConfigRepository configs = mock(ExecutiveHangarConfigRepository.class);
    private final UexDatasetCacheRepository sourceCache = mock(UexDatasetCacheRepository.class);
    private final MessageService messages = mock(MessageService.class);
    private final AtomicReference<UexDatasetCache> storedCache = new AtomicReference<>();
    private ExecutiveHangarConfig config;
    private ExecutiveHangarService service;

    @BeforeEach
    void setUp() {
        config = new ExecutiveHangarConfig((short) 1, OffsetDateTime.parse("2026-02-01T22:09:54.775Z"), null, null, null);
        when(configs.findById((short) 1)).thenReturn(Optional.of(config));
        when(configs.save(any(ExecutiveHangarConfig.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(sourceCache.findById(ExecutiveHangarService.SOURCE_CACHE_KEY))
                .thenAnswer(invocation -> Optional.ofNullable(storedCache.get()));
        when(sourceCache.save(any(UexDatasetCache.class))).thenAnswer(invocation -> {
            storedCache.set(invocation.getArgument(0));
            return invocation.getArgument(0);
        });
        when(messages.buildResponse(any(String.class), any())).thenAnswer(invocation -> ResponseEntity.ok(
                new MessageResponse<>(HttpStatus.OK, "OK", "OK", 2000, invocation.getArgument(1))));
        service = new ExecutiveHangarService(
                configs, mock(ExecutiveHangarPlayerStatusRepository.class), mock(UserRepository.class),
                sourceCache, new ObjectMapper().findAndRegisterModules(), messages);
    }

    @Test
    void beforeAnySyncTheHistoricalDurationsAreServedWithoutVersion() {
        ExecutiveHangarConfigDTO dto = service.getConfig().getBody().getData();

        assertThat(dto.getOpenDurationMs()).isEqualTo(3_900_338L);
        assertThat(dto.getCloseDurationMs()).isEqualTo(7_200_623L);
        assertThat(dto.getGameVersion()).isNull();
        assertThat(dto.getSyncedAt()).isNull();
    }

    @Test
    void aSyncMovesTheAnchorAndKeepsDurationsAndGameVersion() {
        UUID actor = UUID.randomUUID();

        ExecutiveHangarConfigDTO dto = service.applySourceTimer(SOURCE_TIMER, "https://exec.xyxyll.com/", actor);

        assertThat(OffsetDateTime.parse(dto.getInitialOpenTime()).toInstant())
                .isEqualTo(OffsetDateTime.parse("2026-12-23T23:49:17.924Z").toInstant());
        assertThat(config.getUpdatedByUserId()).isEqualTo(actor);
        assertThat(dto.getOpenDurationMs()).isEqualTo(3_900_098L);
        assertThat(dto.getCloseDurationMs()).isEqualTo(7_200_181L);
        assertThat(dto.getGameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(dto.getServerVersion()).isEqualTo("13459838");
        assertThat(dto.getSourceUpdatedOn()).isEqualTo("2026-12-23");
        assertThat(dto.getSourceUrl()).isEqualTo("https://exec.xyxyll.com/");
        assertThat(dto.getSyncedAt()).isNotNull();

        ArgumentCaptor<UexDatasetCache> saved = ArgumentCaptor.forClass(UexDatasetCache.class);
        verify(sourceCache).save(saved.capture());
        assertThat(saved.getValue().getDatasetKey()).isEqualTo("exec_hangar_timer");
        assertThat(saved.getValue().getGameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(saved.getValue().getItemCount()).isEqualTo(1);

        ExecutiveHangarConfigDTO reread = service.getConfig().getBody().getData();
        assertThat(reread.getGameVersion()).isEqualTo("5.0.0-LIVE");
    }

    @Test
    void aManualSettingAfterASyncKeepsTheDurationsButDropsTheGameVersion() {
        service.applySourceTimer(SOURCE_TIMER, "https://exec.xyxyll.com/", null);

        service.setNextOnline(OffsetDateTime.now().plusHours(2), UUID.randomUUID());
        ExecutiveHangarConfigDTO dto = service.getConfig().getBody().getData();

        assertThat(dto.getOpenDurationMs()).isEqualTo(3_900_098L);
        assertThat(dto.getCloseDurationMs()).isEqualTo(7_200_181L);
        assertThat(dto.getGameVersion()).isNull();
        assertThat(dto.getSourceUrl()).isNull();
        assertThat(dto.getSyncedAt()).isNull();
        verify(messages).buildResponse(eq("exec.hangar.config.updated"), any(ExecutiveHangarConfigDTO.class));
    }

    @Test
    void theSourceStatusOnlyNamesTheSourceBeforeAnySync() {
        ExecutiveHangarSourceStatusDTO status = service.sourceStatus("https://exec.xyxyll.com/").getBody().getData();

        assertThat(status.sourceUrl()).isEqualTo("https://exec.xyxyll.com/");
        assertThat(status.syncedAt()).isNull();
        assertThat(status.gameVersion()).isNull();
        assertThat(status.openDurationMs()).isNull();
        assertThat(status.applied()).isFalse();
    }

    @Test
    void theSourceStatusKeepsTheLastReadingAndTellsWhenAManualSettingReplacedIt() {
        service.applySourceTimer(SOURCE_TIMER, "https://exec.xyxyll.com/", null);

        ExecutiveHangarSourceStatusDTO synced = service.sourceStatus("https://autre.example/").getBody().getData();
        assertThat(synced.sourceUrl()).isEqualTo("https://exec.xyxyll.com/");
        assertThat(synced.syncedAt()).isNotNull();
        assertThat(synced.gameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(synced.serverVersion()).isEqualTo("13459838");
        assertThat(synced.sourceUpdatedOn()).isEqualTo("2026-12-23");
        assertThat(OffsetDateTime.parse(synced.initialOpenTime()).toInstant())
                .isEqualTo(OffsetDateTime.parse("2026-12-23T23:49:17.924Z").toInstant());
        assertThat(synced.openDurationMs()).isEqualTo(3_900_098L);
        assertThat(synced.closeDurationMs()).isEqualTo(7_200_181L);
        assertThat(synced.applied()).isTrue();

        service.setNextOnline(OffsetDateTime.now().plusHours(2), UUID.randomUUID());
        ExecutiveHangarSourceStatusDTO overridden = service.sourceStatus("https://exec.xyxyll.com/").getBody().getData();
        assertThat(overridden.gameVersion()).isEqualTo("5.0.0-LIVE");
        assertThat(overridden.applied()).isFalse();
    }
}
