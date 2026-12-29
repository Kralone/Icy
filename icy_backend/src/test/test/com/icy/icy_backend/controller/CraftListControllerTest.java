package com.icy.icy_backend.controller;

import com.icy.icy_backend.controller.craft.CraftListController;
import com.icy.icy_backend.controller.support.TestAuth;
import com.icy.icy_backend.controller.support.TestMethodSecurityConfig;
import com.icy.icy_backend.exception.GlobalExceptionHandler;
import com.icy.icy_backend.security.JwtAuthenticationFilter;
import com.icy.icy_backend.security.SecurityConfig;
import com.icy.icy_backend.service.common.MessageService;
import com.icy.icy_backend.service.craft.CraftList;
import com.icy.icy_backend.service.craft.CraftListService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = CraftListController.class, excludeFilters = @ComponentScan.Filter(
        type = FilterType.ASSIGNABLE_TYPE,
        classes = {SecurityConfig.class, JwtAuthenticationFilter.class, GlobalExceptionHandler.class}
))
@AutoConfigureMockMvc(addFilters = false)
@Import({TestMethodSecurityConfig.class, GlobalExceptionHandler.class})
class CraftListControllerTest {
    private static final UUID MEMBER = UUID.fromString("00000000-0000-0000-0000-000000000021");
    private static final String PLAN = "b04aff42-d892-4ca9-991e-101c869a7caa";
    private static final String MATERIAL = "32c57a12-5de5-49b1-827a-9fd80278fbc4";
    private static final CraftList LIST = new CraftList(true, 3, List.of(new CraftList.Entry(PLAN, 2)),
            Map.of(PLAN, List.of(true, false)), Map.of(MATERIAL, 0.64), OffsetDateTime.parse("2026-12-29T16:00:00Z"));

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CraftListService lists;

    @MockitoBean
    private MessageService messageService;

    @AfterEach
    void forgetCaller() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aVisitorHasNoListOnTheServer() throws Exception {
        mockMvc.perform(get("/api/craft/list")).andExpect(status().isUnauthorized());
        mockMvc.perform(put("/api/craft/list/entries/" + PLAN).contentType("application/json").content("{\"count\":1}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(lists);
    }

    @Test
    void aMemberReadsTheirList() throws Exception {
        when(lists.get(MEMBER)).thenReturn(LIST);

        mockMvc.perform(get("/api/craft/list").with(TestAuth.user(MEMBER, "MEMBRE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(true))
                .andExpect(jsonPath("$.version").value(3))
                .andExpect(jsonPath("$.entries[0].id").value(PLAN))
                .andExpect(jsonPath("$.entries[0].count").value(2))
                .andExpect(jsonPath("$.choices['" + PLAN + "'][1]").value(false))
                .andExpect(jsonPath("$.gathered['" + MATERIAL + "']").value(0.64));
    }

    @Test
    void eachGestureIsAppliedToTheCallersList() throws Exception {
        when(lists.setCount(any(), any(), any(Integer.class))).thenReturn(LIST);
        when(lists.setChoice(any(), any(), any())).thenReturn(LIST);
        when(lists.setGathered(any(), any(), any())).thenReturn(LIST);
        when(lists.clear(any())).thenReturn(LIST);
        when(lists.importLocal(any(), any(), any())).thenReturn(LIST);

        mockMvc.perform(put("/api/craft/list/entries/" + PLAN).with(TestAuth.user(MEMBER, "MEMBRE"))
                .contentType("application/json").content("{\"count\":4}")).andExpect(status().isOk());
        mockMvc.perform(put("/api/craft/list/choices/" + PLAN).with(TestAuth.user(MEMBER, "MEMBRE"))
                .contentType("application/json").content("{\"included\":[true,false]}")).andExpect(status().isOk());
        mockMvc.perform(put("/api/craft/list/choices/" + PLAN).with(TestAuth.user(MEMBER, "MEMBRE"))
                .contentType("application/json").content("{\"included\":null}")).andExpect(status().isOk());
        mockMvc.perform(put("/api/craft/list/gathered/" + MATERIAL).with(TestAuth.user(MEMBER, "MEMBRE"))
                .contentType("application/json").content("{\"amount\":0.64}")).andExpect(status().isOk());
        mockMvc.perform(delete("/api/craft/list/entries").with(TestAuth.user(MEMBER, "MEMBRE"))).andExpect(status().isOk());
        mockMvc.perform(post("/api/craft/list/import").with(TestAuth.user(MEMBER, "MEMBRE"))
                .contentType("application/json")
                .content("{\"entries\":[{\"id\":\"" + PLAN + "\",\"count\":2}],\"choices\":{}}")).andExpect(status().isOk());

        verify(lists).setCount(MEMBER, PLAN, 4);
        verify(lists).setChoice(MEMBER, PLAN, List.of(true, false));
        verify(lists).setChoice(MEMBER, PLAN, null);
        verify(lists).setGathered(MEMBER, MATERIAL, 0.64);
        verify(lists).clear(MEMBER);
        verify(lists).importLocal(MEMBER, List.of(new CraftList.Entry(PLAN, 2)), Map.of());
    }
}
