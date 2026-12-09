package com.fasttag.simulator.dto;

import jakarta.validation.constraints.Size;

public record SpawnVehicleRequest(@Size(max = 32) String rfidTag) { }
