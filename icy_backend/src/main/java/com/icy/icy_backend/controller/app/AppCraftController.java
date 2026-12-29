package com.icy.icy_backend.controller.app;

import com.icy.icy_backend.controller.craft.CraftListController.ChoiceRequest;
import com.icy.icy_backend.controller.craft.CraftListController.CountRequest;
import com.icy.icy_backend.controller.craft.CraftListController.GatheredRequest;
import com.icy.icy_backend.security.AuthUtils;
import com.icy.icy_backend.service.craft.CraftList;
import com.icy.icy_backend.service.craft.CraftListService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Liste de fabrication du membre, vue d'Icy Companion : la même que sur la page Craft du site.
 * Les plans eux-mêmes sont publics (/api/front/craft/blueprints).
 */
@RestController
@RequestMapping("/api/app/craft/list")
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppCraftController {
    private final CraftListService lists;

    public AppCraftController(CraftListService lists) {
        this.lists = lists;
    }

    @GetMapping
    public CraftList get() {
        return lists.get(AuthUtils.getCurrentUserId());
    }

    @PutMapping("/entries/{planId}")
    public CraftList setCount(@PathVariable String planId, @RequestBody CountRequest request) {
        return lists.setCount(AuthUtils.getCurrentUserId(), planId, request.count());
    }

    @DeleteMapping("/entries")
    public CraftList clear() {
        return lists.clear(AuthUtils.getCurrentUserId());
    }

    @PutMapping("/choices/{planId}")
    public CraftList setChoice(@PathVariable String planId, @RequestBody ChoiceRequest request) {
        return lists.setChoice(AuthUtils.getCurrentUserId(), planId, request.included());
    }

    @PutMapping("/gathered/{materialId}")
    public CraftList setGathered(@PathVariable String materialId, @RequestBody GatheredRequest request) {
        return lists.setGathered(AuthUtils.getCurrentUserId(), materialId, request.amount());
    }
}
