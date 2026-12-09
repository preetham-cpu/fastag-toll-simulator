package com.fasttag.simulator.model;

import java.math.BigDecimal;

public enum VehicleClass {
    VC04("Car / Jeep / Van", "CAR", new BigDecimal("70")),
    VC05("Light Commercial Vehicle", "LCV", new BigDecimal("110")),
    VC10("Bus / Truck", "BUS / TRUCK", new BigDecimal("180")),
    VC20("Multi-Axle Vehicle", "MULTI-AXLE", new BigDecimal("260")),
    EMERGENCY("Emergency Vehicle", "EMERGENCY", BigDecimal.ZERO);

    private final String label;
    private final String shortLabel;
    private final BigDecimal baseFare;

    VehicleClass(String label, String shortLabel, BigDecimal baseFare) {
        this.label = label;
        this.shortLabel = shortLabel;
        this.baseFare = baseFare;
    }

    public String getLabel() { return label; }
    public String getShortLabel() { return shortLabel; }
    public BigDecimal getBaseFare() { return baseFare; }
}
