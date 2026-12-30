package com.icy.icy_backend.service.companion;

import com.icy.icy_backend.controller.companion.CompanionMembershipDTO;
import com.icy.icy_backend.db.entity.event.ActivityType;
import com.icy.icy_backend.db.entity.event.Event;
import com.icy.icy_backend.db.entity.event.Operation;
import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.repository.event.EventParticipationRepository;
import com.icy.icy_backend.db.repository.event.OperationAssignmentRepository;
import com.icy.icy_backend.db.repository.event.OperationRepository;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.security.UserAuthDetails;
import com.icy.icy_backend.service.operation.OperationLock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CompanionMembershipServiceTest {
    private final OperationRepository operations = mock(OperationRepository.class);
    private final EventParticipationRepository participations = mock(EventParticipationRepository.class);
    private final OperationAssignmentRepository assignments = mock(OperationAssignmentRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final CompanionMembershipService service = new CompanionMembershipService(operations, participations, assignments, users);
    private final UUID operationId = UUID.randomUUID();
    private final UUID memberId = UUID.randomUUID();

    @BeforeEach
    void signIn() {
        User member = new User();
        member.setId(memberId);
        member.setUsername("Pilote");
        when(users.findById(memberId)).thenReturn(Optional.of(member));
        when(participations.existsByEvent_IdAndUser_IdAndStatus(operationId, memberId, CompanionMembershipService.CONFIRMED)).thenReturn(true);
        when(assignments.findByOperationEventId(operationId)).thenReturn(List.of());
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new UserAuthDetails(memberId, "Pilote", "password", List.of()), "", List.of()));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aParticipantReportsWhileTheOperationRuns() {
        publishedOperation(LocalDateTime.now(OperationLock.ZONE).plusHours(1), false);

        CompanionMembershipDTO membership = service.membership(operationId);

        assertThat(membership.canReport()).isTrue();
        assertThat(membership.canView()).isTrue();
    }

    @Test
    void anOperationPastItsEndTakesNoReportEvenBeforeItIsMarkedFinished() {
        publishedOperation(LocalDateTime.now(OperationLock.ZONE).minusMinutes(1), false);

        CompanionMembershipDTO membership = service.membership(operationId);

        assertThat(membership.canReport()).isFalse();
        assertThat(membership.canView()).isTrue();
    }

    @Test
    void aFinishedOperationTakesNoReport() {
        publishedOperation(LocalDateTime.now(OperationLock.ZONE).plusHours(1), true);

        assertThat(service.membership(operationId).canReport()).isFalse();
    }

    private void publishedOperation(LocalDateTime end, boolean finished) {
        Event event = new Event();
        event.setId(operationId);
        event.setTitle("Sortie minage");
        event.setActivityType(ActivityType.OPERATION);
        event.setEndDateTime(end);
        event.setFinished(finished);
        Operation operation = new Operation();
        operation.setEventId(operationId);
        operation.setEvent(event);
        operation.setPublicationStatus(Operation.PublicationStatus.PUBLISHED);
        when(operations.findById(operationId)).thenReturn(Optional.of(operation));
    }
}
