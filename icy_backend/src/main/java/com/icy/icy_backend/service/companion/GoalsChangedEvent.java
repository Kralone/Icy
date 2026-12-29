package com.icy.icy_backend.service.companion;

/** Un objectif de la guilde vient de changer (création, avancement, épinglage, suppression). */
public record GoalsChangedEvent(Long goalId, String action) {}
