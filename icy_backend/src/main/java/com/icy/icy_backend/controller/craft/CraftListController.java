package com.icy.icy_backend.controller.craft;

import com.icy.icy_backend.security.AuthUtils;
import com.icy.icy_backend.service.craft.CraftList;
import com.icy.icy_backend.service.craft.CraftListService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** Liste de fabrication du membre connecté. Chaque écriture rend la liste à jour. */
@RestController
@RequestMapping("/api/craft/list")
@PreAuthorize("isAuthenticated()")
public class CraftListController {
    private final CraftListService lists;

    public CraftListController(CraftListService lists) {
        this.lists = lists;
    }

    public record CountRequest(int count) {}

    public record ChoiceRequest(List<Boolean> included) {}

    public record GatheredRequest(Double amount) {}

    public record ImportRequest(List<CraftList.Entry> entries, Map<String, List<Boolean>> choices) {}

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

    @PostMapping("/import")
    public CraftList importLocal(@RequestBody ImportRequest request) {
        return lists.importLocal(AuthUtils.getCurrentUserId(), request.entries(), request.choices());
    }
}
