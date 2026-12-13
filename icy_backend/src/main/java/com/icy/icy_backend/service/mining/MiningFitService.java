package com.icy.icy_backend.service.mining;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.controller.dto.mining.MiningFitDtos;
import com.icy.icy_backend.db.entity.mining.MiningFit;
import com.icy.icy_backend.db.repository.mining.MiningFitRepository;
import com.icy.icy_backend.exception.definition.BadRequestException;
import com.icy.icy_backend.exception.definition.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/** Fits de minage du calculateur de fracture : chaque membre gère les siens. */
@Service
@RequiredArgsConstructor
public class MiningFitService {
    static final int MAX_FITS = 30;
    static final int MAX_NAME_LENGTH = 60;
    static final int MAX_SHIPS = 4;
    static final int MAX_HEADS = 4;
    static final int MAX_MODULES = 4;
    private static final Pattern PRESET = Pattern.compile("[a-z0-9-]{1,32}");
    /** Identifiant d'une fiche du catalogue (UUID du jeu). */
    private static final Pattern ITEM_KEY = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final MiningFitRepository fits;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public List<MiningFitDtos.Fit> mine(UUID userId) {
        return fits.findByUserIdOrderByNameAsc(userId).stream().map(this::toDto).toList();
    }

    /** Enregistre le fit sous son nom ; un fit du même nom (sans tenir compte de la casse) est remplacé. */
    @Transactional
    public MiningFitDtos.Fit save(UUID userId, MiningFitDtos.SaveRequest request) {
        if (request == null) throw new BadRequestException("Fit manquant.");
        String name = request.name() == null ? "" : request.name().strip().replaceAll("\\s+", " ");
        if (name.isEmpty()) throw new BadRequestException("Donnez un nom au fit.");
        if (name.length() > MAX_NAME_LENGTH) throw new BadRequestException("Nom trop long : " + MAX_NAME_LENGTH + " caractères au plus.");
        MiningFitDtos.Payload payload = validated(request.fit());

        LocalDateTime now = LocalDateTime.now();
        MiningFit fit = fits.findByUserIdAndNameIgnoreCase(userId, name).orElse(null);
        if (fit == null) {
            if (fits.countByUserId(userId) >= MAX_FITS) {
                throw new BadRequestException("Vous avez déjà " + MAX_FITS + " fits : supprimez-en un avant d'en enregistrer un autre.");
            }
            fit = new MiningFit();
            fit.setUserId(userId);
            fit.setCreatedAt(now);
        }
        fit.setName(name);
        fit.setFit(objectMapper.valueToTree(payload));
        fit.setUpdatedAt(now);
        return toDto(fits.save(fit));
    }

    @Transactional
    public void delete(UUID userId, long id) {
        fits.delete(fits.findByIdAndUserId(id, userId).orElseThrow(() -> new ResourceNotFoundException("Fit introuvable")));
    }

    /** Copie du fit réduite aux champs attendus ; refuse une structure hors limites ou un identifiant mal formé. */
    private static MiningFitDtos.Payload validated(MiningFitDtos.Payload payload) {
        if (payload == null || payload.ships() == null || payload.ships().isEmpty()) {
            throw new BadRequestException("Le fit doit contenir au moins un vaisseau.");
        }
        if (payload.ships().size() > MAX_SHIPS) throw new BadRequestException("Trop de vaisseaux : " + MAX_SHIPS + " au plus.");
        List<MiningFitDtos.Ship> ships = new ArrayList<>();
        for (MiningFitDtos.Ship ship : payload.ships()) {
            if (ship == null || ship.preset() == null || !PRESET.matcher(ship.preset()).matches()) {
                throw new BadRequestException("Vaisseau invalide.");
            }
            if (ship.heads() == null || ship.heads().isEmpty() || ship.heads().size() > MAX_HEADS) {
                throw new BadRequestException("Un vaisseau porte de 1 à " + MAX_HEADS + " têtes.");
            }
            List<MiningFitDtos.Head> heads = new ArrayList<>();
            for (MiningFitDtos.Head head : ship.heads()) {
                if (head == null) throw new BadRequestException("Tête invalide.");
                List<String> modules = head.modules() == null ? List.of() : head.modules();
                if (modules.size() > MAX_MODULES) throw new BadRequestException("Trop de modules : " + MAX_MODULES + " par tête au plus.");
                List<String> keys = new ArrayList<>();
                for (String module : modules) keys.add(itemKey(module));
                heads.add(new MiningFitDtos.Head(itemKey(head.laser()), keys));
            }
            ships.add(new MiningFitDtos.Ship(ship.preset(), heads));
        }
        return new MiningFitDtos.Payload(ships, itemKey(payload.gadget()));
    }

    private static String itemKey(String value) {
        if (value == null || value.isBlank()) return null;
        if (!ITEM_KEY.matcher(value).matches()) throw new BadRequestException("Identifiant d'équipement invalide.");
        return value;
    }

    private MiningFitDtos.Fit toDto(MiningFit fit) {
        try {
            return new MiningFitDtos.Fit(fit.getId(), fit.getName(),
                    objectMapper.treeToValue(fit.getFit(), MiningFitDtos.Payload.class), fit.getUpdatedAt());
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Fit enregistré illisible : " + fit.getId(), exception);
        }
    }
}
