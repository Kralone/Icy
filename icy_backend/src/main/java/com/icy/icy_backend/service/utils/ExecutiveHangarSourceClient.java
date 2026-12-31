package com.icy.icy_backend.service.utils;

import com.icy.icy_backend.config.CatalogSyncProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/**
 * Télécharge la page du site source et son script, puis en tire le réglage du minuteur. Les deux adresses
 * viennent de la configuration : rien de ce que la page contient ne décide d'une adresse à appeler.
 */
@Service
public class ExecutiveHangarSourceClient {
    private static final int MAX_BODY_BYTES = 512 * 1024;

    private final URI sourceUrl;
    private final URI scriptUrl;
    private final CatalogSyncProperties properties;
    private final RestTemplate restTemplate;

    @Autowired
    public ExecutiveHangarSourceClient(
            @Value("${icy.exec-hangar.source-url:https://exec.xyxyll.com/}") String sourceUrl,
            @Value("${icy.exec-hangar.script-path:app.js}") String scriptPath,
            CatalogSyncProperties properties
    ) {
        this(sourceUrl, scriptPath, properties, new RestTemplate(requestFactory()));
    }

    ExecutiveHangarSourceClient(
            String sourceUrl, String scriptPath, CatalogSyncProperties properties, RestTemplate restTemplate
    ) {
        this.sourceUrl = URI.create(sourceUrl);
        this.scriptUrl = this.sourceUrl.resolve(scriptPath);
        this.properties = properties;
        this.restTemplate = restTemplate;
    }

    public String sourceUrl() {
        return sourceUrl.toString();
    }

    public ExecutiveHangarSourceTimer fetch() {
        String html = download(sourceUrl);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        // Un script écrit dans la page elle-même se lit sans second téléchargement.
        if (ExecutiveHangarSourceParser.holdsTimer(html)) {
            return ExecutiveHangarSourceParser.parse(html, html, now);
        }
        String script = download(scriptUrl);
        if (!ExecutiveHangarSourceParser.holdsTimer(script)) {
            throw new ExecutiveHangarSourceException("Script du minuteur introuvable sur " + sourceUrl.getHost());
        }
        return ExecutiveHangarSourceParser.parse(html, script, now);
    }

    private String download(URI url) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.USER_AGENT, properties.getUserAgent());
        headers.set(HttpHeaders.ACCEPT, "text/html, application/javascript, text/javascript, */*;q=0.5");
        byte[] body;
        try {
            ResponseEntity<byte[]> response =
                    restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
            // Les redirections ne sont pas suivies : seule l'adresse configurée est appelée.
            if (!response.getStatusCode().is2xxSuccessful()) {
                throw new ExecutiveHangarSourceException(
                        "Réponse inattendue (" + response.getStatusCode().value() + ") : " + url);
            }
            body = response.getBody();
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
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory() {
            @Override
            protected void prepareConnection(HttpURLConnection connection, String httpMethod) throws IOException {
                super.prepareConnection(connection, httpMethod);
                connection.setInstanceFollowRedirects(false);
            }
        };
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(10));
        return factory;
    }
}
