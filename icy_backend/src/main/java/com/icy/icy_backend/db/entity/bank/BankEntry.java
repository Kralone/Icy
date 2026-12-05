package com.icy.icy_backend.db.entity.bank;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Mouvement du journal de la banque. Il ne se supprime pas : on l'annule avec un motif.
 * amount est positif, sauf pour un ajustement où son signe donne le sens de la correction.
 */
@Entity
@Table(name = "entries", schema = "bank")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class BankEntry {
    @Id @GeneratedValue(strategy = GenerationType.UUID) private UUID id;
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 16) private Kind kind;
    @Column(nullable = false) private long amount;
    /** Joueur qui donne (dépôt) ou qui reçoit (reversement) ; facultatif pour une dépense ou un ajustement. */
    @Column(name = "user_id") private UUID userId;
    @Column(name = "project_id") private UUID projectId;
    @Column(length = 300) private String note;
    @Column(name = "occurred_on", nullable = false) private LocalDate occurredOn;
    @Column(name = "recorded_by", nullable = false) private UUID recordedBy;
    @Column(name = "recorded_at", nullable = false) private LocalDateTime recordedAt;
    @Column(name = "cancelled_at") private LocalDateTime cancelledAt;
    @Column(name = "cancelled_by") private UUID cancelledBy;
    @Column(name = "cancel_reason", length = 300) private String cancelReason;
    /** Une sortie d'argent attend l'approbation d'un officier ; le reste est confirmé dès la saisie. */
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 16) @Builder.Default private Status status = Status.CONFIRMED;
    /** Officier qui a approuvé ou refusé la demande, ou déclarant qui l'a retirée. Vide pour un mouvement confirmé d'office. */
    @Column(name = "decided_by") private UUID decidedBy;
    @Column(name = "decided_at") private LocalDateTime decidedAt;
    @Column(name = "decision_note", length = 300) private String decisionNote;

    public enum Kind { DEPOSIT, EXPENSE, PAYOUT, ADJUSTMENT }

    public enum Status { PENDING, CONFIRMED, REJECTED, WITHDRAWN }

    public boolean isCancelled() {
        return cancelledAt != null;
    }

    /** Ce mouvement entre dans le solde : confirmé et non annulé. */
    public boolean counts() {
        return status == Status.CONFIRMED && !isCancelled();
    }

    /** Sortie d'argent : doit être approuvée avant de compter. */
    public static boolean isOutflow(Kind kind, long amount) {
        return kind == Kind.EXPENSE || kind == Kind.PAYOUT || (kind == Kind.ADJUSTMENT && amount < 0);
    }

    public boolean isOutflow() {
        return isOutflow(kind, amount);
    }

    /** Effet sur le solde : un dépôt l'augmente, une dépense ou un reversement le diminue. */
    public long signedAmount() {
        return switch (kind) {
            case DEPOSIT, ADJUSTMENT -> amount;
            case EXPENSE, PAYOUT -> -amount;
        };
    }
}
