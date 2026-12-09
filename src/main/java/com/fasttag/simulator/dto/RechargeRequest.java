package com.fasttag.simulator.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;

public record RechargeRequest(
        @NotNull @Positive @DecimalMax(value = "100000.00") BigDecimal amount
) { }
