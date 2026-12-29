package com.icy.icy_backend.websocket;

import com.icy.icy_backend.websocket.dto.GoalWebSocketMessage;
import com.icy.icy_backend.service.companion.GoalsChangedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

@Service
public class GoalWebSocketService {
    private static final Logger logger = LoggerFactory.getLogger(GoalWebSocketService.class);
    private static final String DESTINATION = "/topic/goals";

    private final SimpMessagingTemplate messagingTemplate;
    private final ApplicationEventPublisher events;

    public GoalWebSocketService(SimpMessagingTemplate messagingTemplate, ApplicationEventPublisher events) {
        this.messagingTemplate = messagingTemplate;
        this.events = events;
    }

    public void sendGoalUpdate(Long goalId, String action) {
        GoalWebSocketMessage payload = new GoalWebSocketMessage("Goal update", goalId, action);
        logger.info("🔁 Envoi WebSocket objectif : id={} action={}", goalId, action);
        messagingTemplate.convertAndSend(DESTINATION, payload);
        // Icy Companion suit les mêmes changements par son propre flux.
        events.publishEvent(new GoalsChangedEvent(goalId, action));
    }
}
