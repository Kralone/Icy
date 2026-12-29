package com.icy.icy_backend.service.craft;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/**
 * Liste de fabrication d'un membre.
 *
 * @param saved    faux tant que le membre n'a rien enregistré sur son compte
 * @param version  avance à chaque écriture
 * @param entries  plans à fabriquer, dans l'ordre d'ajout
 * @param choices  pièces retenues d'un plan à pièces au choix, quand elles diffèrent du choix par défaut du jeu
 * @param gathered matériau déjà réuni, et quantité couverte au moment où il a été coché
 */
public record CraftList(boolean saved, long version, List<Entry> entries, Map<String, List<Boolean>> choices,
                        Map<String, Double> gathered, OffsetDateTime updatedAt) {

    public record Entry(String id, int count) {}

    static CraftList empty() {
        return new CraftList(false, 0, List.of(), Map.of(), Map.of(), null);
    }
}
