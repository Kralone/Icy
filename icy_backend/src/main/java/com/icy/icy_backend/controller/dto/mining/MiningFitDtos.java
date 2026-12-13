package com.icy.icy_backend.controller.dto.mining;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Fits de minage d'un membre (/api/mining-fits), utilisés par le calculateur de fracture.
 * Têtes, modules et gadget sont désignés par leur identifiant du catalogue ; un emplacement vide vaut null.
 */
public final class MiningFitDtos {
    private MiningFitDtos() {
    }

    public record Head(String laser, List<String> modules) {
    }

    /** preset : configuration de vaisseau choisie dans le calculateur (prospector, mole, golem…). */
    public record Ship(String preset, List<Head> heads) {
    }

    public record Payload(List<Ship> ships, String gadget) {
    }

    /** Enregistre le fit sous ce nom ; un fit du même nom est remplacé. */
    public record SaveRequest(String name, Payload fit) {
    }

    public record Fit(long id, String name, Payload fit, LocalDateTime updatedAt) {
    }
}
