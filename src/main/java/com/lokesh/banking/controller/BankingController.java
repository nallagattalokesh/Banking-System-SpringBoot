package com.lokesh.banking.controller;

import com.lokesh.banking.model.TransactionRecord;
import com.lokesh.banking.service.BankingService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class BankingController {

    private final BankingService bankingService;

    public BankingController(BankingService bankingService) {
        this.bankingService = bankingService;
    }

    @PostMapping("/auth/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> req) {
        Map<String, Object> result = bankingService.registerUser(
                req.get("fullName"),
                req.get("email"),
                req.getOrDefault("accountType", "SAVINGS"),
                req.get("password"),
                req.get("pin")
        );
        return ResponseEntity.ok(result);
    }

    @PostMapping("/auth/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> req) {
        Map<String, Object> result = bankingService.loginUser(
                req.get("email"),
                req.get("password")
        );
        return ResponseEntity.ok(result);
    }

    @PostMapping("/auth/logout")
    public ResponseEntity<?> logout(@RequestBody(required = false) Map<String, String> req) {
        String email = req != null ? req.get("email") : null;
        String token = req != null ? req.get("sessionToken") : null;
        return ResponseEntity.ok(bankingService.logoutUser(email, token));
    }

    @GetMapping("/accounts/{accountNumber}/session")
    public ResponseEntity<?> getAccountSession(
            @PathVariable String accountNumber,
            @RequestHeader(value = "X-Session-Token", required = false) String sessionToken) {
        return ResponseEntity.ok(bankingService.refreshAccountSession(accountNumber, sessionToken));
    }

    @GetMapping("/accounts/{accountNumber}/transactions")
    public ResponseEntity<?> getTransactions(@PathVariable String accountNumber) {
        List<TransactionRecord> history = bankingService.getTransactionHistory(accountNumber);
        return ResponseEntity.ok(history);
    }

    @GetMapping("/accounts/lookup/{accountNumber}")
    public ResponseEntity<?> lookupBeneficiary(@PathVariable String accountNumber) {
        return ResponseEntity.ok(bankingService.lookupBeneficiary(accountNumber));
    }

    @PostMapping("/accounts/send-otp")
    public ResponseEntity<?> sendOtp(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.sendTransactionOtp(
                req.get("accountNumber"),
                req.get("mobileNumber"),
                req.get("purpose")
        ));
    }

    @PostMapping("/accounts/deposit")
    public ResponseEntity<?> deposit(@RequestBody Map<String, Object> req) {
        BigDecimal amount = new BigDecimal(String.valueOf(req.get("amount")));
        String source = req.get("source") != null ? String.valueOf(req.get("source")) : "Online Deposit";
        String remarks = req.get("remarks") != null ? String.valueOf(req.get("remarks")) : "";
        return ResponseEntity.ok(bankingService.deposit(
                String.valueOf(req.get("accountNumber")),
                amount,
                source,
                remarks
        ));
    }

    @PostMapping("/accounts/withdraw")
    public ResponseEntity<?> withdraw(@RequestBody Map<String, Object> req) {
        BigDecimal amount = new BigDecimal(String.valueOf(req.get("amount")));
        String pin = String.valueOf(req.getOrDefault("pin", ""));
        String purpose = String.valueOf(req.getOrDefault("purpose", ""));
        String mobileNumber = String.valueOf(req.getOrDefault("mobileNumber", ""));
        String otp = String.valueOf(req.getOrDefault("otp", ""));
        return ResponseEntity.ok(bankingService.withdraw(
                String.valueOf(req.get("accountNumber")),
                amount,
                pin,
                purpose,
                mobileNumber,
                otp
        ));
    }

    @PostMapping("/accounts/transfer")
    public ResponseEntity<?> transfer(@RequestBody Map<String, Object> req) {
        BigDecimal amount = new BigDecimal(String.valueOf(req.get("amount")));
        String pin = String.valueOf(req.getOrDefault("pin", ""));
        String remarks = String.valueOf(req.getOrDefault("remarks", ""));
        String mobileNumber = String.valueOf(req.getOrDefault("mobileNumber", ""));
        String otp = String.valueOf(req.getOrDefault("otp", ""));
        return ResponseEntity.ok(bankingService.transfer(
                String.valueOf(req.get("sourceAccountNumber")),
                String.valueOf(req.get("targetAccountNumber")),
                amount,
                pin,
                remarks,
                mobileNumber,
                otp
        ));
    }

    @PostMapping("/accounts/change-pin")
    public ResponseEntity<?> changePin(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.changePin(
                req.get("loggedInAccountNumber"),
                req.get("enteredAccountNumber"),
                req.get("password"),
                req.get("newPin")
        ));
    }

    @PostMapping("/accounts/freeze")
    public ResponseEntity<?> freezeAccount(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.freezeAccountByCustomer(
                req.get("accountNumber"),
                req.get("pin")
        ));
    }

    @PostMapping("/accounts/fd")
    public ResponseEntity<?> createFixedDeposit(@RequestBody Map<String, Object> req) {
        BigDecimal principal = new BigDecimal(String.valueOf(req.get("principalAmount")));
        int tenureMonths = Integer.parseInt(String.valueOf(req.get("tenureMonths")));
        String pin = String.valueOf(req.getOrDefault("pin", ""));
        return ResponseEntity.ok(bankingService.createFixedDeposit(
                String.valueOf(req.get("accountNumber")),
                principal,
                tenureMonths,
                pin
        ));
    }

    @PostMapping("/accounts/loans/apply")
    public ResponseEntity<?> applyLoan(@RequestBody Map<String, Object> req) {
        return ResponseEntity.ok(bankingService.applyForLoan(req));
    }

    @PostMapping("/support/tickets")
    public ResponseEntity<?> createSupportTicket(@RequestBody Map<String, String> req) {
        return ResponseEntity.ok(bankingService.createSupportTicket(req));
    }
}