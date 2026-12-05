package com.icy.icy_backend.db.repository.bank;

import com.icy.icy_backend.db.entity.bank.BankEntry;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BankEntryRepository extends JpaRepository<BankEntry, UUID> {
    List<BankEntry> findAllByOrderByOccurredOnDescRecordedAtDesc();

    /** Verrouille la ligne : deux officiers qui décident en même temps ne peuvent pas approuver deux fois. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM BankEntry e WHERE e.id = :id")
    Optional<BankEntry> findByIdForUpdate(@Param("id") UUID id);
}
