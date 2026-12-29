package com.icy.icy_backend.controller.dto.app;

import java.util.List;
import java.util.UUID;

/**
 * Présence des membres dans Icy Companion (/api/app/presence).
 * Seul l'état circule : aucun lieu, vaisseau, serveur ni donnée de télémétrie.
 */
public final class AppPresenceDtos {
    private AppPresenceDtos() {
    }

    /** state : « online » (application lancée) ou « in_game » (jeu lancé sur le poste). */
    public record Report(String state) {
    }

    public record Member(UUID userId, String username, String avatarUrl, String state) {
    }

    /** Membres présents, ceux en jeu d'abord, puis par pseudo. */
    public record Snapshot(List<Member> members) {
    }
}
