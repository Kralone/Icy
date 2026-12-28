package com.icy.icy_backend.controller.front;

import com.icy.icy_backend.service.craft.CraftBlueprintService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;

/** Outil de craft : plans de fabrication en lecture publique. */
@RestController
@RequestMapping("/api/front/craft")
public class FrontCraftController {
    private final CraftBlueprintService blueprints;

    public FrontCraftController(CraftBlueprintService blueprints) {
        this.blueprints = blueprints;
    }

    @GetMapping("/blueprints")
    public ResponseEntity<BlueprintsResponse> listBlueprints() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(10)).cachePublic())
                .body(new BlueprintsResponse(blueprints.catalog()));
    }

    public record BlueprintsResponse(CraftBlueprintService.Catalog data) {}
}
