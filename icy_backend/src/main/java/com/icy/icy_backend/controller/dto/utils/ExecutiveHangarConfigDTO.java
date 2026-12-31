package com.icy.icy_backend.controller.dto.utils;

import com.icy.icy_backend.db.entity.utils.ExecutiveHangarConfig;
import lombok.Getter;

import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

@Getter
public class ExecutiveHangarConfigDTO {
    // ISO with offset so the browser parses consistently (no local-time ambiguity).
    private final String initialOpenTime;
    private final String updatedAt;
    private final UUID updatedByUserId;
    private final long openDurationMs;
    private final long closeDurationMs;
    /** Renseignés seulement quand le minuteur en place est celui du site source. */
    private final String gameVersion;
    private final String serverVersion;
    private final String sourceUpdatedOn;
    private final String sourceUrl;
    private final String syncedAt;

    public ExecutiveHangarConfigDTO(ExecutiveHangarConfig config, long openDurationMs, long closeDurationMs) {
        this(config, openDurationMs, closeDurationMs, null, null, null, null, null);
    }

    public ExecutiveHangarConfigDTO(
            ExecutiveHangarConfig config,
            long openDurationMs,
            long closeDurationMs,
            String gameVersion,
            String serverVersion,
            String sourceUpdatedOn,
            String sourceUrl,
            OffsetDateTime syncedAt
    ) {
        this.initialOpenTime = toIsoOffset(config.getInitialOpenTime());
        this.updatedAt = toIsoOffset(config.getUpdatedAt());
        this.updatedByUserId = config.getUpdatedByUserId();
        this.openDurationMs = openDurationMs;
        this.closeDurationMs = closeDurationMs;
        this.gameVersion = gameVersion;
        this.serverVersion = serverVersion;
        this.sourceUpdatedOn = sourceUpdatedOn;
        this.sourceUrl = sourceUrl;
        this.syncedAt = toIsoOffset(syncedAt);
    }

    private static String toIsoOffset(OffsetDateTime value) {
        if (value == null) return null;
        return value.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    }
}
