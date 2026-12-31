package com.icy.icy_backend.service.utils;

import com.icy.icy_backend.config.CatalogSyncProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Télécharge la page du site source et son script, puis en tire le réglage du minuteur. */
@Service
public class ExecutiveHangarSourceClient {
    private static final Pattern SCRIPT_SRC = Pattern.compile(
            "<script[^>]*\\ssrc\\s*=\\s*['\"]([^'\"]+)['\"]", Pattern.CASE_INSENSITIVE);
    private static final int MAX_SCRIPTS = 3;
    private static final int MAX_BODY_BYTES = 512 * 1024;

    private final URI sourceUrl;
    private final CatalogSyncProperties properties;
    private final RestTemplate restTemplate;

    @Autowired
    public ExecutiveHangarSourceClient(
            @Value("${icy.exec-hangar.source-url:https://exec.xyxyll.com/}") String sourceUrl,
            CatalogSyncProperties properties
    ) {
        this(sourceUrl, properties, new RestTemplate(requestFactory()));
    }

    ExecutiveHangarSourceClient(String sourceUrl, CatalogSyncProperties properties, RestTemplate restTemplate) {
        this.sourceUrl = URI.create(sourceUrl);
        this.properties = properties;
        this.restTemplate = restTemplate;
    }

    public String sourceUrl() {
        return sourceUrl.toString();
    }

    public ExecutiveHangarSourceTimer fetch() {
        String html = download(sourceUrl);
        for (URI scriptUrl : scriptUrls(html)) {
            String script = download(scriptUrl);
            if (ExecutiveHangarSourceParser.holdsTimer(script)) {
                return ExecutiveHangarSourceParser.parse(html, script, OffsetDateTime.now(ZoneOffset.UTC));
            }
        }
        throw new ExecutiveHangarSourceException("Script du minuteur introuvable sur " + sourceUrl.getHost());
    }

    /** Scripts servis par le site lui-même, dans l'ordre de la page ; `app.js` si la page n'en déclare aucun. */
    private List<URI> scriptUrls(String html) {
        List<URI> urls = new ArrayList<>();
        Matcher matcher = SCRIPT_SRC.matcher(html);
        while (matcher.find() && urls.size() < MAX_SCRIPTS) {
            try {
                URI resolved = sourceUrl.resolve(matcher.group(1).trim());
                if (sameOrigin(resolved) && !urls.contains(resolved)) urls.add(resolved);
            } catch (IllegalArgumentException ignored) {
                // Adresse de script invalide : on passe à la suivante.
            }
        }
        if (urls.isEmpty()) urls.add(sourceUrl.resolve("app.js"));
        return urls;
    }

    private boolean sameOrigin(URI url) {
        return "https".equalsIgnoreCase(url.getScheme())
                && sourceUrl.getHost() != null
                && sourceUrl.getHost().equalsIgnoreCase(url.getHost())
                && sourceUrl.getPort() == url.getPort();
    }

    private String download(URI url) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.USER_AGENT, properties.getUserAgent());
        headers.set(HttpHeaders.ACCEPT, "text/html, application/javascript, text/javascript, */*;q=0.5");
        byte[] body;
        try {
            body = restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), byte[].class).getBody();
        } catch (RestClientException exception) {
            throw new ExecutiveHangarSourceException("Source injoignable : " + url, exception);
        }
        if (body == null || body.length == 0) {
            throw new ExecutiveHangarSourceException("Réponse vide : " + url);
        }
        if (body.length > MAX_BODY_BYTES) {
            throw new ExecutiveHangarSourceException("Réponse trop volumineuse : " + url);
        }
        return new String(body, StandardCharsets.UTF_8);
    }

    private static SimpleClientHttpRequestFactory requestFactory() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(10));
        return factory;
    }
}
