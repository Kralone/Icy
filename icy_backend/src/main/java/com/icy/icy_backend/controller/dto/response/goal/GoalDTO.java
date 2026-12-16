package com.icy.icy_backend.controller.dto.response.goal;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GoalDTO {
    private Long id;
    private String name;
    private String description;
    private int target;
    private int current;
    private boolean pinned;
    /** Détails dépliés par défaut sur le tableau de bord, pour l'objectif épinglé. */
    private boolean dashboardExpanded;
    private boolean completed;
    private LocalDateTime createdAt;
    private Long parentId;
    /** Pôle de rattachement d'un objectif principal, s'il y en a un. */
    private String pole;
    private UUID userId;
    private String username;
    private String avatarUrl;
    private List<GoalMemberDTO> members;
    private List<GoalDTO> subGoals;
}



