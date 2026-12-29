package com.icy.icy_backend.controller;

import com.icy.icy_backend.controller.app.AppPresenceController;
import com.icy.icy_backend.controller.dto.app.AppPresenceDtos;
import com.icy.icy_backend.controller.support.TestAuth;
import com.icy.icy_backend.controller.support.TestMethodSecurityConfig;
import com.icy.icy_backend.exception.GlobalExceptionHandler;
import com.icy.icy_backend.security.JwtAuthenticationFilter;
import com.icy.icy_backend.security.SecurityConfig;
import com.icy.icy_backend.service.common.MessageService;
import com.icy.icy_backend.service.companion.AppPresenceService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AppPresenceController.class, excludeFilters = @ComponentScan.Filter(
        type = FilterType.ASSIGNABLE_TYPE,
        classes = {SecurityConfig.class, JwtAuthenticationFilter.class, GlobalExceptionHandler.class}
))
@AutoConfigureMockMvc(addFilters = false)
@Import({TestMethodSecurityConfig.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = "icy.companion-auth.enabled=true")
class AppPresenceControllerTest {
    private static final UUID MEMBER = UUID.fromString("00000000-0000-0000-0000-000000000021");
    private static final AppPresenceDtos.Snapshot LIST = new AppPresenceDtos.Snapshot(List.of(
            new AppPresenceDtos.Member(MEMBER, "Kralone", null, "in_game")));

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AppPresenceService presence;

    @MockitoBean
    private MessageService messageService;

    // Un autre test de contrôleur peut laisser un membre connecté dans le contexte du fil d'exécution.
    @BeforeEach
    @AfterEach
    void forgetCaller() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aVisitorSeesAndSendsNothing() throws Exception {
        mockMvc.perform(get("/api/app/presence")).andExpect(status().isUnauthorized());
        mockMvc.perform(put("/api/app/presence").contentType("application/json").content("{\"state\":\"online\"}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/app/presence")).andExpect(status().isUnauthorized());
        verifyNoInteractions(presence);
    }

    @Test
    void aMemberReportsTheirStateAndGetsTheList() throws Exception {
        when(presence.report(MEMBER, new AppPresenceDtos.Report("in_game"))).thenReturn(LIST);

        mockMvc.perform(put("/api/app/presence").with(TestAuth.user(MEMBER, "MEMBRE")).contentType("application/json").content("{\"state\":\"in_game\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members[0].username").value("Kralone"))
                .andExpect(jsonPath("$.members[0].state").value("in_game"))
                .andExpect(content().json("{\"members\":[{\"userId\":\"" + MEMBER + "\",\"username\":\"Kralone\",\"avatarUrl\":null,\"state\":\"in_game\"}]}", org.springframework.test.json.JsonCompareMode.STRICT));
    }

    @Test
    void aMemberReadsTheListWithoutReporting() throws Exception {
        when(presence.snapshot()).thenReturn(LIST);

        mockMvc.perform(get("/api/app/presence").with(TestAuth.user(MEMBER, "MEMBRE"))).andExpect(status().isOk()).andExpect(jsonPath("$.members.length()").value(1));
    }

    @Test
    void aMemberLeaves() throws Exception {
        mockMvc.perform(delete("/api/app/presence").with(TestAuth.user(MEMBER, "MEMBRE"))).andExpect(status().isNoContent());
        verify(presence).leave(MEMBER);
    }
}
