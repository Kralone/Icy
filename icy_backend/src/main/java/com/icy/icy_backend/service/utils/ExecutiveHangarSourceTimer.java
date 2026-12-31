package com.icy.icy_backend.service.utils;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/** Réglage du minuteur lu sur le site source : ancre du cycle, durées et version du jeu annoncée. */
public record ExecutiveHangarSourceTimer(
        OffsetDateTime initialOpenTime,
        long openDurationMs,
        long closeDurationMs,
        String gameVersion,
        String serverVersion,
        LocalDate sourceUpdatedOn
) {
}
