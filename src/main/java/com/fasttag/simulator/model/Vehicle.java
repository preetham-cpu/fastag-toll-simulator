package com.fasttag.simulator.model;

import jakarta.persistence.*;
import java.math.BigDecimal;

@Entity
@Table(name = "vehicles", indexes = @Index(name = "idx_vehicle_rfid", columnList = "rfid_tag", unique = true))
public class Vehicle {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rfid_tag", nullable = false, unique = true, length = 32)
    private String rfidTag;

    @Column(name = "license_plate", nullable = false, length = 16)
    private String licensePlate;

    @Enumerated(EnumType.STRING)
    @Column(name = "vehicle_class", nullable = false, length = 20)
    private VehicleClass vehicleClass;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal balance;

    @Enumerated(EnumType.STRING)
    @Column(name = "tag_status", nullable = false, length = 20)
    private TagStatus tagStatus;

    protected Vehicle() { }

    public Vehicle(String rfidTag, String licensePlate, VehicleClass vehicleClass, BigDecimal balance, TagStatus tagStatus) {
        this.rfidTag = rfidTag;
        this.licensePlate = licensePlate;
        this.vehicleClass = vehicleClass;
        this.balance = balance;
        this.tagStatus = tagStatus;
    }

    public Long getId() { return id; }
    public String getRfidTag() { return rfidTag; }
    public String getLicensePlate() { return licensePlate; }
    public VehicleClass getVehicleClass() { return vehicleClass; }
    public BigDecimal getBalance() { return balance; }
    public TagStatus getTagStatus() { return tagStatus; }
    public void setBalance(BigDecimal balance) { this.balance = balance; }
    public void setTagStatus(TagStatus tagStatus) { this.tagStatus = tagStatus; }
}
