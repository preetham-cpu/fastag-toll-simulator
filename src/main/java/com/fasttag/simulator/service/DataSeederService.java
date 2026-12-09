package com.fasttag.simulator.service;

import com.fasttag.simulator.model.TagStatus;
import com.fasttag.simulator.model.Vehicle;
import com.fasttag.simulator.model.VehicleClass;
import com.fasttag.simulator.repository.VehicleRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.util.Locale;

@Component
public class DataSeederService implements CommandLineRunner {
    private static final VehicleClass[] CLASSES = {
            VehicleClass.VC04, VehicleClass.VC05, VehicleClass.VC10, VehicleClass.VC20
    };
    private static final String[] STATES = {"DL", "UP", "HR", "MH", "RJ", "GJ", "KA", "TN"};
    private final VehicleRepository vehicles;

    public DataSeederService(VehicleRepository vehicles) {
        this.vehicles = vehicles;
    }

    @Override
    public void run(String... args) {
        if (vehicles.count() > 0) return;
        for (int i = 0; i < 60; i++) {
            TagStatus status;
            VehicleClass vehicleClass;
            BigDecimal balance;
            if (i < 42) {
                status = TagStatus.ACTIVE;
                vehicleClass = CLASSES[i % CLASSES.length];
                balance = new BigDecimal(250 + (i * 173 % 4750));
            } else if (i < 50) {
                status = TagStatus.LOW_BALANCE;
                vehicleClass = CLASSES[(i - 42) % CLASSES.length];
                balance = new BigDecimal(10 + (i * 3 % 38));
            } else if (i < 56) {
                status = TagStatus.BLACKLISTED;
                vehicleClass = i % 2 == 0 ? VehicleClass.VC10 : VehicleClass.VC20;
                balance = new BigDecimal(400 + i * 19);
            } else {
                status = TagStatus.EMERGENCY;
                vehicleClass = VehicleClass.EMERGENCY;
                balance = BigDecimal.ZERO;
            }
            String tag = String.format(Locale.ROOT, "FASTAG%08d", 10000000 + i);
            String plate = String.format(Locale.ROOT, "%s%02dAB%04d", STATES[i % STATES.length],
                    10 + i % 80, 1000 + (i * 137 % 8999));
            vehicles.save(new Vehicle(tag, plate, vehicleClass, balance, status));
        }
    }
}
