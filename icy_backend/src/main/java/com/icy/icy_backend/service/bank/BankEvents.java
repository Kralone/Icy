package com.icy.icy_backend.service.bank;

import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.service.notification.NotificationPushService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Signale que la banque a changé, après validation en base.
 * Le message ne porte que l'heure : chaque page ouverte relit ce que son lecteur a le droit de voir.
 * Les demandes de sortie préviennent les officiers et administrateurs, la décision prévient le déclarant.
 */
@Component
@RequiredArgsConstructor
public class BankEvents {
    private static final Logger LOGGER = LoggerFactory.getLogger(BankEvents.class);
    static final String TOPIC = "/topic/bank";
    static final String URL = "/icy/banque";

    private final SimpMessagingTemplate messagingTemplate;
    private final NotificationPushService notifications;
    private final UserRepository users;

    public void changed() {
        afterCommit(() -> messagingTemplate.convertAndSend(TOPIC, (Object) Map.of("timestamp", System.currentTimeMillis())));
    }

    /** Prévient ceux qui peuvent approuver, sauf le déclarant lui-même. */
    public void withdrawalRequested(UUID declarer, String title, String body) {
        afterCommit(() -> {
            List<UUID> approvers = BankAccess.APPROVE_ROLES.stream()
                    .flatMap(role -> users.findAllByRoleName(role).stream())
                    .map(User::getId).filter(Objects::nonNull).filter(id -> !id.equals(declarer)).distinct().toList();
            notifications.sendToUsers(approvers, title, body, URL, 2);
        });
    }

    public void withdrawalDecided(UUID declarer, String title, String body) {
        afterCommit(() -> notifications.sendToUsers(List.of(declarer), title, body, URL, 1));
    }

    private void afterCommit(Runnable action) {
        Runnable safe = () -> {
            try {
                action.run();
            } catch (RuntimeException exception) {
                LOGGER.warn("Banque : notification non envoyée ({})", exception.getMessage());
            }
        };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            safe.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                safe.run();
            }
        });
    }
}
