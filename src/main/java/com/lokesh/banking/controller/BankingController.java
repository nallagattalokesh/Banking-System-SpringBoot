package com.lokesh.banking.controller;

import com.lokesh.banking.service.BankingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class BankingController {

    private final BankingService bankingService;

    public BankingController(BankingService bankingService) {
        this.bankingService = bankingService;
    }

    @GetMapping("/health")
    public ResponseEntity healthCheck() {
        return ResponseEntity.ok(Map.of("status", "UP"));
    }

    @PostMapping("/auth/register")
    public ResponseEntity register(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.registerUser(
                req.get("fullName"),
                req.get("email"),
                req.getOrDefault("accountType", "SAVINGS"),
                req.get("password"),
                req.get("pin")
        ));
    }

    @PostMapping("/auth/login")
    public ResponseEntity login(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.loginUser(req.get("email"), req.get("password")));
    }

    @PostMapping("/transactions/deposit")
    public ResponseEntity deposit(@RequestBody Map<String, Object> req) {
        String accNo = req.get("accountNumber").toString();
        BigDecimal amount = new BigDecimal(req.get("amount").toString());
        return ResponseEntity.ok(bankingService.deposit(accNo, amount));
    }

    @PostMapping("/transactions/withdraw")
    public ResponseEntity withdraw(@RequestBody Map<String, Object> req) {
        String accNo = req.get("accountNumber").toString();
        BigDecimal amount = new BigDecimal(req.get("amount").toString());
        String pin = req.get("pin").toString();
        return ResponseEntity.ok(bankingService.withdraw(accNo, amount, pin));
    }

    @PostMapping("/transactions/transfer")
    public ResponseEntity transfer(@RequestBody Map<String, Object> req) {
        String source = req.get("sourceAccount").toString();
        String target = req.get("targetAccount").toString();
        BigDecimal amount = new BigDecimal(req.get("amount").toString());
        String pin = req.get("pin").toString();
        return ResponseEntity.ok(bankingService.transfer(source, target, amount, pin));
    }
}