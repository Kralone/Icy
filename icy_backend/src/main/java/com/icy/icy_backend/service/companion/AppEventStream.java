package com.icy.icy_backend.service.companion;

import com.icy.icy_backend.service.craft.CraftListChangedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Flux d'événements d'IceForge vers les apps Icy Companion ouvertes (GET /api/app/events, Server-Sent Events).
 * Un événement porte un type (« craft-list », « goals »…) et un petit contenu JSON : l'app relit ensuite ce qui
 * l'intéresse par les adresses /api/app/**, avec les droits du membre.
 * <p>
 * Un flux ne dure pas plus longtemps que le jeton qui l'a ouvert : l'app en rouvre un avec son jeton suivant,
 * ce qui fait repasser le contrôle du compte et de la session.
 */
@Service
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppEventStream {
    private static final Logger log = LoggerFactory.getLogger(AppEventStream.class);
    /** Flux ouverts en même temps par un membre : au-delà, le plus ancien est fermé. */
    static final int MAX_STREAMS_PER_MEMBER = 4;
    private static final Duration MIN_LIFETIME = Duration.ofSeconds(5);
    private static final Duration MAX_LIFETIME = Duration.ofMinutes(15);

    private final Map<UUID, List<SseEmitter>> streams = new ConcurrentHashMap<>();

    /** Ouvre le flux d'un membre pour la durée restante de son jeton. */
    public SseEmitter open(UUID userId, Duration lifetime) {
        Duration bounded = lifetime.compareTo(MIN_LIFETIME) < 0 ? MIN_LIFETIME
                : lifetime.compareTo(MAX_LIFETIME) > 0 ? MAX_LIFETIME : lifetime;
        SseEmitter emitter = new SseEmitter(bounded.toMillis());
        List<SseEmitter> mine = streams.computeIfAbsent(userId, id -> new CopyOnWriteArrayList<>());
        Runnable forget = () -> remove(userId, emitter);
        emitter.onCompletion(forget);
        emitter.onTimeout(emitter::complete);
        emitter.onError(error -> forget.run());
        mine.add(emitter);
        while (mine.size() > MAX_STREAMS_PER_MEMBER) {
            SseEmitter oldest = mine.remove(0);
            oldest.complete();
        }
        send(userId, emitter, SseEmitter.event().name("ready").data(Map.of(), MediaType.APPLICATION_JSON));
        return emitter;
    }

    /** Envoie un événement à toutes les apps ouvertes. */
    public void publish(String type, Object payload) {
        streams.forEach((userId, emitters) -> emitters.forEach(emitter -> send(userId, emitter, event(type, payload))));
    }

    /** Envoie un événement aux apps ouvertes d'un membre. */
    public void publishTo(UUID userId, String type, Object payload) {
        List<SseEmitter> emitters = streams.get(userId);
        if (emitters != null) emitters.forEach(emitter -> send(userId, emitter, event(type, payload)));
    }

    /** Membres dont au moins une app tient un flux ouvert. */
    public Set<UUID> connectedMembers() {
        return Set.copyOf(streams.keySet());
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void craftListChanged(CraftListChangedEvent event) {
        publishTo(event.userId(), "craft-list", Map.of("version", event.version()));
    }

    @EventListener
    public void goalsChanged(GoalsChangedEvent event) {
        publish("goals", Map.of());
    }

    /** Un commentaire toutes les 20 s : le relais Nginx coupe une réponse muette au bout d'une minute. */
    @Scheduled(fixedRate = 20_000)
    public void heartbeat() {
        streams.forEach((userId, emitters) -> emitters.forEach(emitter -> send(userId, emitter, SseEmitter.event().comment("ping"))));
    }

    private static SseEmitter.SseEventBuilder event(String type, Object payload) {
        return SseEmitter.event().name(type).data(payload == null ? Map.of() : payload, MediaType.APPLICATION_JSON);
    }

    private void send(UUID userId, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | IllegalStateException exception) {
            // App fermée ou flux déjà terminé : il sort de la liste, sans bruit.
            remove(userId, emitter);
            try {
                emitter.completeWithError(exception);
            } catch (RuntimeException ignored) {
                log.debug("Flux d'événements déjà fermé pour {}", userId);
            }
        }
    }

    private void remove(UUID userId, SseEmitter emitter) {
        streams.computeIfPresent(userId, (id, emitters) -> {
            emitters.remove(emitter);
            return emitters.isEmpty() ? null : emitters;
        });
    }

    /** Pour les tests. */
    List<SseEmitter> streamsOf(UUID userId) {
        return new ArrayList<>(streams.getOrDefault(userId, List.of()));
    }
}
