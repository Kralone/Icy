package com.icy.icy_backend.websocket;

import com.icy.icy_backend.service.craft.CraftListChangedEvent;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.Map;

/**
 * Signale au membre que sa liste de fabrication a changé, pour ses autres écrans ouverts.
 * Le message ne porte que la version : chaque écran relit la liste. Envoyé après la validation en base.
 */
@Service
public class CraftListLiveUpdateService {
    private final SimpMessagingTemplate messagingTemplate;

    public CraftListLiveUpdateService(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    static String destination(java.util.UUID userId) {
        return "/topic/user/" + userId + "/craft-list";
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void changed(CraftListChangedEvent event) {
        messagingTemplate.convertAndSend(destination(event.userId()), (Object) Map.of("version", event.version()));
    }
}
