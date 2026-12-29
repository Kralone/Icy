package com.icy.icy_backend.service.companion;

import com.icy.icy_backend.controller.dto.app.AppPresenceDtos;
import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.entity.user.UserStatus;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.exception.definition.BadRequestException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.ApplicationEventPublisher;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AppPresenceServiceTest {
    private final Map<UUID, User> accounts = new HashMap<>();
    private final MutableClock clock = new MutableClock();
    private ApplicationEventPublisher events;
    private AppPresenceService service;

    @BeforeEach
    void setUp() {
        UserRepository users = Mockito.mock(UserRepository.class);
        when(users.findAllById(anyIterable())).thenAnswer(call -> {
            List<User> found = new ArrayList<>();
            for (UUID id : (Collection<UUID>) call.getArgument(0)) {
                if (accounts.containsKey(id)) {
                    found.add(accounts.get(id));
                }
            }
            return found;
        });
        events = Mockito.mock(ApplicationEventPublisher.class);
        service = new AppPresenceService(users, events, clock);
    }

    @Test
    void listsMembersInGameFirstThenByName() {
        UUID zed = member("Zed", UserStatus.CONNECTE);
        UUID bob = member("bob", UserStatus.CONNECTE);
        UUID alice = member("Alice", UserStatus.ABSENT);

        service.report(alice, online());
        service.report(bob, online());
        AppPresenceDtos.Snapshot snapshot = service.report(zed, inGame());

        assertThat(snapshot.members()).extracting(AppPresenceDtos.Member::username, AppPresenceDtos.Member::state)
                .containsExactly(tuple("Zed", "in_game"), tuple("Alice", "online"), tuple("bob", "online"));
    }

    @Test
    void sharesOnlyIdentityAndState() {
        UUID id = member("Kralone", UserStatus.CONNECTE);
        accounts.get(id).setAvatarUrl("https://iceforge.fr/images/avatars/k.png");

        assertThat(service.report(id, inGame()).members())
                .containsExactly(new AppPresenceDtos.Member(id, "Kralone", "https://iceforge.fr/images/avatars/k.png", "in_game"));
    }

    @Test
    void aMemberWithoutSignalDisappears() {
        UUID id = member("Kralone", UserStatus.CONNECTE);
        service.report(id, inGame());

        clock.advance(AppPresenceService.EXPIRY.minusSeconds(1));
        assertThat(service.snapshot().members()).hasSize(1);

        clock.advance(Duration.ofSeconds(2));
        service.sweep();
        assertThat(service.snapshot().members()).isEmpty();
    }

    @Test
    void aSignalKeepsTheMemberListed() {
        UUID id = member("Kralone", UserStatus.CONNECTE);
        service.report(id, online());
        clock.advance(Duration.ofSeconds(60));
        service.report(id, online());
        clock.advance(Duration.ofSeconds(60));

        assertThat(service.snapshot().members()).hasSize(1);
    }

    @Test
    void leavingRemovesTheMemberAtOnce() {
        UUID id = member("Kralone", UserStatus.CONNECTE);
        service.report(id, online());

        service.leave(id);

        assertThat(service.snapshot().members()).isEmpty();
    }

    @Test
    void anInvisibleMemberIsNeverListed() {
        UUID hidden = member("Ombre", UserStatus.INVISIBLE);
        UUID seen = member("Kralone", UserStatus.EN_JEU);

        service.report(hidden, inGame());

        assertThat(service.report(seen, online()).members()).extracting(AppPresenceDtos.Member::username).containsExactly("Kralone");
    }

    @Test
    void aDeactivatedAccountIsNotListed() {
        UUID id = member("Parti", UserStatus.CONNECTE);
        service.report(id, online());

        accounts.remove(id);

        assertThat(service.snapshot().members()).isEmpty();
    }

    @Test
    void rejectsAnUnknownState() {
        UUID id = member("Kralone", UserStatus.CONNECTE);

        assertThatThrownBy(() -> service.report(id, new AppPresenceDtos.Report("Stanton")))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.report(id, null)).isInstanceOf(BadRequestException.class);
        assertThat(service.snapshot().members()).isEmpty();
    }

    @Test
    void publishesOnlyWhenTheListChanges() {
        UUID id = member("Kralone", UserStatus.CONNECTE);

        service.report(id, online());
        service.report(id, online());
        service.sweep();
        verify(events, times(1)).publishEvent(any(AppPresenceDtos.Snapshot.class));

        service.report(id, inGame());
        verify(events, times(2)).publishEvent(any(AppPresenceDtos.Snapshot.class));

        clock.advance(AppPresenceService.EXPIRY.plusSeconds(1));
        service.sweep();
        verify(events, times(3)).publishEvent(any(AppPresenceDtos.Snapshot.class));
    }

    @Test
    void anInvisibleMemberPublishesNothing() {
        service.report(member("Ombre", UserStatus.INVISIBLE), inGame());

        verify(events, never()).publishEvent(any());
    }

    private UUID member(String username, UserStatus status) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setUsername(username);
        user.setStatus(status);
        accounts.put(user.getId(), user);
        return user.getId();
    }

    private static AppPresenceDtos.Report online() {
        return new AppPresenceDtos.Report("online");
    }

    private static AppPresenceDtos.Report inGame() {
        return new AppPresenceDtos.Report("in_game");
    }

    private static org.assertj.core.groups.Tuple tuple(Object... values) {
        return org.assertj.core.api.Assertions.tuple(values);
    }

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-12-29T16:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
