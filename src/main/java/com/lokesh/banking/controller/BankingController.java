package com.lokesh.banking.controller;

import com.lokesh.banking.service.BankingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class BankingController {

    private final BankingService bankingService;

    public BankingController(BankingService bankingService) {
        this.bankingService = bankingService;
    }

    @GetMapping("/health")
    public ResponseEntity<?> health() {
        return ResponseEntity.ok(Map.of("status", "UP", "bank", "Lokesh Banking", "ifsc", "LOKB0001024"));
    }

    @PostMapping("/auth/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.registerUser(
                req.get("fullName"),
                req.get("email"),
                req.getOrDefault("accountType", "SAVINGS"),
                req.get("password"),
                req.get("pin")
        ));
    }

    @PostMapping("/auth/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.loginUser(req.get("email"), req.get("password")));
    }

    @GetMapping("/accounts/session/{accountNumber}")
    public ResponseEntity<?> refreshSession(@PathVariable String accountNumber) {
        return ResponseEntity.ok(bankingService.refreshAccountSession(accountNumber));
    }

    @PostMapping("/auth/change-pin")
    public ResponseEntity<?> changePin(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.changePin(
                req.get("loggedInAccount"),
                req.get("enteredAccount"),
                req.get("password"),
                req.get("newPin")
        ));
    }

    @GetMapping("/accounts/lookup/{accountNumber}")
    public ResponseEntity<?> lookupBeneficiary(@PathVariable String accountNumber) {
        return ResponseEntity.ok(bankingService.lookupBeneficiary(accountNumber));
    }

    @PostMapping("/accounts/freeze")
    public ResponseEntity<?> freezeAccount(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.freezeAccountByCustomer(
                req.get("accountNumber"),
                req.get("pin")
        ));
    }

    @PostMapping("/otp/send")
    public ResponseEntity<?> sendOtp(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.sendTransactionOtp(
                req.get("accountNumber"),
                req.get("mobileNumber"),
                req.getOrDefault("purpose", "WITHDRAW")
        ));
    }

    @GetMapping("/transactions/history/{accountNumber}")
    public ResponseEntity<?> history(@PathVariable String accountNumber) {
        return ResponseEntity.ok(bankingService.getTransactionHistory(accountNumber));
    }

    @PostMapping("/transactions/deposit")
    public ResponseEntity<?> deposit(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.deposit(
                String.valueOf(req.get("accountNumber")),
                new BigDecimal(String.valueOf(req.get("amount"))),
                String.valueOf(req.getOrDefault("source", "Online Cash Deposit")),
                String.valueOf(req.getOrDefault("remarks", ""))
        ));
    }

    @PostMapping("/transactions/withdraw")
    public ResponseEntity<?> withdraw(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.withdraw(
                String.valueOf(req.get("accountNumber")),
                new BigDecimal(String.valueOf(req.get("amount"))),
                String.valueOf(req.get("pin")),
                String.valueOf(req.getOrDefault("purpose", "Cash Withdrawal")),
                req.get("mobileNumber") != null ? String.valueOf(req.get("mobileNumber")) : null,
                req.get("otp") != null ? String.valueOf(req.get("otp")) : null
        ));
    }

    @PostMapping("/transactions/transfer")
    public ResponseEntity<?> transfer(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.transfer(
                String.valueOf(req.get("sourceAccount")),
                String.valueOf(req.get("targetAccount")),
                new BigDecimal(String.valueOf(req.get("amount"))),
                String.valueOf(req.get("pin")),
                String.valueOf(req.getOrDefault("remarks", "")),
                req.get("mobileNumber") != null ? String.valueOf(req.get("mobileNumber")) : null,
                req.get("otp") != null ? String.valueOf(req.get("otp")) : null
        ));
    }

    @PostMapping("/fd/create")
    public ResponseEntity<?> createFd(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.createFixedDeposit(
                String.valueOf(req.get("accountNumber")),
                new BigDecimal(String.valueOf(req.get("principal"))),
                Integer.parseInt(String.valueOf(req.get("tenureMonths"))),
                String.valueOf(req.get("pin"))
        ));
    }

    @PostMapping("/loans/apply")
    public ResponseEntity<?> applyLoan(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.applyForLoan(req));
    }
}