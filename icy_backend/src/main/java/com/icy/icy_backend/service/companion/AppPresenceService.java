package com.icy.icy_backend.service.companion;

import com.icy.icy_backend.controller.dto.app.AppPresenceDtos;
import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.entity.user.UserStatus;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.exception.definition.BadRequestException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Qui a Icy Companion ouvert, et qui a le jeu lancé.
 *
 * L'application envoie son état toutes les 30 secondes. Tout reste en mémoire : pas de table, pas d'historique.
 * Un membre dont l'application ou le poste s'arrête sans prévenir disparaît après {@link #EXPIRY}.
 * Un membre au statut « invisible » sur le site n'est jamais listé.
 * Chaque changement de la liste part sur le flux des applications (événement « presence »).
 */
@Service
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppPresenceService {
    /** Deux signaux manqués, plus une marge. */
    static final Duration EXPIRY = Duration.ofSeconds(75);
    static final String EVENT = "presence";

    enum State {
        ONLINE("online"), IN_GAME("in_game");

        final String apiValue;

        State(String apiValue) {
            this.apiValue = apiValue;
        }

        static State fromApiValue(String value) {
            for (State state : values()) {
                if (state.apiValue.equals(value)) {
                    return state;
                }
            }
            throw new BadRequestException("État de présence inconnu");
        }
    }

    private record Entry(State state, Instant seenAt) {
    }

    private final UserRepository users;
    private final AppEventStream stream;
    private final Clock clock;
    private final Map<UUID, Entry> entries = new ConcurrentHashMap<>();
    private AppPresenceDtos.Snapshot published = new AppPresenceDtos.Snapshot(List.of());

    @Autowired
    public AppPresenceService(UserRepository users, AppEventStream stream) {
        this(users, stream, Clock.systemUTC());
    }

    AppPresenceService(UserRepository users, AppEventStream stream, Clock clock) {
        this.users = users;
        this.stream = stream;
        this.clock = clock;
    }

    /** Signal de vie d'une application : enregistre l'état du membre et rend la liste à jour. */
    public AppPresenceDtos.Snapshot report(UUID userId, AppPresenceDtos.Report report) {
        State state = State.fromApiValue(report == null ? null : report.state());
        entries.put(userId, new Entry(state, clock.instant()));
        return refresh();
    }

    /** Application fermée, ou présence masquée par le membre. */
    public void leave(UUID userId) {
        if (entries.remove(userId) != null) {
            refresh();
        }
    }

    public AppPresenceDtos.Snapshot snapshot() {
        return refresh();
    }

    @Scheduled(fixedDelay = 15_000)
    void sweep() {
        if (!entries.isEmpty()) {
            refresh();
        }
    }

    /** Retire les membres sans signal récent, puis publie la liste si elle a changé. */
    private synchronized AppPresenceDtos.Snapshot refresh() {
        Instant limit = clock.instant().minus(EXPIRY);
        entries.values().removeIf(entry -> entry.seenAt().isBefore(limit));

        Map<UUID, Entry> present = Map.copyOf(entries);
        // findAllById ne rend que les comptes actifs : un membre désactivé sort de la liste.
        List<AppPresenceDtos.Member> members = present.isEmpty() ? List.of() : users.findAllById(present.keySet()).stream()
                .filter(user -> user.getStatus() != UserStatus.INVISIBLE)
                .sorted(Comparator
                        .comparing((User user) -> present.get(user.getId()).state() != State.IN_GAME)
                        .thenComparing(User::getUsername, String.CASE_INSENSITIVE_ORDER))
                .map(user -> new AppPresenceDtos.Member(user.getId(), user.getUsername(), user.getAvatarUrl(),
                        present.get(user.getId()).state().apiValue))
                .toList();

        AppPresenceDtos.Snapshot snapshot = new AppPresenceDtos.Snapshot(members);
        if (!snapshot.equals(published)) {
            published = snapshot;
            stream.publish(EVENT, snapshot);
        }
        return snapshot;
    }
}
