package com.lokesh.banking.repository;

import com.lokesh.banking.model.TransactionRecord;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TransactionRepository extends JpaRepository<TransactionRecord, Long> {
    List<TransactionRecord> findByAccountNumberOrderByIdDesc(String accountNumber);
}