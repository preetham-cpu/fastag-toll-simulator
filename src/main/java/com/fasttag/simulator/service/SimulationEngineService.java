package com.fasttag.simulator.service;

import com.fasttag.simulator.model.*;
import com.fasttag.simulator.repository.TollTransactionRepository;
import com.fasttag.simulator.repository.VehicleRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.lang.management.ManagementFactory;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class SimulationEngineService {
    private static final String[] LANE_NAMES = {
            "FASTAG VIP", "FASTAG COMMERCIAL", "FASTAG AUTO / CAR", "HEAVY / EXCEPTION"
    };
    private final VehicleRepository vehicles;
    private final TollTransactionRepository transactions;
    private final FareCalculatorService fares;
    private final SimpMessagingTemplate messaging;
    private final ConcurrentLinkedQueue<PendingVehicle> queue = new ConcurrentLinkedQueue<>();
    private final LaneRuntime[] lanes = new LaneRuntime[4];
    private volatile boolean running = true;
    private volatile int speed = 1;
    private volatile long processed;
    private volatile BigDecimal collected = BigDecimal.ZERO;

    @Value("${app.demo-mode:true}")
    private boolean demoMode;

    public SimulationEngineService(VehicleRepository vehicles, TollTransactionRepository transactions,
                                   FareCalculatorService fares, SimpMessagingTemplate messaging) {
        this.vehicles = vehicles;
        this.transactions = transactions;
        this.fares = fares;
        this.messaging = messaging;
        for (int i = 0; i < lanes.length; i++) lanes[i] = new LaneRuntime(i + 1, LANE_NAMES[i]);
    }

    public synchronized void setRunning(boolean running) { this.running = running; }
    public boolean isRunning() { return running; }
    public int getSpeed() { return speed; }
    public boolean isDemoMode() { return demoMode; }

    public void setSpeed(int speed) {
        if (speed != 1 && speed != 2 && speed != 5) throw new IllegalArgumentException("Speed must be 1, 2, or 5");
        this.speed = speed;
    }

    public void enqueue(Vehicle vehicle) { queue.add(new PendingVehicle(vehicle, false, preferredLane(vehicle))); }

    public int enqueueRushHour() {
        List<Vehicle> available = vehicles.findAll().stream()
                .filter(v -> v.getTagStatus() == TagStatus.ACTIVE).toList();
        if (available.isEmpty()) throw new IllegalStateException("No active vehicles are available");
        for (int i = 0; i < 20; i++) {
            Vehicle vehicle = available.get(i % available.size());
            queue.add(new PendingVehicle(vehicle, false, preferredLane(vehicle)));
        }
        return 20;
    }

    public void enqueueBlacklistedTruck() {
        Vehicle vehicle = vehicles.findByTagStatus(TagStatus.BLACKLISTED).stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No blacklisted test vehicle is available"));
        queue.add(new PendingVehicle(vehicle, false, 4));
    }

    public void enqueueNetworkTimeout() {
        Vehicle vehicle = vehicles.findByTagStatus(TagStatus.ACTIVE).stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No active test vehicle is available"));
        queue.add(new PendingVehicle(vehicle, true, 4));
    }

    public int enqueueVipConvoy() {
        List<Vehicle> available = vehicles.findAll().stream()
                .filter(v -> v.getTagStatus() == TagStatus.ACTIVE).toList();
        if (available.isEmpty()) throw new IllegalStateException("No active vehicles are available");
        for (int i = 0; i < 8; i++) queue.add(new PendingVehicle(available.get(i % available.size()), false, 1));
        return 8;
    }

    public synchronized LaneState overrideLane(int laneId, boolean open) {
        LaneRuntime lane = laneById(laneId);
        lane.manualOverride = true;
        lane.gateOpen = open;
        lane.phase = open ? LanePhase.GATE_OPEN : LanePhase.ALARM_LOCKED;
        lane.message = open ? "MANUAL OVERRIDE — GATE OPEN" : "MANUAL LOCK — GATE CLOSED";
        if (open && lane.vehicle != null && !lane.transactionRecorded) {
            record(lane, TransactionStatus.OVERRIDDEN, BigDecimal.ZERO, 0);
        }
        publish(null);
        return lane.toState();
    }

    public synchronized List<LaneState> getLaneStates() {
        return Arrays.stream(lanes).map(LaneRuntime::toState).toList();
    }

    public synchronized Map<String, Object> getDashboard() {
        long count = transactions.count();
        List<TollTransaction> recent = transactions.findTop100ByOrderByOccurredAtDesc();
        double averageMillis = recent.stream()
                .mapToLong(TollTransaction::getProcessingMillis).average().orElse(0);
        long flagged = vehicles.findByTagStatus(TagStatus.BLACKLISTED).size()
                + transactions.countByStatusIn(List.of(TransactionStatus.REJECTED,
                TransactionStatus.LOW_BALANCE, TransactionStatus.NETWORK_TIMEOUT));
        return Map.of(
                "running", running, "speed", speed, "demoMode", demoMode,
                "vehiclesProcessed", count, "tollCollected",
                transactions.totalAmountByStatus(TransactionStatus.SUCCESS),
                "averageTransactionMillis", averageMillis, "flaggedCount", flagged,
                "heapUsedBytes", ManagementFactory.getMemoryMXBean().getHeapMemoryUsage().getUsed(),
                "heapMaxBytes", ManagementFactory.getMemoryMXBean().getHeapMemoryUsage().getMax(),
                "activeThreads", Thread.activeCount()
        );
    }

    @Scheduled(fixedDelay = 500)
    public void tick() {
        if (!running) return;
        synchronized (this) {
            for (LaneRuntime lane : lanes) advance(lane);
            publish(null);
        }
    }

    private void advance(LaneRuntime lane) {
        if (lane.phase == LanePhase.IDLE || lane.phase == LanePhase.EXITED) {
            PendingVehicle pending = pollForLane(lane.id);
            if (pending == null && ThreadLocalRandom.current().nextDouble() < 0.16) {
                List<Vehicle> candidates = vehicles.findAll().stream()
                        .filter(vehicle -> compatibleWithLane(vehicle, lane.id)).toList();
                if (!candidates.isEmpty()) {
                    Vehicle candidate = candidates.get(ThreadLocalRandom.current().nextInt(candidates.size()));
                    pending = new PendingVehicle(candidate, false, lane.id);
                }
            }
            if (pending == null) {
                lane.phase = LanePhase.IDLE;
                lane.vehicle = null;
                lane.gateOpen = false;
                lane.manualOverride = false;
                lane.transactionRecorded = false;
                lane.message = "Lane ready";
                return;
            }
            lane.vehicle = pending.vehicle();
            lane.networkTimeout = pending.networkTimeout();
            lane.phase = LanePhase.APPROACHING;
            lane.ticks = 0;
            lane.gateOpen = false;
            lane.manualOverride = false;
            lane.transactionRecorded = false;
            lane.message = "Vehicle approaching";
            return;
        }
        lane.ticks += speed;
        if (lane.ticks < 2) return;
        lane.ticks = 0;
        switch (lane.phase) {
            case APPROACHING -> {
                lane.phase = LanePhase.RFID_SCANNING;
                lane.message = "RFID tag detected";
            }
            case RFID_SCANNING -> {
                lane.phase = LanePhase.BANK_HANDSHAKE;
                lane.message = "Secure bank handshake";
            }
            case BANK_HANDSHAKE -> settle(lane);
            case GATE_OPEN -> {
                lane.phase = LanePhase.EXITED;
                lane.gateOpen = false;
                lane.message = "Vehicle cleared";
            }
            case ALARM_LOCKED -> {
                lane.phase = LanePhase.EXITED;
                lane.message = "Exception logged";
            }
            default -> { }
        }
    }

    @Transactional
    protected void settle(LaneRuntime lane) {
        Vehicle vehicle = vehicles.findByRfidTag(lane.vehicle.getRfidTag())
                .orElseThrow(() -> new IllegalStateException("Vehicle tag disappeared during scan"));
        BigDecimal fare = fares.fareFor(vehicle);
        long elapsed = ThreadLocalRandom.current().nextLong(180, 680);
        if (lane.networkTimeout) {
            record(lane, TransactionStatus.NETWORK_TIMEOUT, BigDecimal.ZERO, elapsed);
            lane.phase = LanePhase.ALARM_LOCKED;
            lane.message = "BANK TIMEOUT — retry required";
        } else if (vehicle.getTagStatus() == TagStatus.BLACKLISTED) {
            record(lane, TransactionStatus.REJECTED, BigDecimal.ZERO, elapsed);
            lane.phase = LanePhase.ALARM_LOCKED;
            lane.message = "BLACKLISTED TAG — barrier locked";
        } else if (vehicle.getTagStatus() == TagStatus.LOW_BALANCE || vehicle.getBalance().compareTo(fare) < 0) {
            record(lane, TransactionStatus.LOW_BALANCE, BigDecimal.ZERO, elapsed);
            lane.phase = LanePhase.ALARM_LOCKED;
            lane.message = "LOW BALANCE — recharge required";
        } else if (vehicle.getTagStatus() == TagStatus.EMERGENCY) {
            record(lane, TransactionStatus.EMERGENCY, BigDecimal.ZERO, elapsed);
            lane.phase = LanePhase.GATE_OPEN;
            lane.gateOpen = true;
            lane.message = "Emergency passage — no charge";
        } else {
            vehicle.setBalance(vehicle.getBalance().subtract(fare));
            vehicles.save(vehicle);
            record(lane, TransactionStatus.SUCCESS, fare, elapsed);
            collected = collected.add(fare);
            lane.phase = LanePhase.GATE_OPEN;
            lane.gateOpen = true;
            lane.message = "₹" + fare + " deducted — gate open";
        }
    }

    private void record(LaneRuntime lane, TransactionStatus status, BigDecimal amount, long elapsed) {
        Vehicle vehicle = lane.vehicle;
        TollTransaction saved = transactions.save(new TollTransaction(Instant.now(), lane.id, vehicle.getRfidTag(),
                vehicle.getLicensePlate(), vehicle.getVehicleClass(), amount, status, elapsed));
        processed++;
        lane.transactionRecorded = true;
        messaging.convertAndSend("/topic/simulation", Map.of(
                "type", "transaction", "transaction", transactionView(saved), "dashboard", getDashboard()
        ));
    }

    private Map<String, Object> transactionView(TollTransaction transaction) {
        return Map.of(
                "id", transaction.getId(), "occurredAt", transaction.getOccurredAt().toString(),
                "laneId", transaction.getLaneId(), "rfidTag", transaction.getRfidTag(),
                "licensePlate", transaction.getLicensePlate(), "vehicleClass", transaction.getVehicleClass().name(),
                "amount", transaction.getAmount(), "status", transaction.getStatus().name(),
                "processingMillis", transaction.getProcessingMillis()
        );
    }

    private void publish(Map<String, Object> ignored) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "state");
        payload.put("running", running);
        payload.put("speed", speed);
        payload.put("queueSize", queue.size());
        payload.put("lanes", Arrays.stream(lanes).map(LaneRuntime::toState).toList());
        payload.put("dashboard", getDashboard());
        messaging.convertAndSend("/topic/simulation", payload);
    }

    private LaneRuntime laneById(int laneId) {
        if (laneId < 1 || laneId > lanes.length) throw new IllegalArgumentException("Lane ID must be between 1 and 4");
        return lanes[laneId - 1];
    }

    private PendingVehicle pollForLane(int laneId) {
        for (PendingVehicle pending : queue) {
            if (pending.preferredLane() == laneId && queue.remove(pending)) return pending;
        }
        return null;
    }

    private int preferredLane(Vehicle vehicle) {
        if (vehicle.getTagStatus() != TagStatus.ACTIVE) return 4;
        return switch (vehicle.getVehicleClass()) {
            case VC04 -> 3;
            case VC05 -> 2;
            case VC10, VC20, EMERGENCY -> 4;
        };
    }

    private boolean compatibleWithLane(Vehicle vehicle, int laneId) {
        if (laneId == 1) return vehicle.getTagStatus() == TagStatus.ACTIVE;
        if (laneId == 2) return vehicle.getTagStatus() == TagStatus.ACTIVE && vehicle.getVehicleClass() == VehicleClass.VC05;
        if (laneId == 3) return vehicle.getTagStatus() == TagStatus.ACTIVE && vehicle.getVehicleClass() == VehicleClass.VC04;
        return true;
    }

    private record PendingVehicle(Vehicle vehicle, boolean networkTimeout, int preferredLane) { }

    private static final class LaneRuntime {
        private final int id;
        private final String name;
        private LanePhase phase = LanePhase.IDLE;
        private boolean gateOpen;
        private boolean manualOverride;
        private boolean networkTimeout;
        private boolean transactionRecorded;
        private int ticks;
        private Vehicle vehicle;
        private String message = "Lane ready";

        private LaneRuntime(int id, String name) { this.id = id; this.name = name; }

        private LaneState toState() {
            return new LaneState(id, name, phase, gateOpen, manualOverride,
                    vehicle == null ? null : vehicle.getRfidTag(),
                    vehicle == null ? null : vehicle.getLicensePlate(),
                    vehicle == null ? null : vehicle.getVehicleClass(),
                    vehicle == null ? null : vehicle.getTagStatus(), message);
        }
    }
}
