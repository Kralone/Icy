package com.icy.icy_backend.db.repository.user;

import com.icy.icy_backend.db.entity.user.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.time.LocalDateTime;

public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByDiscordId(String discordId);
    @Query(value = "SELECT * FROM core.users WHERE discord_id = :discordId LIMIT 1", nativeQuery = true)
    Optional<User> findByDiscordIdIncludingInactive(@Param("discordId") String discordId);
    @Query(value = "SELECT * FROM core.users WHERE id = :id LIMIT 1", nativeQuery = true)
    Optional<User> findByIdIncludingInactive(@Param("id") UUID id);
    @Query(value = "SELECT * FROM core.users WHERE active = false ORDER BY lower(username)", nativeQuery = true)
    List<User> findAllInactive();
    /** Noms des joueurs d'un registre : un membre parti reste nommé sur ses anciens mouvements. */
    @Query(value = "SELECT * FROM core.users WHERE id IN (:ids)", nativeQuery = true)
    List<User> findAllByIdIncludingInactive(@Param("ids") java.util.Collection<UUID> ids);
    Optional<User> findByUsername(String username);
    @Query("SELECT DISTINCT u FROM User u " +
            "JOIN u.roles ur " +
            "JOIN ur.role r " +
            "WHERE r.name = :roleName")
    List<User> findAllByRoleName(@Param("roleName") String roleName);
    @Query("SELECT u FROM User u " +
            "LEFT JOIN FETCH u.roles ur " +
            "LEFT JOIN FETCH ur.role " +
            "WHERE u.username = :username")
    Optional<User> findByUsernameWithRoles(@Param("username") String username);

    /** Membre actif et ses rôles, relus à chaque appel d'Icy Companion. */
    @Query("SELECT u FROM User u " +
            "LEFT JOIN FETCH u.roles ur " +
            "LEFT JOIN FETCH ur.role " +
            "WHERE u.id = :id")
    Optional<User> findByIdWithRoles(@Param("id") UUID id);

    /** Spécialistes actifs qui ont un pôle : les référents affichés sur les pages des pôles. */
    @Query("SELECT DISTINCT u FROM User u " +
            "JOIN u.roles ur " +
            "JOIN ur.role r " +
            "WHERE r.name = 'SPECIALISTE' AND u.specialty IS NOT NULL")
    List<User> findSpecialistsWithPole();

    List<User> findByCreatedAtAfterOrderByCreatedAtDesc(LocalDateTime since);


}






