package com.icy.icy_backend.security.companion;

import com.icy.icy_backend.db.entity.user.Role;
import com.icy.icy_backend.db.entity.user.User;
import com.icy.icy_backend.db.entity.user.UserRole;
import com.icy.icy_backend.db.repository.user.UserRepository;
import com.icy.icy_backend.security.UserAuthDetails;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

class CompanionAppAuthenticationConverterTest {
    private final UserRepository users = Mockito.mock(UserRepository.class);
    private final JdbcTemplate jdbc = Mockito.mock(JdbcTemplate.class);
    private final CompanionAppAuthenticationConverter converter = new CompanionAppAuthenticationConverter(users, jdbc);

    @Test
    void theMemberIsReadFromTheDatabaseNotFromTheToken() {
        User user = member("pilote", "OFFICIER");
        when(users.findByIdWithRoles(user.getId())).thenReturn(Optional.of(user));
        sessionCount("session-1", user.getId().toString(), 1);

        var authentication = converter.convert(token(user.getId().toString(), "session-1"));

        assertThat(authentication.isAuthenticated()).isTrue();
        UserAuthDetails principal = (UserAuthDetails) authentication.getPrincipal();
        assertThat(principal.getId()).isEqualTo(user.getId());
        assertThat(principal.getUsername()).isEqualTo("pilote");
        assertThat(principal.getPassword()).isEmpty();
        // Le jeton annonce MEMBRE : ce sont les rôles en base qui comptent.
        assertThat(authentication.getAuthorities()).extracting(GrantedAuthority::getAuthority).containsExactly("ROLE_OFFICIER");
    }

    @Test
    void theTokenExpiryOutlivesTheErasedCredentials() {
        User user = member("pilote", "MEMBRE");
        when(users.findByIdWithRoles(user.getId())).thenReturn(Optional.of(user));
        sessionCount("session-1", user.getId().toString(), 1);
        Jwt jwt = token(user.getId().toString(), "session-1");

        var authentication = (CompanionAppAuthentication) converter.convert(jwt);
        // Ce que fait Spring après l'authentification.
        authentication.eraseCredentials();

        assertThat(authentication.getCredentials()).isNull();
        assertThat(authentication.getExpiresAt()).isEqualTo(jwt.getExpiresAt());
    }

    @Test
    void aDeactivatedOrUnknownMemberIsRefused() {
        UUID id = UUID.randomUUID();
        when(users.findByIdWithRoles(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> converter.convert(token(id.toString(), "session-1")))
                .isInstanceOf(InvalidBearerTokenException.class);
    }

    @Test
    void aClosedSessionIsRefusedBeforeTheTokenExpires() {
        User user = member("pilote", "MEMBRE");
        when(users.findByIdWithRoles(user.getId())).thenReturn(Optional.of(user));
        sessionCount("session-1", user.getId().toString(), 0);

        assertThatThrownBy(() -> converter.convert(token(user.getId().toString(), "session-1")))
                .isInstanceOf(InvalidBearerTokenException.class);
    }

    @Test
    void aTokenWithoutMemberOrSessionIsRefused() {
        User user = member("pilote", "MEMBRE");
        when(users.findByIdWithRoles(user.getId())).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> converter.convert(token("icy-companion-service", "session-1")))
                .isInstanceOf(InvalidBearerTokenException.class);
        assertThatThrownBy(() -> converter.convert(token(user.getId().toString(), null)))
                .isInstanceOf(InvalidBearerTokenException.class);
    }

    private void sessionCount(String session, String principalName, int count) {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(session), eq(CompanionAuthProperties.APP_CLIENT_ID), eq(principalName)))
                .thenReturn(count);
    }

    private static Jwt token(String subject, String session) {
        Jwt.Builder builder = Jwt.withTokenValue("jeton").header("alg", "RS256").subject(subject)
                .claim("roles", java.util.List.of("ROLE_MEMBRE"))
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(300));
        if (session != null) builder.claim("sid", session);
        return builder.build();
    }

    private static User member(String username, String roleName) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setUsername(username);
        Role role = new Role();
        role.setName(roleName);
        UserRole userRole = new UserRole();
        userRole.setRole(role);
        userRole.setUser(user);
        user.getRoles().add(userRole);
        return user;
    }
}
