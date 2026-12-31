package com.icy.icy_backend.service.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icy.icy_backend.config.CatalogSyncProperties;
import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.controller.dto.utils.UexDatasetDetailDTO;
import com.icy.icy_backend.db.entity.catalog.CatalogSyncRun;
import com.icy.icy_backend.db.entity.utils.WikeloShip;
import com.icy.icy_backend.db.repository.catalog.CatalogSyncRunRepository;
import com.icy.icy_backend.service.uex.UexDatasetService;
import com.icy.icy_backend.service.utils.ExecutiveHangarSyncService;
import com.icy.icy_backend.service.wikelo.WikeloService;
import com.icy.icy_backend.service.wikelo.WikeloEquipmentRecipeStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

@Service
public class CatalogSyncWorker {
    private static final Logger logger = LoggerFactory.getLogger(CatalogSyncWorker.class);
    private static final String SCRAPE_ALL = "SCRAPE_ALL";
    private static final String HANGAR_WARNING = "Hangar exécutif non synchronisé";

    private final CatalogSyncRunRepository runRepository;
    private final StarCitizenWikiScraper wikiScraper;
    private final CatalogMapper catalogMapper;
    private final CatalogEconomyMapper economyMapper;
    private final CatalogRawStore rawStore;
    private final UexDatasetService uexDatasetService;
    private final WikeloService wikeloService;
    private final WikeloEquipmentRecipeStore equipmentRecipes;
    private final ExecutiveHangarSyncService executiveHangarSync;
    private final CatalogSyncProperties properties;
    private final ObjectMapper objectMapper;

    public CatalogSyncWorker(
            CatalogSyncRunRepository runRepository,
            StarCitizenWikiScraper wikiScraper,
            CatalogMapper catalogMapper,
            CatalogEconomyMapper economyMapper,
            CatalogRawStore rawStore,
            UexDatasetService uexDatasetService,
            WikeloService wikeloService,
            WikeloEquipmentRecipeStore equipmentRecipes,
            ExecutiveHangarSyncService executiveHangarSync,
            CatalogSyncProperties properties,
            ObjectMapper objectMapper
    ) {
        this.runRepository = runRepository;
        this.wikiScraper = wikiScraper;
        this.catalogMapper = catalogMapper;
        this.economyMapper = economyMapper;
        this.rawStore = rawStore;
        this.uexDatasetService = uexDatasetService;
        this.wikeloService = wikeloService;
        this.equipmentRecipes = equipmentRecipes;
        this.executiveHangarSync = executiveHangarSync;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Async("catalogSyncExecutor")
    public void run(long runId, String operation, CatalogSyncScope scope) {
        CatalogSyncRun run = requiredRun(runId);
        try {
            run.setStatus("RUNNING");
            run.setStartedAt(OffsetDateTime.now(ZoneOffset.UTC));
            run.setTotalSteps(totalSteps(operation, scope));
            run.setMessage("Demarrage du traitement");
            save(run);

            if (SCRAPE_ALL.equals(operation)) {
                scrapeAndMapAll(run);
            } else {
                scrapeAndMap(run, scope);
            }

            complete(run, operation);
        } catch (OutOfMemoryError error) {
            logger.error("Memoire insuffisante pendant le run catalogue {}", runId, error);
            fail(run, "Memoire insuffisante pendant le traitement");
        } catch (CatalogReviewRequiredException exception) {
            waitForReview(run, exception.getConflictCount());
        } catch (Exception exception) {
            logger.error("Echec du run catalogue {}", runId, exception);
            fail(run, exception.getMessage());
        }
    }

    @Async("catalogSyncExecutor")
    public void resumeAfterReview(long runId, String operation, CatalogSyncScope scope) {
        CatalogSyncRun run = requiredRun(runId);
        try {
            run.setStatus("RUNNING");
            run.setMessage("Reprise apres validation des variantes");
            save(run);
            if (SCRAPE_ALL.equals(operation)) {
                mapAllFromStoredSources(run);
            } else if (scope == CatalogSyncScope.VEHICLES) {
                int mappedCount = catalogMapper.mapWikiDataset("vehicles", run.getId());
                advance(run, "Mapping vehicles : " + mappedCount + " fiches");
            } else if (scope == CatalogSyncScope.WIKELO) {
                int mappedCount = catalogMapper.mapWikiDataset("vehicles", run.getId());
                advance(run, "Mapping vehicles : " + mappedCount + " fiches");
                publishStoredWikelo(run);
            } else {
                throw new IllegalStateException("Ce traitement ne peut pas etre repris apres validation");
            }
            complete(run, operation);
        } catch (OutOfMemoryError error) {
            logger.error("Memoire insuffisante pendant la reprise du run catalogue {}", runId, error);
            fail(run, "Memoire insuffisante pendant le traitement");
        } catch (CatalogReviewRequiredException exception) {
            waitForReview(run, exception.getConflictCount());
        } catch (Exception exception) {
            logger.error("Echec de la reprise du run catalogue {}", runId, exception);
            fail(run, exception.getMessage());
        }
    }

    private void waitForReview(CatalogSyncRun run, int conflictCount) {
        run.setStatus("WAITING_FOR_REVIEW");
        run.setMessage(conflictCount + " choix de variante requis avant publication");
        // L'avertissement du hangar exécutif doit survivre à la pause : la reprise ne relance pas sa synchronisation.
        if (run.getErrorMessage() == null || !run.getErrorMessage().startsWith(HANGAR_WARNING)) {
            run.setErrorMessage(null);
        }
        save(run);
    }

    private void fail(CatalogSyncRun run, String errorMessage) {
        run.setStatus("FAILED");
        run.setMessage("Le traitement a echoue; aucune nouvelle etape ne sera lancee");
        run.setErrorMessage(errorMessage);
        run.setCompletedAt(OffsetDateTime.now(ZoneOffset.UTC));
        save(run);
    }

    private void scrapeAndMapAll(CatalogSyncRun run) {
        syncExecutiveHangar(run);
        for (String dataset : wikiScraper.datasets()) {
            int count = wikiScraper.scrape(dataset, run.getId());
            advance(run, "Wiki " + dataset + " : " + count + " lignes brutes");
        }

        List<String> uexDatasets = uexDatasetService.supportedDatasetKeys();
        for (int index = 0; index < uexDatasets.size(); index++) {
            String dataset = uexDatasets.get(index);
            int count = refreshUex(dataset);
            advance(run, "UEX " + dataset + " : " + count + " lignes brutes");
            if (index + 1 < uexDatasets.size()) {
                waitForUexQuota();
            }
        }

        List<WikeloShip> wikeloRows = scrapeWikeloRaw(run.getId());
        advance(run, "Wikelo : " + wikeloRows.size() + " offres brutes");

        int recipeCount = equipmentRecipes.scrapeAndStore(run.getId());
        advance(run, "Wikelo : " + recipeCount + " recettes d’équipement brutes");
        scrapeBlueprints(run);
        mapAll(run, wikeloRows);
    }

    /**
     * Le minuteur du hangar exécutif vient d'un site tiers : son indisponibilité est signalée sur le
     * traitement sans arrêter l'actualisation du catalogue.
     */
    private void syncExecutiveHangar(CatalogSyncRun run) {
        try {
            String gameVersion = executiveHangarSync.syncFromSource(null).getGameVersion();
            advance(run, "Hangar exécutif : minuteur synchronisé" + (gameVersion == null ? "" : " (" + gameVersion + ")"));
        } catch (RuntimeException exception) {
            logger.warn("Synchronisation du hangar executif impossible pendant le run catalogue {}", run.getId(), exception);
            run.setErrorMessage(HANGAR_WARNING + " : " + exception.getMessage());
            advance(run, "Hangar exécutif : source indisponible");
        }
    }

    /** Les plans se lisent tels quels dans les lignes brutes : aucune étape de mapping ne suit. */
    private void scrapeBlueprints(CatalogSyncRun run) {
        int count = wikiScraper.scrapeBlueprints(run.getId());
        int missions = wikiScraper.scrapeBlueprintMissions(run.getId());
        advance(run, "Plans de fabrication : " + count + " plans, " + missions + " missions");
    }

    private void mapAllFromStoredSources(CatalogSyncRun run) {
        List<WikeloShip> wikeloRows = rawStore.loadActive("WIKELO", "offers").stream()
                .map(this::wikeloShip)
                .toList();
        mapAll(run, wikeloRows);
    }

    private void mapAll(CatalogSyncRun run, List<WikeloShip> wikeloRows) {
        for (String dataset : wikiScraper.datasets()) {
            int mappedCount = catalogMapper.mapWikiDataset(dataset, run.getId());
            advance(run, "Mapping " + dataset + " : " + mappedCount + " fiches");
        }
        int offerCount = economyMapper.map(run.getId());
        advance(run, "Mapping economie : " + offerCount + " offres");
        wikeloService.publishScrapedShips(wikeloRows);
        advance(run, "Mapping Wikelo : " + wikeloRows.size() + " offres publiees");
        int recipes = equipmentRecipes.publish(run.getId());
        advance(run, "Mapping Wikelo : " + recipes + " recettes d’équipement publiées");
    }

    private WikeloShip wikeloShip(JsonNode node) {
        try {
            var payload = node.deepCopy();
            if (payload.isObject()) {
                ((com.fasterxml.jackson.databind.node.ObjectNode) payload).remove(List.of("uuid", "version"));
            }
            return objectMapper.treeToValue(payload, WikeloShip.class);
        } catch (Exception exception) {
            throw new IllegalArgumentException("Offre Wikelo brute invalide", exception);
        }
    }

    private void complete(CatalogSyncRun run, String operation) {
        run.setStatus("SUCCEEDED");
        run.setMessage(SCRAPE_ALL.equals(operation)
                ? "Toutes les sources ont ete actualisees et tout le catalogue a ete publie"
                : "Categorie actualisee et publiee");
        run.setCompletedAt(OffsetDateTime.now(ZoneOffset.UTC));
        save(run);
    }

    private void scrapeAndMap(CatalogSyncRun run, CatalogSyncScope scope) {
        if (scope == null) {
            throw new IllegalArgumentException("Le scope a mapper est requis");
        }
        if (scope.wikiDataset() != null) {
            int rawCount = wikiScraper.scrape(scope.wikiDataset(), run.getId());
            advance(run, "Scrape " + scope.wikiDataset() + " : " + rawCount + " lignes");
            if (scope == CatalogSyncScope.LOCATIONS) {
                for (String dataset : CatalogMapper.UEX_PLACE_DATASETS) {
                    waitForUexQuota();
                    int count = refreshUex(dataset);
                    advance(run, "UEX " + dataset + " : " + count + " lignes");
                }
            }
            int mappedCount = catalogMapper.mapWikiDataset(scope.wikiDataset(), run.getId());
            advance(run, "Mapping " + scope.wikiDataset() + " : " + mappedCount + " fiches");
            if (scope == CatalogSyncScope.COMMODITIES) scrapeBlueprints(run);
            return;
        }
        if (scope == CatalogSyncScope.ECONOMY) {
            List<String> datasets = economyMapper.requiredDatasets();
            for (int index = 0; index < datasets.size(); index++) {
                String dataset = datasets.get(index);
                int count = refreshUex(dataset);
                advance(run, "UEX " + dataset + " : " + count + " lignes");
                if (index + 1 < datasets.size()) {
                    waitForUexQuota();
                }
            }
            int mappedCount = economyMapper.map(run.getId());
            advance(run, "Mapping economie : " + mappedCount + " offres");
            return;
        }

        int vehicleCount = wikiScraper.scrape("vehicles", run.getId());
        advance(run, "Scrape vehicles : " + vehicleCount + " lignes");
        List<WikeloShip> rows = scrapeWikeloRaw(run.getId());
        advance(run, "Scrape Wikelo : " + rows.size() + " offres");
        int recipeCount = equipmentRecipes.scrapeAndStore(run.getId());
        advance(run, "Wikelo : " + recipeCount + " recettes d’équipement brutes");
        int mappedVehicles = catalogMapper.mapWikiDataset("vehicles", run.getId());
        advance(run, "Mapping vehicles : " + mappedVehicles + " fiches");
        wikeloService.publishScrapedShips(rows);
        advance(run, "Mapping Wikelo : " + rows.size() + " offres publiees");
        int recipes = equipmentRecipes.publish(run.getId());
        advance(run, "Mapping Wikelo : " + recipes + " recettes d’équipement publiées");
    }

    private void publishStoredWikelo(CatalogSyncRun run) {
        List<WikeloShip> rows = rawStore.loadActive("WIKELO", "offers").stream()
                .map(this::wikeloShip)
                .toList();
        if (rows.isEmpty()) {
            throw new IllegalStateException("Offres Wikelo brutes introuvables pour la reprise");
        }
        wikeloService.publishScrapedShips(rows);
        advance(run, "Mapping Wikelo : " + rows.size() + " offres publiees");
        int recipes = equipmentRecipes.publish(run.getId());
        advance(run, "Mapping Wikelo : " + recipes + " recettes d’équipement publiées");
    }

    private List<WikeloShip> scrapeWikeloRaw(long runId) {
        List<WikeloShip> rows = wikeloService.scrapeShips();
        if (rows.isEmpty()) {
            throw new IllegalStateException("Le scrape Wikelo est vide");
        }
        List<JsonNode> nodes = new ArrayList<>(rows.size());
        rows.forEach(row -> {
            var node = objectMapper.<com.fasterxml.jackson.databind.node.ObjectNode>valueToTree(row);
            node.put("uuid", row.getMissionId() + ":" + row.getRewardUuid());
            node.put("version", row.getSourceVersion());
            nodes.add(node);
        });
        int stored = rawStore.upsert("WIKELO", "offers", nodes, runId);
        if (stored != rows.size()) throw new IllegalStateException("Import des offres Wikelo incomplet");
        rawStore.deactivateMissing("WIKELO", "offers", runId);
        return rows;
    }

    private int refreshUex(String dataset) {
        ResponseEntity<MessageResponse<UexDatasetDetailDTO>> response = uexDatasetService.refreshDataset(dataset);
        UexDatasetDetailDTO detail = response.getBody() == null ? null : response.getBody().getData();
        if (!response.getStatusCode().is2xxSuccessful() || detail == null) {
            throw new IllegalStateException("Echec du scrape UEX " + dataset);
        }
        return detail.getItemCount();
    }

    private void waitForUexQuota() {
        try {
            Thread.sleep(Math.max(0, properties.getUexDelayMillis()));
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Le scrape UEX a ete interrompu", exception);
        }
    }

    private int totalSteps(String operation, CatalogSyncScope scope) {
        if (SCRAPE_ALL.equals(operation)) {
            int wikiDatasetCount = wikiScraper.datasets().size();
            return (wikiDatasetCount * 2) + uexDatasetService.supportedDatasetKeys().size() + 7;
        }
        if (scope == CatalogSyncScope.ECONOMY) {
            return economyMapper.requiredDatasets().size() + 1;
        }
        if (scope == CatalogSyncScope.LOCATIONS) {
            return CatalogMapper.UEX_PLACE_DATASETS.size() + 2;
        }
        if (scope == CatalogSyncScope.COMMODITIES) {
            return 3;
        }
        return scope == CatalogSyncScope.WIKELO ? 6 : 2;
    }

    private void advance(CatalogSyncRun run, String message) {
        run.setCurrentStep(run.getCurrentStep() + 1);
        run.setMessage(message);
        save(run);
    }

    private CatalogSyncRun requiredRun(long runId) {
        return runRepository.findById(runId)
                .orElseThrow(() -> new IllegalStateException("Run catalogue introuvable: " + runId));
    }

    private void save(CatalogSyncRun run) {
        runRepository.saveAndFlush(run);
    }
}
