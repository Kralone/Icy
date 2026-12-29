package com.icy.icy_backend.service.craft;

import java.util.UUID;

/** La liste de fabrication d'un membre vient d'être modifiée. */
public record CraftListChangedEvent(UUID userId, long version) {}
