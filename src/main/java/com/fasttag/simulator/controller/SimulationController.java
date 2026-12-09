package com.fasttag.simulator.controller;

import com.fasttag.simulator.dto.*;
import com.fasttag.simulator.model.*;
import com.fasttag.simulator.repository.TollTransactionRepository;
import com.fasttag.simulator.repository.VehicleRepository;
import com.fasttag.simulator.service.SimulationEngineService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@RestController
@RequestMapping("/api")
public class SimulationController {
    private final SimulationEngineService simulation;
    private final VehicleRepository vehicles;
    private final TollTransactionRepository transactions;

    public SimulationController(SimulationEngineService simulation, VehicleRepository vehicles,
                                TollTransactionRepository transactions) {
        this.simulation = simulation;
        this.vehicles = vehicles;
        this.transactions = transactions;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "UP", "api", "200 OK", "plaza", "Yamuna Expressway Toll Plaza",
                "demoMode", simulation.isDemoMode());
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard() {
        return simulation.getDashboard();
    }

    @GetMapping("/lanes")
    public List<LaneState> lanes() {
        return simulation.getLaneStates();
    }

    @GetMapping("/transactions")
    public List<TollTransaction> transactions() {
        return transactions.findTop100ByOrderByOccurredAtDesc();
    }

    @GetMapping("/vehicles")
    public List<Vehicle> vehicles() {
        return vehicles.findAll();
    }

    @PostMapping("/simulation/toggle")
    public Map<String, Object> toggle(@RequestBody(required = false) ToggleRequest request) {
        boolean target = request == null ? !simulation.isRunning() : request.running();
        simulation.setRunning(target);
        return Map.of("running", target);
    }

    @PostMapping("/simulation/speed/{multiplier}")
    public Map<String, Object> speed(@PathVariable int multiplier) {
        try {
            simulation.setSpeed(multiplier);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
        return Map.of("speed", multiplier);
    }

    @PostMapping("/simulation/spawn")
    public Map<String, Object> spawn(@Valid @RequestBody(required = false) SpawnVehicleRequest request) {
        List<Vehicle> candidates = vehicles.findAll();
        if (candidates.isEmpty()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "No vehicles are seeded");
        Vehicle selected;
        if (request != null && request.rfidTag() != null && !request.rfidTag().isBlank()) {
            selected = vehicles.findByRfidTag(request.rfidTag().trim())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown RFID tag"));
        } else {
            selected = candidates.get(ThreadLocalRandom.current().nextInt(candidates.size()));
        }
        simulation.enqueue(selected);
        return Map.of("queued", true, "rfidTag", selected.getRfidTag(), "licensePlate", selected.getLicensePlate());
    }

    @PostMapping("/simulation/scenario/{preset}")
    public Map<String, Object> scenario(@PathVariable String preset) {
        int queued;
        switch (preset.toLowerCase()) {
            case "rush_hour" -> queued = simulation.enqueueRushHour();
            case "blacklisted_truck" -> {
                simulation.enqueueBlacklistedTruck();
                queued = 1;
            }
            case "network_timeout" -> {
                simulation.enqueueNetworkTimeout();
                queued = 1;
            }
            case "vip_convoy" -> queued = simulation.enqueueVipConvoy();
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Unknown scenario. Choose rush_hour, blacklisted_truck, network_timeout, or vip_convoy");
        }
        return Map.of("scenario", preset.toLowerCase(), "queued", queued);
    }

    @PostMapping("/lanes/{laneId}/override")
    public LaneState override(@PathVariable int laneId, @Valid @RequestBody LaneOverrideRequest request) {
        try {
            return simulation.overrideLane(laneId, request.open());
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    @PostMapping("/vehicles/{rfidTag}/recharge")
    public Map<String, Object> recharge(@PathVariable String rfidTag, @Valid @RequestBody RechargeRequest request) {
        Vehicle vehicle = vehicles.findByRfidTag(rfidTag)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown RFID tag"));
        if (vehicle.getTagStatus() == TagStatus.BLACKLISTED || vehicle.getTagStatus() == TagStatus.EMERGENCY) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This tag status cannot be recharged");
        }
        BigDecimal newBalance = vehicle.getBalance().add(request.amount());
        vehicle.setBalance(newBalance);
        if (newBalance.compareTo(new BigDecimal("50")) >= 0) vehicle.setTagStatus(TagStatus.ACTIVE);
        vehicles.save(vehicle);
        return Map.of("rfidTag", rfidTag, "balance", newBalance, "tagStatus", vehicle.getTagStatus().name());
    }
}
