package com.icy.icy_backend.service.wikelo;

import com.icy.icy_backend.service.catalog.CatalogMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Images des fiches du catalogue, par identifiant de l'API. L'image de remplacement générique n'en est pas une. */
@Service
public class WikeloCatalogImages {
    private final NamedParameterJdbcTemplate jdbc;

    public WikeloCatalogImages(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Map<String, String> byExternalId(Collection<String> externalIds) {
        Set<String> ids = new HashSet<>();
        for (String id : externalIds) if (id != null && !id.isBlank()) ids.add(id);
        if (ids.isEmpty()) return Map.of();
        Map<String, String> images = new HashMap<>();
        jdbc.query("""
                SELECT external_id, image_url FROM catalog.entries
                WHERE source = :source AND active AND NOT image_is_fallback AND external_id IN (:ids)
                """, Map.of("source", CatalogMapper.WIKI_SOURCE, "ids", ids), rs -> {
            String url = rs.getString(2);
            if (usable(url)) images.put(rs.getString(1), url);
        });
        return images;
    }

    /** Adresse HTTPS de la source, ou chemin du site choisi par un administrateur dans la correction d'image. */
    private static boolean usable(String url) {
        return url != null && (url.startsWith("https://") || url.startsWith("/images/") || url.startsWith("/assets/"));
    }
}
