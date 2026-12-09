package com.fasttag.simulator.service;

import com.fasttag.simulator.model.Vehicle;
import org.springframework.stereotype.Service;
import java.math.BigDecimal;

@Service
public class FareCalculatorService {
    public BigDecimal fareFor(Vehicle vehicle) {
        return vehicle.getVehicleClass().getBaseFare();
    }
}
