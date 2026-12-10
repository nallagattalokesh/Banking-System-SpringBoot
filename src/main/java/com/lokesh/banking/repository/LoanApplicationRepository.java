package com.lokesh.banking.repository;

import com.lokesh.banking.model.LoanApplication;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface LoanApplicationRepository extends JpaRepository<LoanApplication, Long> {
    List<LoanApplication> findByAccountNumberOrderByIdDesc(String accountNumber);
    List<LoanApplication> findByStatusOrderByIdDesc(String status);
    Optional<LoanApplication> findByLoanNumber(String loanNumber);
}