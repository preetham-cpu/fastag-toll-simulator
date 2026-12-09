package com.fasttag.simulator.repository;

import com.fasttag.simulator.model.TagStatus;
import com.fasttag.simulator.model.Vehicle;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface VehicleRepository extends JpaRepository<Vehicle, Long> {
    Optional<Vehicle> findByRfidTag(String rfidTag);
    List<Vehicle> findByTagStatus(TagStatus tagStatus);
}
