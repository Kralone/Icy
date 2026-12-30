package com.icy.icy_backend.security;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.UnsupportedJwtException;
import io.jsonwebtoken.security.Keys;
import io.jsonwebtoken.security.SignatureException;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtUtilTest {

    @Test
    void generateAndValidateTokenRoundTrip() {
        JwtUtil jwtUtil = new JwtUtil(
                "01234567890123456789012345678901",
                60_000,
                120_000
        );

        String token = jwtUtil.generateAccessToken(
                "alice",
                List.of(new SimpleGrantedAuthority("ROLE_ADMIN")),
                UUID.randomUUID()
        );

        assertThat(jwtUtil.validateToken(token)).isTrue();
        assertThat(jwtUtil.validateRefreshToken(token)).isFalse();
        assertThat(jwtUtil.validatePasswordResetToken(token)).isFalse();
        assertThat(jwtUtil.getSubjectFromToken(token)).isEqualTo("alice");
        assertThat(jwtUtil.extractRoles(token)).contains("ROLE_ADMIN");
    }

    @Test
    void tokenTypesCannotBeUsedInterchangeably() {
        JwtUtil jwtUtil = new JwtUtil(
                "01234567890123456789012345678901",
                60_000,
                120_000
        );
        UUID userId = UUID.randomUUID();

        String refreshToken = jwtUtil.generateRefreshToken("alice", userId);
        String resetToken = jwtUtil.generatePasswordResetToken("alice", userId);

        assertThat(jwtUtil.validateRefreshToken(refreshToken)).isTrue();
        assertThat(jwtUtil.getUserIdFromToken(refreshToken)).isEqualTo(userId);
        assertThat(jwtUtil.validateToken(refreshToken)).isFalse();
        assertThat(jwtUtil.validatePasswordResetToken(resetToken)).isTrue();
        assertThat(jwtUtil.validateToken(resetToken)).isFalse();
        assertThat(jwtUtil.getUserIdFromToken(resetToken)).isEqualTo(userId);
    }

    @Test
    void invalidTokenReturnsFalse() {
        JwtUtil jwtUtil = new JwtUtil(
                "01234567890123456789012345678901",
                60_000,
                120_000
        );

        assertThat(jwtUtil.validateToken("not-a-jwt")).isFalse();
    }

    // CVE-2026-142242 (jjwt <= 0.13.0) : un JWE compressé peut saturer la mémoire à la décompression.
    // Le parseur n'a aucune clé de déchiffrement : un JWE doit être refusé avant tout déchiffrement.
    @Test
    void compressedEncryptedTokenIsRejectedBeforeDecryption() {
        JwtUtil jwtUtil = new JwtUtil(
                "01234567890123456789012345678901",
                60_000,
                120_000
        );
        KeyPair recipient = Jwts.SIG.RS256.keyPair().build();
        String jwe = Jwts.builder()
                .subject("alice")
                .claim("padding", "A".repeat(1_000_000))
                .compressWith(Jwts.ZIP.DEF)
                .encryptWith(recipient.getPublic(), Jwts.KEY.RSA_OAEP_256, Jwts.ENC.A256GCM)
                .compact();

        assertThat(jwe.length()).isLessThan(10_000);
        assertThat(jwtUtil.validateToken(jwe)).isFalse();
        assertThatThrownBy(() -> jwtUtil.getSubjectFromToken(jwe))
                .isInstanceOf(UnsupportedJwtException.class);
    }

    // La signature est vérifiée avant la décompression : un jeton compressé signé par une autre clé
    // est refusé sans être décompressé.
    @Test
    void compressedTokenSignedWithAnotherKeyIsRejectedBeforeDecompression() {
        JwtUtil jwtUtil = new JwtUtil(
                "01234567890123456789012345678901",
                60_000,
                120_000
        );
        String forged = Jwts.builder()
                .subject("alice")
                .claim("padding", "A".repeat(1_000_000))
                .compressWith(Jwts.ZIP.DEF)
                .signWith(Keys.hmacShaKeyFor("98765432109876543210987654321098".getBytes(StandardCharsets.UTF_8)),
                        Jwts.SIG.HS256)
                .compact();

        assertThat(forged.length()).isLessThan(10_000);
        assertThat(jwtUtil.validateToken(forged)).isFalse();
        assertThatThrownBy(() -> jwtUtil.getSubjectFromToken(forged))
                .isInstanceOf(SignatureException.class);
    }
}
