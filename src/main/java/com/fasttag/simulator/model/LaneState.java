package com.fasttag.simulator.model;

public record LaneState(
        int laneId,
        String name,
        LanePhase phase,
        boolean gateOpen,
        boolean manualOverride,
        String rfidTag,
        String licensePlate,
        VehicleClass vehicleClass,
        TagStatus tagStatus,
        String message
) { }
