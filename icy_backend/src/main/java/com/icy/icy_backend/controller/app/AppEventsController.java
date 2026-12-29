package com.icy.icy_backend.controller.app;

import com.icy.icy_backend.security.AuthUtils;
import com.icy.icy_backend.security.companion.CompanionAppAuthentication;
import com.icy.icy_backend.service.companion.AppEventStream;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.time.Instant;

/** Flux d'événements d'Icy Companion : ce qui change sur IceForge pour le membre connecté. */
@RestController
@RequestMapping("/api/app/events")
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppEventsController {
    private final AppEventStream stream;

    public AppEventsController(AppEventStream stream) {
        this.stream = stream;
    }

    @GetMapping(produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(HttpServletResponse response) {
        // Le relais Nginx ne doit ni tamponner ni garder en cache un flux.
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-store");
        return stream.open(AuthUtils.getCurrentUserId(), remainingTokenLife());
    }

    /** Le flux se ferme avec le jeton qui l'a ouvert. */
    private static Duration remainingTokenLife() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        Instant expiresAt = authentication instanceof CompanionAppAuthentication app ? app.getExpiresAt() : null;
        return expiresAt == null ? Duration.ofMinutes(5) : Duration.between(Instant.now(), expiresAt);
    }
}
