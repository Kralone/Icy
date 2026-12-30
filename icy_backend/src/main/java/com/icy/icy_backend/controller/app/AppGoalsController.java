package com.icy.icy_backend.controller.app;

import com.icy.icy_backend.controller.dto.response.goal.GoalDTO;
import com.icy.icy_backend.service.goal.GoalService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Objectifs de la guilde, vus d'Icy Companion : les mêmes que sur le site, en lecture. */
@RestController
@RequestMapping("/api/app/goals")
@ConditionalOnProperty(prefix = "icy.companion-auth", name = "enabled", havingValue = "true")
public class AppGoalsController {
    private final GoalService goals;

    public AppGoalsController(GoalService goals) {
        this.goals = goals;
    }

    @GetMapping
    public List<GoalDTO> goals() {
        return goals.getAllTopLevelGoals();
    }
}
