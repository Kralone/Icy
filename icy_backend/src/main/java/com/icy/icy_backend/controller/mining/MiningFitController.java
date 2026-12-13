package com.icy.icy_backend.controller.mining;

import com.icy.icy_backend.controller.dto.mining.MiningFitDtos;
import com.icy.icy_backend.security.AuthUtils;
import com.icy.icy_backend.service.mining.MiningFitService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Fits de minage du calculateur de fracture. Chacun ne voit et ne modifie que les siens. */
@RestController
@RequestMapping("/api/mining-fits")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class MiningFitController {
    private final MiningFitService fits;

    @GetMapping
    public List<MiningFitDtos.Fit> mine() {
        return fits.mine(AuthUtils.getCurrentUserId());
    }

    @PutMapping
    public MiningFitDtos.Fit save(@RequestBody MiningFitDtos.SaveRequest request) {
        return fits.save(AuthUtils.getCurrentUserId(), request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id) {
        fits.delete(AuthUtils.getCurrentUserId(), id);
    }
}
