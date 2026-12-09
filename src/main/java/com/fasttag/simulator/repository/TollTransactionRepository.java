package com.fasttag.simulator.repository;

import com.fasttag.simulator.model.TollTransaction;
import com.fasttag.simulator.model.TransactionStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;

public interface TollTransactionRepository extends JpaRepository<TollTransaction, Long> {
    List<TollTransaction> findTop100ByOrderByOccurredAtDesc();

    @Query("select coalesce(sum(t.amount), 0) from TollTransaction t where t.status = :status")
    java.math.BigDecimal totalAmountByStatus(TransactionStatus status);

    long countByStatusIn(java.util.Collection<TransactionStatus> statuses);
}
