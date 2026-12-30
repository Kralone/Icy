package com.icy.icy_backend.service.guide;

import com.icy.icy_backend.controller.dto.guide.GuideRequest;
import com.icy.icy_backend.db.entity.guide.Guide;
import com.icy.icy_backend.db.repository.guide.GuideRepository;
import com.icy.icy_backend.exception.definition.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.List;
import java.util.regex.Pattern;

@Service @RequiredArgsConstructor
public class GuideService {
    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private final GuideRepository repository;

    public List<Guide> listAdmin() { return repository.findAllByOrderByUpdatedAtDesc(); }
    public List<Guide> listPublished() { return repository.findAllByPublishedTrueOrderByUpdatedAtDesc(); }
    public Guide getPublished(String slug) { return repository.findBySlugAndPublishedTrue(slug).orElseThrow(() -> new ResourceNotFoundException("Guide introuvable")); }

    @Transactional
    public Guide save(Long id, GuideRequest request) {
        Guide guide = id == null ? new Guide() : repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Guide introuvable"));
        guide.setSlug(slug(request.getSlug()));
        guide.setTitle(required(request.getTitle(), "Le titre est obligatoire").trim());
        guide.setSummary(request.getSummary());
        guide.setContent(required(request.getContent(), "Le contenu est obligatoire"));
        guide.setStatus(request.getStatus() == null || request.getStatus().isBlank() ? "DRAFT" : request.getStatus().trim().toUpperCase());
        guide.setPublished(request.isPublished());
        guide.setGameVersion(request.getGameVersion());
        guide.setUpdatedAt(LocalDateTime.now());
        return repository.save(guide);
    }

    public void delete(Long id) { repository.deleteById(id); }
    /** Le slug sert d'adresse /guides/<slug> : le site ne reconnaît que minuscules, chiffres et tirets. */
    private String slug(String value) {
        String slug = required(value, "Le slug est obligatoire").trim().toLowerCase();
        if (!SLUG.matcher(slug).matches()) throw new IllegalArgumentException("Le slug n'accepte que des minuscules, des chiffres et des tirets");
        return slug;
    }
    private String required(String value, String message) { if (value == null || value.isBlank()) throw new IllegalArgumentException(message); return value; }
}
