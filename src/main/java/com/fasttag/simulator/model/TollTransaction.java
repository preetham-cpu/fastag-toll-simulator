package com.fasttag.simulator.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "toll_transactions", indexes = @Index(name = "idx_transaction_time", columnList = "occurred_at"))
public class TollTransaction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;
    @Column(name = "lane_id", nullable = false)
    private int laneId;
    @Column(name = "rfid_tag", nullable = false, length = 32)
    private String rfidTag;
    @Column(name = "license_plate", nullable = false, length = 16)
    private String licensePlate;
    @Enumerated(EnumType.STRING)
    @Column(name = "vehicle_class", nullable = false, length = 20)
    private VehicleClass vehicleClass;
    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private TransactionStatus status;
    @Column(nullable = false)
    private long processingMillis;

    protected TollTransaction() { }

    public TollTransaction(Instant occurredAt, int laneId, String rfidTag, String licensePlate,
                           VehicleClass vehicleClass, BigDecimal amount, TransactionStatus status, long processingMillis) {
        this.occurredAt = occurredAt;
        this.laneId = laneId;
        this.rfidTag = rfidTag;
        this.licensePlate = licensePlate;
        this.vehicleClass = vehicleClass;
        this.amount = amount;
        this.status = status;
        this.processingMillis = processingMillis;
    }

    public Long getId() { return id; }
    public Instant getOccurredAt() { return occurredAt; }
    public int getLaneId() { return laneId; }
    public String getRfidTag() { return rfidTag; }
    public String getLicensePlate() { return licensePlate; }
    public VehicleClass getVehicleClass() { return vehicleClass; }
    public BigDecimal getAmount() { return amount; }
    public TransactionStatus getStatus() { return status; }
    public long getProcessingMillis() { return processingMillis; }
}
