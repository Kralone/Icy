package com.icy.icy_backend.security.companion;

import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.security.UserAuthDetails;
import org.springframework.core.convert.converter.Converter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;

import java.util.List;
import java.util.UUID;

/**
 * Membre derrière un jeton de l'app, sur /api/app/**. Le jeton dit seulement qui il est : le compte, ses rôles et
 * sa session sont relus en base à chaque appel. Un compte désactivé, un rôle retiré ou une session coupée valent
 * donc tout de suite, sans attendre la fin du jeton.
 * <p>
 * Le principal est le même {@link UserAuthDetails} que sur le site : {@code AuthUtils.getCurrentUserId()} et
 * {@code @PreAuthorize("hasRole(...)")} s'emploient tels quels dans les contrôleurs de l'app.
 */
public class CompanionAppAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {
    private final UserRepository users;
    private final JdbcTemplate jdbc;

    CompanionAppAuthenticationConverter(UserRepository users, JdbcTemplate jdbc) {
        this.users = users;
        this.jdbc = jdbc;
    }

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        User user = users.findByIdWithRoles(memberId(jwt))
                .orElseThrow(() -> new InvalidBearerTokenException("Compte IceForge inactif ou introuvable."));
        String session = jwt.getClaimAsString(CompanionTokenCustomizer.CLAIM_SID);
        if (session == null || !sessionOpen(session, user.getUsername())) {
            throw new InvalidBearerTokenException("Session Icy Companion fermée.");
        }
        List<GrantedAuthority> authorities = CompanionLoginAuthenticationProvider.authorities(user);
        // Pas de mot de passe dans le principal : l'app ne s'en sert jamais.
        UserAuthDetails details = new UserAuthDetails(user.getId(), user.getUsername(), "", authorities);
        return new UsernamePasswordAuthenticationToken(details, jwt, authorities);
    }

    private static UUID memberId(Jwt jwt) {
        try {
            return UUID.fromString(jwt.getSubject());
        } catch (RuntimeException exception) {
            throw new InvalidBearerTokenException("Jeton sans membre.");
        }
    }

    private boolean sessionOpen(String sessionId, String username) {
        Integer open = jdbc.queryForObject(
                "SELECT COUNT(*) FROM oauth2_authorization WHERE id = ? AND registered_client_id = ? AND principal_name = ?",
                Integer.class, sessionId, CompanionAuthProperties.APP_CLIENT_ID, username);
        return open != null && open > 0;
    }
}
