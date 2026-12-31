package com.icy.icy_backend.service.utils;

import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarConfigDTO;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarPlayerStatusDTO;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarSourceStatusDTO;
import com.icy.icy_backend.db.entity.utils.ExecutiveHangarConfig;
import com.icy.icy_backend.db.entity.utils.ExecutiveHangarPlayerStatus;
import com.icy.icy_backend.db.entity.utils.UexDatasetCache;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.db.repository.utils.ExecutiveHangarConfigRepository;
import com.icy.icy_backend.db.repository.utils.ExecutiveHangarPlayerStatusRepository;
import com.icy.icy_backend.db.repository.utils.UexDatasetCacheRepository;
import com.icy.icy_backend.exception.definition.ResourceNotFoundException;
import com.icy.icy_backend.service.common.MessageService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class ExecutiveHangarService {
    private static final short SINGLE_CONFIG_ID = 1;
    // Reference shared publicly (originally -05:00). Store as an instant.
    private static final OffsetDateTime DEFAULT_NEXT_ONLINE = OffsetDateTime.parse("2026-02-01T17:09:54.775-05:00");
    /** Durées utilisées tant qu'aucune synchronisation n'a eu lieu. */
    static final long DEFAULT_OPEN_DURATION_MS = 3_900_338L;
    static final long DEFAULT_CLOSE_DURATION_MS = 7_200_623L;
    /**
     * Dernier réglage lu sur le site source. Il est rangé dans le cache des sources (une ligne par jeu de
     * données, contenu JSON, date de collecte) : la clé n'est pas un jeu de données UEX, la bibliothèque des
     * sources la lit donc par {@link #sourceStatus(String)}.
     */
    static final String SOURCE_CACHE_KEY = "exec_hangar_timer";

    private final ExecutiveHangarConfigRepository configRepository;
    private final ExecutiveHangarPlayerStatusRepository playerStatusRepository;
    private final UserRepository userRepository;
    private final UexDatasetCacheRepository sourceCacheRepository;
    private final ObjectMapper objectMapper;
    private final MessageService messageService;

    public ExecutiveHangarService(
            ExecutiveHangarConfigRepository configRepository,
            ExecutiveHangarPlayerStatusRepository playerStatusRepository,
            UserRepository userRepository,
            UexDatasetCacheRepository sourceCacheRepository,
            ObjectMapper objectMapper,
            MessageService messageService
    ) {
        this.configRepository = configRepository;
        this.playerStatusRepository = playerStatusRepository;
        this.userRepository = userRepository;
        this.sourceCacheRepository = sourceCacheRepository;
        this.objectMapper = objectMapper;
        this.messageService = messageService;
    }

    @Transactional(readOnly = true)
    public ResponseEntity<MessageResponse<ExecutiveHangarConfigDTO>> getConfig() {
        ExecutiveHangarConfig config = getOrCreateConfig();
        return messageService.buildResponse("exec.hangar.config.get", toDto(config));
    }

    /** Applique le réglage lu sur le site source : l'ancre devient celle du minuteur, les durées et la version sont gardées à côté. */
    @Transactional
    public ExecutiveHangarConfigDTO applySourceTimer(ExecutiveHangarSourceTimer timer, String sourceUrl, UUID actorId) {
        OffsetDateTime initialOpenTime = timer.initialOpenTime().withOffsetSameInstant(ZoneOffset.UTC);
        ObjectNode payload = objectMapper.createObjectNode();
        payload.put("initialOpenTime", initialOpenTime.toString());
        payload.put("openDurationMs", timer.openDurationMs());
        payload.put("closeDurationMs", timer.closeDurationMs());
        if (timer.serverVersion() != null) payload.put("serverVersion", timer.serverVersion());
        if (timer.sourceUpdatedOn() != null) payload.put("sourceUpdatedOn", timer.sourceUpdatedOn().toString());

        UexDatasetCache cache = sourceCacheRepository.findById(SOURCE_CACHE_KEY).orElseGet(UexDatasetCache::new);
        cache.setDatasetKey(SOURCE_CACHE_KEY);
        cache.setSourceUrl(sourceUrl);
        cache.setPayload(payload);
        cache.setItemCount(1);
        cache.setFetchedAt(OffsetDateTime.now(ZoneOffset.UTC));
        cache.setGameVersion(timer.gameVersion());
        sourceCacheRepository.save(cache);

        ExecutiveHangarConfig config = getOrCreateConfig();
        config.setInitialOpenTime(initialOpenTime);
        config.setUpdatedByUserId(actorId);
        return toDto(configRepository.save(config), cache);
    }

    public ResponseEntity<MessageResponse<ExecutiveHangarConfigDTO>> syncedResponse(ExecutiveHangarConfigDTO config) {
        return messageService.buildResponse("exec.hangar.config.synced", config);
    }

    public ResponseEntity<MessageResponse<ExecutiveHangarConfigDTO>> syncFailedResponse(String reason) {
        return messageService.buildResponse("exec.hangar.sync.failed", null, reason);
    }

    /**
     * État de la source pour l'écran de synchronisation : ce qui a été lu la dernière fois, et si le minuteur
     * en place est encore ce réglage.
     *
     * @param configuredSourceUrl adresse de la source, montrée tant qu'aucune synchronisation n'a eu lieu
     */
    @Transactional(readOnly = true)
    public ResponseEntity<MessageResponse<ExecutiveHangarSourceStatusDTO>> sourceStatus(String configuredSourceUrl) {
        UexDatasetCache cache = sourceCacheRepository.findById(SOURCE_CACHE_KEY).orElse(null);
        JsonNode payload = cache == null ? null : cache.getPayload();
        if (payload == null || cache.getFetchedAt() == null) {
            return messageService.buildResponse(
                    "exec.hangar.source.get", ExecutiveHangarSourceStatusDTO.neverSynced(configuredSourceUrl));
        }
        String sourceAnchor = payload.path("initialOpenTime").asText(null);
        long openDurationMs = payload.path("openDurationMs").asLong(0);
        long closeDurationMs = payload.path("closeDurationMs").asLong(0);
        return messageService.buildResponse("exec.hangar.source.get", new ExecutiveHangarSourceStatusDTO(
                cache.getSourceUrl() == null ? configuredSourceUrl : cache.getSourceUrl(),
                cache.getFetchedAt().format(java.time.format.DateTimeFormatter.ISO_OFFSET_DATE_TIME),
                cache.getGameVersion(),
                payload.path("serverVersion").asText(null),
                payload.path("sourceUpdatedOn").asText(null),
                sourceAnchor,
                openDurationMs > 0 ? openDurationMs : null,
                closeDurationMs > 0 ? closeDurationMs : null,
                sameInstant(getOrCreateConfig().getInitialOpenTime(), sourceAnchor)
        ));
    }

    private ExecutiveHangarConfigDTO toDto(ExecutiveHangarConfig config) {
        return toDto(config, sourceCacheRepository.findById(SOURCE_CACHE_KEY).orElse(null));
    }

    /**
     * Les durées viennent de la dernière synchronisation. La version du jeu n'est jointe que si l'ancre en
     * place est encore celle de la source : après un réglage manuel, elle ne décrit plus le minuteur affiché.
     */
    private ExecutiveHangarConfigDTO toDto(ExecutiveHangarConfig config, UexDatasetCache cache) {
        JsonNode payload = cache == null ? null : cache.getPayload();
        long openDurationMs = positiveLong(payload, "openDurationMs", DEFAULT_OPEN_DURATION_MS);
        long closeDurationMs = positiveLong(payload, "closeDurationMs", DEFAULT_CLOSE_DURATION_MS);
        if (payload == null || !sameInstant(config.getInitialOpenTime(), payload.path("initialOpenTime").asText(null))) {
            return new ExecutiveHangarConfigDTO(config, openDurationMs, closeDurationMs);
        }
        return new ExecutiveHangarConfigDTO(
                config, openDurationMs, closeDurationMs,
                cache.getGameVersion(),
                payload.path("serverVersion").asText(null),
                payload.path("sourceUpdatedOn").asText(null),
                cache.getSourceUrl(),
                cache.getFetchedAt()
        );
    }

    private static long positiveLong(JsonNode payload, String field, long fallback) {
        long value = payload == null ? 0 : payload.path(field).asLong(0);
        return value > 0 ? value : fallback;
    }

    private static boolean sameInstant(OffsetDateTime value, String isoValue) {
        if (value == null || isoValue == null) return false;
        try {
            return value.toInstant().equals(OffsetDateTime.parse(isoValue).toInstant());
        } catch (java.time.format.DateTimeParseException exception) {
            return false;
        }
    }

    @Transactional
    public ResponseEntity<MessageResponse<ExecutiveHangarConfigDTO>> setNextOnline(OffsetDateTime nextOnlineAt, UUID actorId) {
        if (nextOnlineAt == null) {
            return messageService.buildResponse("exec.hangar.invalid", null, "nextOnlineAt est obligatoire.");
        }

        if (!nextOnlineAt.isAfter(OffsetDateTime.now())) {
            return messageService.buildResponse("exec.hangar.invalid", null, "La date doit etre dans le futur.");
        }

        ExecutiveHangarConfig config = getOrCreateConfig();
        config.setInitialOpenTime(nextOnlineAt.withOffsetSameInstant(ZoneOffset.UTC));
        config.setUpdatedByUserId(actorId);
        ExecutiveHangarConfig saved = configRepository.save(config);
        return messageService.buildResponse("exec.hangar.config.updated", toDto(saved));
    }

    @Transactional
    public ResponseEntity<MessageResponse<ExecutiveHangarConfigDTO>> resetConfig(UUID actorId) {
        ExecutiveHangarConfig config = getOrCreateConfig();
        config.setInitialOpenTime(DEFAULT_NEXT_ONLINE.withOffsetSameInstant(ZoneOffset.UTC));
        config.setUpdatedByUserId(actorId);
        ExecutiveHangarConfig saved = configRepository.save(config);
        return messageService.buildResponse("exec.hangar.config.reset", toDto(saved));
    }

    @Transactional(readOnly = true)
    public ResponseEntity<MessageResponse<List<ExecutiveHangarPlayerStatusDTO>>> getPlayerStatuses() {
        List<ExecutiveHangarPlayerStatusDTO> statuses = playerStatusRepository.findAllByOrderByUserIdAsc().stream()
                .map(ExecutiveHangarPlayerStatusDTO::new)
                .toList();
        return messageService.buildResponse("exec.hangar.players.get", statuses);
    }

    @Transactional
    public ResponseEntity<MessageResponse<ExecutiveHangarPlayerStatusDTO>> setPlayerStatus(UUID userId, boolean hasExecShip, UUID actorId) {
        if (!userRepository.existsById(userId)) {
            throw new ResourceNotFoundException("Utilisateur introuvable: " + userId);
        }

        if (!hasExecShip) {
            playerStatusRepository.deleteById(userId);
            ExecutiveHangarPlayerStatus removed = new ExecutiveHangarPlayerStatus(userId, false, OffsetDateTime.now(ZoneOffset.UTC), actorId);
            return messageService.buildResponse("exec.hangar.player.updated", new ExecutiveHangarPlayerStatusDTO(removed));
        }

        ExecutiveHangarPlayerStatus status = playerStatusRepository.findById(userId)
                .orElseGet(() -> new ExecutiveHangarPlayerStatus(userId, true, null, null));
        status.setHasExecShip(true);
        status.setUpdatedByUserId(actorId);
        ExecutiveHangarPlayerStatus saved = playerStatusRepository.save(status);
        return messageService.buildResponse("exec.hangar.player.updated", new ExecutiveHangarPlayerStatusDTO(saved));
    }

    private ExecutiveHangarConfig getOrCreateConfig() {
        return configRepository.findById(SINGLE_CONFIG_ID)
                .orElseGet(() -> configRepository.save(new ExecutiveHangarConfig(
                        SINGLE_CONFIG_ID,
                        DEFAULT_NEXT_ONLINE.withOffsetSameInstant(ZoneOffset.UTC),
                        null,
                        null,
                        null
                )));
    }
}
