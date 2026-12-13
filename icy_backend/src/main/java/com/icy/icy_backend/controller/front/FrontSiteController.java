package com.icy.icy_backend.controller.front;

import com.icy.icy_backend.controller.dto.response.common.MessageResponse;
import com.icy.icy_backend.controller.dto.response.front.CelestialBodyDTO;
import com.icy.icy_backend.controller.dto.response.front.OreLocationDTO;
import com.icy.icy_backend.controller.dto.response.front.OrbitalStationDTO;
import com.icy.icy_backend.controller.dto.response.front.UexRefineryDatasetsDTO;
import com.icy.icy_backend.controller.dto.response.front.UexVehiclePurchaseDTO;
import com.icy.icy_backend.controller.dto.response.front.UexVehicleRentalDTO;
import com.icy.icy_backend.controller.dto.response.front.UexVehicleTerminalDTO;
import com.icy.icy_backend.controller.dto.response.event.EventResponseDTO;
import com.icy.icy_backend.controller.dto.response.front.UexResourceSaleDTO;
import com.icy.icy_backend.controller.dto.response.user.UserOnlineResponseDTO;
import com.icy.icy_backend.db.entity.item.Item;
import com.icy.icy_backend.service.catalog.CatalogVehicleMarketService;
import com.icy.icy_backend.service.catalog.CatalogBrowseService;
import com.icy.icy_backend.service.catalog.CatalogMiningFractureService;
import com.icy.icy_backend.service.catalog.CatalogMiningService;
import com.icy.icy_backend.service.event.EventService;
import com.icy.icy_backend.service.item.ItemCatalogService;
import com.icy.icy_backend.service.universe.CelestialBodyService;
import com.icy.icy_backend.service.universe.OreLocationService;
import com.icy.icy_backend.service.universe.OrbitalStationService;
import com.icy.icy_backend.service.uex.UexDatasetService;
import com.icy.icy_backend.service.user.UserService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/front")
public class FrontSiteController {

    private final UserService userService;
    private final EventService eventService;
    private final UexDatasetService uexDatasetService;
    private final CelestialBodyService celestialBodyService;
    private final OrbitalStationService orbitalStationService;
    private final OreLocationService oreLocationService;
    private final ItemCatalogService itemCatalogService;
    private final CatalogVehicleMarketService catalogVehicleMarketService;
    private final CatalogBrowseService catalogBrowseService;
    private final CatalogMiningService catalogMiningService;
    private final CatalogMiningFractureService catalogMiningFractureService;

    public FrontSiteController(
            UserService userService,
            EventService eventService,
            UexDatasetService uexDatasetService,
            CelestialBodyService celestialBodyService,
            OrbitalStationService orbitalStationService,
            OreLocationService oreLocationService,
            ItemCatalogService itemCatalogService,
            CatalogVehicleMarketService catalogVehicleMarketService,
            CatalogBrowseService catalogBrowseService,
            CatalogMiningService catalogMiningService,
            CatalogMiningFractureService catalogMiningFractureService
    ) {
        this.userService = userService;
        this.eventService = eventService;
        this.uexDatasetService = uexDatasetService;
        this.celestialBodyService = celestialBodyService;
        this.orbitalStationService = orbitalStationService;
        this.oreLocationService = oreLocationService;
        this.itemCatalogService = itemCatalogService;
        this.catalogVehicleMarketService = catalogVehicleMarketService;
        this.catalogBrowseService = catalogBrowseService;
        this.catalogMiningService = catalogMiningService;
        this.catalogMiningFractureService = catalogMiningFractureService;
    }

    @GetMapping("/members")
    public ResponseEntity<MessageResponse<List<UserOnlineResponseDTO>>> getFrontMembers() {
        return userService.getOnlineUsers();
    }

    @GetMapping("/recent-events")
    public ResponseEntity<MessageResponse<List<EventResponseDTO>>> getRecentEvents() {
        return eventService.getRecentFinishedEvents();
    }

    @GetMapping("/resources/sales")
    public ResponseEntity<MessageResponse<List<UexResourceSaleDTO>>> listResourceSales(
            @RequestParam(value = "names", required = false) List<String> names
    ) {
        return uexDatasetService.listResourceSales(names);
    }

    /** Catalogue unifié utilisé par les onglets Ressources (lecture publique). */
    @GetMapping("/resources/catalog")
    public ResponseEntity<?> browseResourceCatalog(
            @RequestParam(value = "family", required = false) String family,
            @RequestParam(value = "query", required = false) String query
    ) {
        return catalogBrowseService.browse(query, family, "ALL", "ACTIVE", "ALL", null, "name", 0, 60);
    }

    @GetMapping("/resources/mining-equipment")
    public ResponseEntity<?> getMiningEquipment() {
        return ResponseEntity.ok(java.util.Map.of("data", catalogMiningService.list()));
    }

    /** Têtes, modules et gadgets avec leurs caractéristiques de fracture, pour le calculateur (lecture publique). */
    @GetMapping("/resources/mining-fracture")
    public CatalogMiningFractureService.Equipment getMiningFractureEquipment() {
        return catalogMiningFractureService.equipment();
    }

    @GetMapping("/resources/refineries")
    public ResponseEntity<MessageResponse<UexRefineryDatasetsDTO>> getRefineryDatasets() {
        return uexDatasetService.getRefineryDatasets();
    }

    @GetMapping("/vehicles/purchases")
    public ResponseEntity<MessageResponse<List<UexVehiclePurchaseDTO>>> listVehiclePurchases() {
        return catalogVehicleMarketService.listPurchases();
    }

    @GetMapping("/vehicles/rentals")
    public ResponseEntity<MessageResponse<List<UexVehicleRentalDTO>>> listVehicleRentals() {
        return catalogVehicleMarketService.listRentals();
    }

    @GetMapping("/vehicles/terminals")
    public ResponseEntity<MessageResponse<List<UexVehicleTerminalDTO>>> listVehicleTerminals() {
        return uexDatasetService.listVehicleTerminals();
    }

    @GetMapping("/celestial-bodies")
    public ResponseEntity<MessageResponse<List<CelestialBodyDTO>>> listCelestialBodies() {
        return celestialBodyService.listFrontBodies();
    }

    @GetMapping("/stations")
    public ResponseEntity<MessageResponse<List<OrbitalStationDTO>>> listStations() {
        return orbitalStationService.listFrontStations();
    }

    @GetMapping("/ore-locations")
    public ResponseEntity<MessageResponse<List<OreLocationDTO>>> listOreLocations() {
        return oreLocationService.listLocations();
    }

    @GetMapping("/items")
    public ResponseEntity<MessageResponse<List<Item>>> listItems() {
        return itemCatalogService.listItems();
    }
}
