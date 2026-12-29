package com.icy.icy_backend.service.companion;

import com.icy.icy_backend.service.craft.CraftListChangedEvent;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AppEventStreamTest {
    private final AppEventStream stream = new AppEventStream();
    private final UUID pilot = UUID.randomUUID();
    private final UUID miner = UUID.randomUUID();

    @Test
    void aStreamLastsNoLongerThanItsToken() {
        assertThat(stream.open(pilot, Duration.ofSeconds(212)).getTimeout()).isEqualTo(212_000L);
        assertThat(stream.open(pilot, Duration.ofSeconds(-3)).getTimeout()).isEqualTo(5_000L);
        assertThat(stream.open(pilot, Duration.ofHours(6)).getTimeout()).isEqualTo(900_000L);
    }

    @Test
    void membersWithAnOpenStreamAreConnected() {
        SseEmitter emitter = stream.open(pilot, Duration.ofMinutes(5));
        stream.open(miner, Duration.ofMinutes(5));

        assertThat(stream.connectedMembers()).containsExactlyInAnyOrder(pilot, miner);

        emitter.complete();
        // Sans requête derrière, la fin du flux n'est pas rappelée : l'envoi suivant le retire.
        stream.publishTo(pilot, "craft-list", null);
        assertThat(stream.connectedMembers()).containsExactly(miner);
    }

    @Test
    void theOldestStreamOfAMemberIsClosedBeyondTheLimit() {
        SseEmitter first = stream.open(pilot, Duration.ofMinutes(5));
        for (int index = 0; index < AppEventStream.MAX_STREAMS_PER_MEMBER; index++) stream.open(pilot, Duration.ofMinutes(5));

        List<SseEmitter> open = stream.streamsOf(pilot);
        assertThat(open).hasSize(AppEventStream.MAX_STREAMS_PER_MEMBER).doesNotContain(first);
    }

    @Test
    void eventsReachOnlyOpenStreamsAndNeverFail() {
        stream.open(pilot, Duration.ofMinutes(5));

        stream.craftListChanged(new CraftListChangedEvent(pilot, 4));
        stream.craftListChanged(new CraftListChangedEvent(miner, 1));
        stream.goalsChanged(new GoalsChangedEvent(7L, "UPDATE"));
        stream.heartbeat();

        assertThat(stream.connectedMembers()).containsExactly(pilot);
    }
}
