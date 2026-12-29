package com.icy.icy_backend.security.companion;

import com.icy.icy_backend.security.UserAuthDetails;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.Collection;
import java.util.Objects;

/**
 * Membre authentifié par un jeton de l'app. Garde la fin de validité du jeton à part : Spring efface le jeton
 * lui-même (les « credentials ») une fois l'authentification faite.
 */
public final class CompanionAppAuthentication extends UsernamePasswordAuthenticationToken {
    private final Instant expiresAt;

    CompanionAppAuthentication(UserAuthDetails member, Jwt jwt, Collection<? extends GrantedAuthority> authorities) {
        super(member, jwt, authorities);
        this.expiresAt = jwt.getExpiresAt();
    }

    /** Fin de validité du jeton qui a ouvert l'appel, ou {@code null} s'il n'en porte pas. */
    public Instant getExpiresAt() {
        return expiresAt;
    }

    @Override
    public boolean equals(Object other) {
        return super.equals(other) && other instanceof CompanionAppAuthentication that && Objects.equals(expiresAt, that.expiresAt);
    }

    @Override
    public int hashCode() {
        return 31 * super.hashCode() + Objects.hashCode(expiresAt);
    }
}
