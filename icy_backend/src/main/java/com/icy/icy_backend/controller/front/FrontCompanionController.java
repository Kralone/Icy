package com.icy.icy_backend.controller.front;

import com.icy.icy_backend.service.companion.CompanionReleaseService;
import com.icy.icy_backend.service.companion.CompanionReleaseService.Manifest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.net.URI;

/** Icy Companion : dernière version, lien de téléchargement et envoi d'une version signée. */
@RestController
@RequestMapping("/api/front/companion")
public class FrontCompanionController {

    private final CompanionReleaseService releases;

    public FrontCompanionController(CompanionReleaseService releases) {
        this.releases = releases;
    }

    /** Lu par l'application pour se mettre à jour. */
    @GetMapping("/latest.json")
    public ResponseEntity<Manifest> latest() throws IOException {
        return ResponseEntity.of(releases.latest());
    }

    /** Lien fixe à donner aux joueurs. */
    @GetMapping("/download")
    public ResponseEntity<Void> download() throws IOException {
        return releases.latest()
                .map(m -> ResponseEntity.status(HttpStatus.FOUND).location(URI.create(m.url())).<Void>build())
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    /** Envoi par GitHub Actions. L'autorisation est la signature elle-même : voir {@link CompanionReleaseService}. */
    @PutMapping("/releases/{version}")
    public Manifest publish(@PathVariable String version,
                            @RequestHeader("X-Release-Signature") String signature,
                            HttpServletRequest request) throws IOException {
        return releases.publish(version, signature, request.getInputStream());
    }
}
