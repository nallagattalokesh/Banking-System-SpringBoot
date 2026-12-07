package com.lokesh.banking.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.lokesh.banking.model.Account;
import com.lokesh.banking.model.User;
import com.lokesh.banking.repository.AccountRepository;
import com.lokesh.banking.repository.UserRepository;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final UserRepository userRepository;
    private final AccountRepository accountRepository;

    @Value("${admin.secret.key:}")
    private String adminSecretKey;

    public AdminController(UserRepository userRepository, AccountRepository accountRepository) {
        this.userRepository = userRepository;
        this.accountRepository = accountRepository;
    }

    @GetMapping("/users")
    public ResponseEntity<?> getAllUsers(
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        String expectedKey = resolveAdminKey();
        if (expectedKey.isBlank() || providedKey == null || !constantTimeEquals(expectedKey, providedKey.trim())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid or missing Admin Key."));
        }

        List<User> users = userRepository.findAll();
        Map<Long, Account> accountsByUserId = accountRepository.findAll().stream()
                .filter(acc -> acc.getUser() != null)
                .collect(Collectors.toMap(
                        acc -> acc.getUser().getId(),
                        acc -> acc,
                        (existing, replacement) -> existing
                ));

        BigDecimal totalDeposits = BigDecimal.ZERO;

        List customerList = users.stream().map(user -> {
            Account account = accountsByUserId.get(user.getId());
            Map<String, Object> row = new HashMap<>();
            row.put("id", user.getId());
            row.put("fullName", user.getFullName());
            row.put("email", user.getEmail());
            row.put("accountNumber", account != null ? account.getAccountNumber() : "N/A");
            row.put("balance", account != null ? account.getBalance() : BigDecimal.ZERO);
            return row;
        }).collect(Collectors.toList());

        for (Account acc : accountsByUserId.values()) {
            if (acc.getBalance() != null) {
                totalDeposits = totalDeposits.add(acc.getBalance());
            }
        }

        Map<String, Object> response = new HashMap<>();
        response.put("totalUsers", customerList.size());
        response.put("totalDeposits", totalDeposits);
        response.put("users", customerList);

        return ResponseEntity.ok(response);
    }

    private String resolveAdminKey() {
        String envKey = System.getenv("ADMIN_SECRET_KEY");
        if (envKey != null && !envKey.isBlank()) {
            return envKey.trim();
        }
        return adminSecretKey != null ? adminSecretKey.trim() : "";
    }

    private boolean constantTimeEquals(String a, String b) {
        return MessageDigest.isEqual(
                a.getBytes(StandardCharsets.UTF_8),
                b.getBytes(StandardCharsets.UTF_8));
    }
}