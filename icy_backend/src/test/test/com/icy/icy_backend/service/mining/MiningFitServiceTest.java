package com.icy.icy_backend.service.mining;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.controller.dto.mining.MiningFitDtos;
import com.icy.icy_backend.db.entity.mining.MiningFit;
import com.icy.icy_backend.db.repository.mining.MiningFitRepository;
import com.icy.icy_backend.exception.definition.BadRequestException;
import com.icy.icy_backend.exception.definition.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class MiningFitServiceTest {
    private static final String HELIX = "8bfc261a-6c67-4bec-b5b5-71407e086ec9";
    private static final String RIEGER = "18a62ae8-e1aa-453f-8631-df928a71abda";
    private static final String SABIR = "715a41ad-b297-44fa-b792-8561687e5220";

    private final UUID userId = UUID.randomUUID();
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private MiningFitRepository fits;
    private MiningFitService service;

    @BeforeEach
    void setUp() {
        fits = mock(MiningFitRepository.class);
        service = new MiningFitService(fits, json);
        when(fits.save(any(MiningFit.class))).thenAnswer(invocation -> {
            MiningFit fit = invocation.getArgument(0);
            if (fit.getId() == null) fit.setId(7L);
            return fit;
        });
        when(fits.findByUserIdAndNameIgnoreCase(any(), any())).thenReturn(Optional.empty());
    }

    @Test
    void savesANewFitUnderATrimmedName() {
        MiningFitDtos.Fit saved = service.save(userId, new MiningFitDtos.SaveRequest("  Prospector   Helix ", prospector()));

        assertThat(saved.id()).isEqualTo(7L);
        assertThat(saved.name()).isEqualTo("Prospector Helix");
        assertThat(saved.fit()).isEqualTo(prospector());
        ArgumentCaptor<MiningFit> stored = ArgumentCaptor.forClass(MiningFit.class);
        verify(fits).save(stored.capture());
        assertThat(stored.getValue().getUserId()).isEqualTo(userId);
        assertThat(stored.getValue().getCreatedAt()).isNotNull().isEqualTo(stored.getValue().getUpdatedAt());
        assertThat(stored.getValue().getFit().at("/ships/0/heads/0/laser").asText()).isEqualTo(HELIX);
    }

    @Test
    void replacesTheFitThatAlreadyHasThisName() {
        MiningFit existing = new MiningFit();
        existing.setId(3L);
        existing.setUserId(userId);
        existing.setName("mole du groupe");
        existing.setCreatedAt(LocalDateTime.of(2026, 12, 1, 20, 0));
        when(fits.findByUserIdAndNameIgnoreCase(userId, "MOLE du groupe")).thenReturn(Optional.of(existing));

        MiningFitDtos.Fit saved = service.save(userId, new MiningFitDtos.SaveRequest("MOLE du groupe", prospector()));

        assertThat(saved.id()).isEqualTo(3L);
        assertThat(saved.name()).isEqualTo("MOLE du groupe");
        assertThat(existing.getCreatedAt()).isEqualTo(LocalDateTime.of(2026, 12, 1, 20, 0));
        verify(fits, never()).countByUserId(any());
    }

    @Test
    void keepsEmptySlotsAndDropsUnknownFields() {
        var payload = new MiningFitDtos.Payload(List.of(new MiningFitDtos.Ship("mole", List.of(
                new MiningFitDtos.Head(null, null),
                new MiningFitDtos.Head(HELIX, Arrays.asList(null, " ", RIEGER))))), "");

        MiningFitDtos.Fit saved = service.save(userId, new MiningFitDtos.SaveRequest("MOLE", payload));

        assertThat(saved.fit().gadget()).isNull();
        assertThat(saved.fit().ships().get(0).heads().get(0)).isEqualTo(new MiningFitDtos.Head(null, List.of()));
        assertThat(saved.fit().ships().get(0).heads().get(1).modules()).containsExactly(null, null, RIEGER);
    }

    @Test
    void refusesInvalidNamesAndStructures() {
        assertInvalid(new MiningFitDtos.SaveRequest("   ", prospector()));
        assertInvalid(new MiningFitDtos.SaveRequest("x".repeat(61), prospector()));
        assertInvalid(new MiningFitDtos.SaveRequest("Vide", null));
        assertInvalid(new MiningFitDtos.SaveRequest("Vide", new MiningFitDtos.Payload(List.of(), null)));
        assertInvalid(new MiningFitDtos.SaveRequest("Trop", new MiningFitDtos.Payload(Collections.nCopies(5, ship("prospector", HELIX)), null)));
        assertInvalid(new MiningFitDtos.SaveRequest("Preset", new MiningFitDtos.Payload(List.of(ship("Prospector<script>", HELIX)), null)));
        assertInvalid(new MiningFitDtos.SaveRequest("Clé", new MiningFitDtos.Payload(List.of(ship("prospector", "' OR 1=1 --")), null)));
        assertInvalid(new MiningFitDtos.SaveRequest("Gadget", new MiningFitDtos.Payload(List.of(ship("prospector", HELIX)), "x".repeat(65))));
        assertInvalid(new MiningFitDtos.SaveRequest("Têtes", new MiningFitDtos.Payload(List.of(new MiningFitDtos.Ship("mole",
                Collections.nCopies(5, new MiningFitDtos.Head(HELIX, List.of())))), null)));
        assertInvalid(new MiningFitDtos.SaveRequest("Modules", new MiningFitDtos.Payload(List.of(new MiningFitDtos.Ship("mole",
                List.of(new MiningFitDtos.Head(HELIX, Collections.nCopies(5, RIEGER))))), null)));
        assertInvalid(null);
        verify(fits, never()).save(any());
    }

    @Test
    void refusesAThirtyFirstFit() {
        when(fits.countByUserId(userId)).thenReturn((long) MiningFitService.MAX_FITS);

        assertInvalid(new MiningFitDtos.SaveRequest("Un de plus", prospector()));
    }

    @Test
    void listsAndDeletesOnlyTheMembersOwnFits() {
        MiningFit stored = new MiningFit();
        stored.setId(9L);
        stored.setUserId(userId);
        stored.setName("Prospector Helix");
        stored.setFit(json.valueToTree(prospector()));
        stored.setUpdatedAt(LocalDateTime.of(2026, 12, 13, 18, 0));
        when(fits.findByUserIdOrderByNameAsc(userId)).thenReturn(new ArrayList<>(List.of(stored)));
        when(fits.findByIdAndUserId(9L, userId)).thenReturn(Optional.of(stored));
        when(fits.findByIdAndUserId(10L, userId)).thenReturn(Optional.empty());

        assertThat(service.mine(userId)).containsExactly(
                new MiningFitDtos.Fit(9L, "Prospector Helix", prospector(), LocalDateTime.of(2026, 12, 13, 18, 0)));
        service.delete(userId, 9L);
        verify(fits).delete(stored);
        assertThatThrownBy(() -> service.delete(userId, 10L)).isInstanceOf(ResourceNotFoundException.class);
    }

    private void assertInvalid(MiningFitDtos.SaveRequest request) {
        assertThatThrownBy(() -> service.save(userId, request)).isInstanceOf(BadRequestException.class);
    }

    private static MiningFitDtos.Payload prospector() {
        return new MiningFitDtos.Payload(List.of(new MiningFitDtos.Ship("prospector",
                List.of(new MiningFitDtos.Head(HELIX, List.of(RIEGER, RIEGER))))), SABIR);
    }

    private static MiningFitDtos.Ship ship(String preset, String laser) {
        return new MiningFitDtos.Ship(preset, List.of(new MiningFitDtos.Head(laser, List.of())));
    }
}
