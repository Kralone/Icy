package com.icy.icy_backend.db.entity.mining;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.UUID;

/** Fit de minage enregistré par un membre pour le calculateur de fracture. */
@Entity
@Table(name = "mining_fits", schema = "core")
@Getter @Setter @NoArgsConstructor
public class MiningFit {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false, length = 60) private String name;
    /** Vaisseaux, têtes, modules et gadget, déjà validés par le service. */
    @JdbcTypeCode(SqlTypes.JSON) @Column(nullable = false, columnDefinition = "jsonb") private JsonNode fit;
    @Column(name = "created_at", nullable = false) private LocalDateTime createdAt;
    @Column(name = "updated_at", nullable = false) private LocalDateTime updatedAt;
}
