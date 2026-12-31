package com.icy.icy_backend.service.companion;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.controller.front.FrontCompanionController;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.server.ResponseStatusException;

import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Clé et signatures produites par « tauri signer » avec une clé jetable, dont la partie privée n'existe plus. */
class CompanionReleaseServiceTest {

    private static final String KEY = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDBCRTcyNjNBMTUyNDY3MzMKUldRelp5UVZPaWJuQ3dRRGg3UGtMaHRnTERMcFA0cTBwdXJydk9zemp1R1FiaGNYazJtb3BNYm4K";
    private static final String SIGNED_020 = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVRelp5UVZPaWJuQ3g3aXFYWEpaOTdrYkxUNjJ1cGtqMHNyTGZxaHFWSHVQUGp4ak1DT2xCMlI3MmpOQVo1eW1JUUZSZVliWlFZK1pGTldOTGVLUGUzVmhFUFVmV3VqVGdRPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4NzMxODE1CWZpbGU6YS5leGUJdmVyc2lvbjowLjIuMApmV2w3bDVOMWV6YWFWSlQ3c09mQ21DaExJSDJBRHBXb2hlTkVrMnBWeVVOdHlvK3U1M0N0MllHWDgrZGZnTHhuUDlqWndMMFZiZCt6Y2JpbnRIWC9BUT09Cg==";
    private static final String SIGNED_030 = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVRelp5UVZPaWJuQzlSeHVjMW1KL2w4dFQ1djNtNm9VYmt0WjJiQkc2Q3VTU2Z3dUdGWWxPeUJKWUxPbE5vbThRNXUwcExaVXJvdERuWTNQTEdTbmNCZStFMWphZDlUblFZPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4NzMxODE0CWZpbGU6Yi5leGUJdmVyc2lvbjowLjMuMApPT0JXbUdKY1UrL0JRRkphcHV3OHR1a0xZL0VNQU9WREFMWU14eGhMMkhCekhUZEhQV2VoUmI1QVBQNWs4UjdiM1lsSW9TeU9HcDh1ek0yNVJCeU9DQT09Cg==";
    private static final String FILE_020 = "installateur factice 0.2.0";
    private static final String FILE_030 = "installateur factice 0.3.0";

    @TempDir
    Path images;
    private CompanionReleaseService service;

    @BeforeEach
    void setUp() {
        service = service(KEY);
    }

    private CompanionReleaseService service(String key) {
        return new CompanionReleaseService(images.toString(), "https://iceforge.fr/images/", key, new ObjectMapper());
    }

    private static InputStream body(String content) {
        return new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8));
    }

    private int refused(String version, String signature, InputStream body) {
        return assertThrows(ResponseStatusException.class, () -> service.publish(version, signature, body)).getStatusCode().value();
    }

    private List<String> files() throws IOException {
        try (Stream<Path> files = Files.list(images.resolve("companion"))) {
            return files.map(f -> f.getFileName().toString()).sorted().toList();
        }
    }

    @Test
    void publishesASignedVersion() throws IOException {
        assertTrue(service.latest().isEmpty());

        service.publish("0.2.0", SIGNED_020, body(FILE_020));

        var latest = service.latest().orElseThrow();
        assertEquals("0.2.0", latest.version());
        assertEquals("https://iceforge.fr/images/companion/Icy-Companion-0.2.0-setup.exe", latest.url());
        assertEquals(SIGNED_020, latest.platforms().get("windows-x86_64").signature());
        assertEquals(FILE_020, Files.readString(images.resolve("companion/Icy-Companion-0.2.0-setup.exe")));
    }

    @Test
    void keepsOnlyTheLatestAndThePreviousInstaller() throws IOException {
        service.publish("0.2.0", SIGNED_020, body(FILE_020));
        Files.writeString(images.resolve("companion/Icy-Companion-0.1.0-setup.exe"), "ancien");
        service.publish("0.3.0", SIGNED_030, body(FILE_030));

        assertEquals("0.3.0", service.latest().orElseThrow().version());
        assertEquals(List.of("Icy-Companion-0.2.0-setup.exe", "Icy-Companion-0.3.0-setup.exe", "latest.json"), files());
    }

    @Test
    void refusesAModifiedInstallerAndLeavesNothingBehind() throws IOException {
        assertEquals(403, refused("0.2.0", SIGNED_020, body("installateur modifié")));
        assertTrue(service.latest().isEmpty());
        assertEquals(List.of(), files());
    }

    /** Sans signature valable, le corps de la requête ne doit même pas être lu. */
    @Test
    void refusesABadSignatureBeforeReadingTheBody() throws IOException {
        InputStream unread = new InputStream() {
            @Override
            public int read() {
                throw new AssertionError("corps lu avant la vérification");
            }
        };
        assertEquals(403, refused("0.2.0", "n'importe quoi", unread));
        assertEquals(403, refused("0.2.0", "", unread));
        // Signature valable, mais pour une autre version que celle annoncée.
        assertEquals(403, refused("0.9.0", SIGNED_020, unread));
        // Version réécrite dans le commentaire : la signature globale ne correspond plus.
        String forged = new String(Base64.getDecoder().decode(SIGNED_020), StandardCharsets.UTF_8).replace("version:0.2.0", "version:0.9.0");
        assertEquals(403, refused("0.9.0", Base64.getEncoder().encodeToString(forged.getBytes(StandardCharsets.UTF_8)), unread));
        assertEquals(400, refused("../../etc", SIGNED_020, unread));
        assertFalse(Files.exists(images.resolve("companion")));
    }

    @Test
    void refusesToGoBackOrToReplaceAVersion() throws IOException {
        service.publish("0.3.0", SIGNED_030, body(FILE_030));
        assertEquals(409, refused("0.2.0", SIGNED_020, body(FILE_020)));
        assertEquals(409, refused("0.3.0", SIGNED_030, body(FILE_030)));
        assertEquals("0.3.0", service.latest().orElseThrow().version());
    }

    @Test
    void isClosedWithoutAPublicKey() {
        service = service("");
        assertEquals(404, refused("0.2.0", SIGNED_020, body(FILE_020)));
    }

    /** Le même échange que GitHub Actions, l'application et le lien donné aux joueurs. */
    @Test
    void servesTheReleaseOverHttp() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new FrontCompanionController(service)).build();
        mvc.perform(get("/api/front/companion/latest.json")).andExpect(status().isNotFound());
        mvc.perform(get("/api/front/companion/download")).andExpect(status().isNotFound());

        mvc.perform(put("/api/front/companion/releases/0.2.0").header("X-Release-Signature", SIGNED_020)
                .contentType("application/octet-stream").content(FILE_020)).andExpect(status().isOk());

        String url = "https://iceforge.fr/images/companion/Icy-Companion-0.2.0-setup.exe";
        mvc.perform(get("/api/front/companion/latest.json")).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value("0.2.0"))
                .andExpect(jsonPath("$.pub_date").exists())
                .andExpect(jsonPath("$.url").doesNotExist())
                .andExpect(jsonPath("$.platforms.windows-x86_64.url").value(url))
                .andExpect(jsonPath("$.platforms.windows-x86_64.signature").value(SIGNED_020));
        mvc.perform(get("/api/front/companion/download")).andExpect(status().isFound()).andExpect(header().string("Location", url));
    }

    @Test
    void comparesVersionsAsNumbers() {
        assertTrue(CompanionReleaseService.compare("0.10.0", "0.9.9") > 0);
        assertTrue(CompanionReleaseService.compare("1.0.0", "0.99.0") > 0);
        assertEquals(0, CompanionReleaseService.compare("1.2.3", "1.2.3"));
    }
}
