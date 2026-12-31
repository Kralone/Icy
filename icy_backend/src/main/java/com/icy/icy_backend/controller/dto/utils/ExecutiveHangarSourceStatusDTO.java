package com.icy.icy_backend.controller.dto.utils;

/**
 * Dernier réglage lu sur le site source, tel qu'il est gardé en base. {@code applied} dit si le minuteur en
 * place est encore celui-ci : il passe à faux après un réglage manuel.
 */
public record ExecutiveHangarSourceStatusDTO(
        String sourceUrl,
        String syncedAt,
        String gameVersion,
        String serverVersion,
        String sourceUpdatedOn,
        String initialOpenTime,
        Long openDurationMs,
        Long closeDurationMs,
        boolean applied
) {
    /** Aucune synchronisation n'a encore eu lieu : seule l'adresse de la source est connue. */
    public static ExecutiveHangarSourceStatusDTO neverSynced(String sourceUrl) {
        return new ExecutiveHangarSourceStatusDTO(sourceUrl, null, null, null, null, null, null, null, false);
    }
}
