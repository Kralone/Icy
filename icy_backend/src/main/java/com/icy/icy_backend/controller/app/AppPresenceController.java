package com.icy.icy_backend.controller.app;

import com.icy.icy_backend.controller.dto.app.AppPresenceDtos;
import com.icy.icy_backend.security.AuthUtils;
import com.icy.icy_backend.service.companion.AppPresenceService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** Présence des membres, pour Icy Companion : chacun envoie son état et reçoit la liste des membres présents. */
@RestController
@RequestMapping("/api/app/presence")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppPresenceController {
    private final AppPresenceService presence;

    @GetMapping
    public AppPresenceDtos.Snapshot list() {
        return presence.snapshot();
    }

    @PutMapping
    public AppPresenceDtos.Snapshot report(@RequestBody AppPresenceDtos.Report report) {
        return presence.report(AuthUtils.getCurrentUserId(), report);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leave() {
        presence.leave(AuthUtils.getCurrentUserId());
    }
}
