package com.icy.icy_backend.service.companion;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.bouncycastle.crypto.digests.Blake2bDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Versions publiées d'Icy Companion.
 *
 * <p>L'installateur est rangé dans le volume des images, que nginx sert directement : le backend ne transporte
 * jamais un téléchargement. L'envoi n'a pas de mot de passe : seule la signature fait foi, et elle ne peut être
 * produite qu'avec la clé privée gardée par le dépôt de l'application. Une signature déjà publiée ne permet pas
 * de revenir en arrière, puisqu'elle porte sa version et que la version doit augmenter.</p>
 */
@Slf4j
@Service
public class CompanionReleaseService {

    static final String FOLDER = "companion";
    private static final String MANIFEST = "latest.json";
    private static final String PLATFORM = "windows-x86_64";
    private static final Pattern VERSION = Pattern.compile("\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}");
    /** nginx refuse déjà un envoi de plus de 50 Mo. */
    private static final long MAX_SIZE = 50L * 1024 * 1024;

    private final Path folder;
    private final String baseUrl;
    private final String publicKey;
    private final ObjectMapper json;

    public CompanionReleaseService(@Value("${icy.image.path:images}") String imagePath,
                                   @Value("${icy.image.base-url:http://localhost:8088/images/}") String imageBaseUrl,
                                   @Value("${icy.companion.update-public-key:}") String publicKey,
                                   ObjectMapper json) {
        this.folder = Paths.get(imagePath).toAbsolutePath().normalize().resolve(FOLDER);
        this.baseUrl = imageBaseUrl + FOLDER + "/";
        this.publicKey = publicKey;
        this.json = json;
    }

    /** Fichier attendu par le greffon de mise à jour de Tauri. */
    public record Manifest(String version, @JsonProperty("pub_date") String publishedAt, Map<String, Platform> platforms) {
        @JsonIgnore
        public String url() {
            return platforms.get(PLATFORM).url();
        }
    }

    public record Platform(String signature, String url) {}

    public Optional<Manifest> latest() throws IOException {
        Path manifest = folder.resolve(MANIFEST);
        return Files.isRegularFile(manifest) ? Optional.of(json.readValue(manifest.toFile(), Manifest.class)) : Optional.empty();
    }

    public synchronized Manifest publish(String requested, String encodedSignature, InputStream installer) throws IOException {
        if (publicKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (!VERSION.matcher(requested).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Version invalide.");
        }
        // Réécrite à partir de ses trois nombres : c'est elle, et non le texte reçu, qui nomme les fichiers.
        int[] parts = numbers(requested);
        String version = parts[0] + "." + parts[1] + "." + parts[2];
        // Tout ce qui suit est réservé à une signature valable : rien n'est lu ni écrit avant.
        MinisignSignature signature = MinisignSignature.parse(publicKey, encodedSignature)
                .filter(s -> s.version().filter(version::equals).isPresent())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Signature refusée."));
        String current = latest().map(Manifest::version).orElse(null);
        if (current != null && compare(version, current) <= 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Version déjà publiée : " + current + ".");
        }

        Files.createDirectories(folder);
        String name = fileName(version);
        Path part = folder.resolve(name + ".part");
        try {
            if (!signature.matches(copy(installer, part))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Signature refusée.");
            }
            Files.move(part, folder.resolve(name), StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(part);
        }

        Manifest manifest = new Manifest(version, Instant.now().truncatedTo(ChronoUnit.SECONDS).toString(),
                Map.of(PLATFORM, new Platform(encodedSignature.trim(), baseUrl + name)));
        Path draft = folder.resolve(MANIFEST + ".part");
        json.writeValue(draft.toFile(), manifest);
        Files.move(draft, folder.resolve(MANIFEST), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        log.info("Icy Companion {} publié", version);
        removeOlder(name, current == null ? null : fileName(current));
        return manifest;
    }

    private static Blake2bDigest copy(InputStream from, Path to) throws IOException {
        Blake2bDigest digest = MinisignSignature.digest();
        byte[] buffer = new byte[64 * 1024];
        long size = 0;
        try (OutputStream out = Files.newOutputStream(to)) {
            for (int read; (read = from.read(buffer)) != -1; ) {
                size += read;
                if (size > MAX_SIZE) {
                    throw new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE, "Installateur trop lourd.");
                }
                digest.update(buffer, 0, read);
                out.write(buffer, 0, read);
            }
        }
        return digest;
    }

    /** Garde la version publiée et la précédente, qu'un joueur peut être en train de télécharger. */
    private void removeOlder(String latest, String previous) {
        try (Stream<Path> files = Files.list(folder)) {
            for (Path file : files.toList()) {
                String name = file.getFileName().toString();
                if (name.endsWith(".exe") && !name.equals(latest) && !name.equals(previous)) {
                    Files.deleteIfExists(file);
                }
            }
        } catch (IOException e) {
            log.warn("Anciennes versions d'Icy Companion non supprimées", e);
        }
    }

    private static String fileName(String version) {
        return "Icy-Companion-" + version + "-setup.exe";
    }

    static int compare(String a, String b) {
        return Arrays.compare(numbers(a), numbers(b));
    }

    private static int[] numbers(String version) {
        return Arrays.stream(version.split("\\.")).mapToInt(Integer::parseInt).toArray();
    }
}
