package com.lokesh.banking.repository;

import com.lokesh.banking.model.FixedDeposit;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface FixedDepositRepository extends JpaRepository<FixedDeposit, Long> {
    List<FixedDeposit> findByAccountNumberOrderByIdDesc(String accountNumber);
    List<FixedDeposit> findByStatusOrderByIdDesc(String status);
    Optional<FixedDeposit> findByFdNumber(String fdNumber);
}