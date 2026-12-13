package com.icy.icy_backend.db.repository.mining;

import com.icy.icy_backend.db.entity.mining.MiningFit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MiningFitRepository extends JpaRepository<MiningFit, Long> {
    List<MiningFit> findByUserIdOrderByNameAsc(UUID userId);

    Optional<MiningFit> findByUserIdAndNameIgnoreCase(UUID userId, String name);

    Optional<MiningFit> findByIdAndUserId(Long id, UUID userId);

    long countByUserId(UUID userId);
}
