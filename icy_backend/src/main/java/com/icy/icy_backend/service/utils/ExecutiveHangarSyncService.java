package com.icy.icy_backend.service.utils;

import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarConfigDTO;
import com.icy.icy_backend.controller.dto.utils.ExecutiveHangarSourceStatusDTO;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

import java.util.UUID;

/** Recale le minuteur du hangar exécutif sur le site source. Le téléchargement se fait hors transaction. */
@Service
public class ExecutiveHangarSyncService {
    private final ExecutiveHangarSourceClient sourceClient;
    private final ExecutiveHangarService executiveHangarService;

    public ExecutiveHangarSyncService(
            ExecutiveHangarSourceClient sourceClient,
            ExecutiveHangarService executiveHangarService
    ) {
        this.sourceClient = sourceClient;
        this.executiveHangarService = executiveHangarService;
    }

    /** @throws ExecutiveHangarSourceException si la source est injoignable ou illisible ; rien n'est alors modifié. */
    public ExecutiveHangarConfigDTO syncFromSource(UUID actorId) {
        ExecutiveHangarSourceTimer timer = sourceClient.fetch();
        return executiveHangarService.applySourceTimer(timer, sourceClient.sourceUrl(), actorId);
    }

    /** Dernière lecture de la source, pour l'écran de synchronisation. */
    public ResponseEntity<MessageResponse<ExecutiveHangarSourceStatusDTO>> sourceStatus() {
        return executiveHangarService.sourceStatus(sourceClient.sourceUrl());
    }
}
