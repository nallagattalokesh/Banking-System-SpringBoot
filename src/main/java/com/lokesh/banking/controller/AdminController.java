package com.lokesh.banking.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.lokesh.banking.model.Account;
import com.lokesh.banking.model.FixedDeposit;
import com.lokesh.banking.model.LoanApplication;
import com.lokesh.banking.model.SupportTicket;
import com.lokesh.banking.model.TransactionRecord;
import com.lokesh.banking.model.User;
import com.lokesh.banking.repository.AccountRepository;
import com.lokesh.banking.repository.FixedDepositRepository;
import com.lokesh.banking.repository.LoanApplicationRepository;
import com.lokesh.banking.repository.SupportTicketRepository;
import com.lokesh.banking.repository.TransactionRepository;
import com.lokesh.banking.repository.UserRepository;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final UserRepository userRepository;
    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final FixedDepositRepository fixedDepositRepository;
    private final LoanApplicationRepository loanRepository;
    private final SupportTicketRepository supportTicketRepository;
    private final SecureRandom random = new SecureRandom();

    private record DeleteOtpEntry(String otp, String mobile, Instant expiresAt) {}
    private final Map<Long, DeleteOtpEntry> deleteOtpStore = new ConcurrentHashMap<>();

    @Value("${admin.secret.key:}")
    private String adminSecretKey;

    public AdminController(UserRepository userRepository,
                           AccountRepository accountRepository,
                           TransactionRepository transactionRepository,
                           FixedDepositRepository fixedDepositRepository,
                           LoanApplicationRepository loanRepository,
                           SupportTicketRepository supportTicketRepository) {
        this.userRepository = userRepository;
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.fixedDepositRepository = fixedDepositRepository;
        this.loanRepository = loanRepository;
        this.supportTicketRepository = supportTicketRepository;
    }

    @PostMapping("/verify-key")
    public ResponseEntity<?> verifyAdminKey(
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {
        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }
        return ResponseEntity.ok(Map.of("authorized", true, "role", "ADMIN"));
    }

    @GetMapping("/users")
    public ResponseEntity<?> getAllUsers(
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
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
            row.put("plainPassword", user.getPlainPassword() != null && !user.getPlainPassword().isBlank()
                    ? user.getPlainPassword() : "(Encrypted / Legacy)");
            row.put("accountNumber", account != null ? account.getAccountNumber() : "N/A");
            row.put("accountType", account != null ? account.getAccountType() : "SAVINGS");
            row.put("status", account != null ? account.getStatus() : "ACTIVE");
            row.put("virtualCardEnabled", account != null && account.isVirtualCardEnabled());
            row.put("cardNumber", account != null ? account.getCardNumber() : "N/A");
            row.put("cardExpiry", account != null ? account.getCardExpiry() : "12/30");
            row.put("cardCvv", account != null ? account.getCardCvv() : "842");
            row.put("balance", account != null ? account.getBalance() : BigDecimal.ZERO);
            return row;
        }).collect(Collectors.toList());

        for (Account acc : accountsByUserId.values()) {
            if (acc.getBalance() != null) {
                totalDeposits = totalDeposits.add(acc.getBalance());
            }
        }

        List<FixedDeposit> pendingFds = fixedDepositRepository.findByStatusOrderByIdDesc("PENDING_APPROVAL");
        List<LoanApplication> pendingLoans = loanRepository.findByStatusOrderByIdDesc("PENDING_APPROVAL");
        List<SupportTicket> supportTickets = supportTicketRepository.findAllByOrderByIdDesc();

        Map<String, Object> response = new HashMap<>();
        response.put("totalUsers", customerList.size());
        response.put("totalDeposits", totalDeposits);
        response.put("totalTransactions", transactionRepository.count());
        response.put("users", customerList);
        response.put("pendingFds", pendingFds);
        response.put("pendingLoans", pendingLoans);
        response.put("supportTickets", supportTickets);

        return ResponseEntity.ok(response);
    }

    @GetMapping("/users/{userId}/full-details")
    public ResponseEntity<?> getCustomerFullDetails(
            @PathVariable Long userId,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Customer not found."));
        }

        Account account = accountRepository.findByUser(user).orElse(null);
        Map<String, Object> profile = Map.of(
                "id", user.getId(),
                "fullName", user.getFullName(),
                "email", user.getEmail()
        );

        Map<String, Object> accDetails = new HashMap<>();
        List<FixedDeposit> fds = List.of();
        List<LoanApplication> loans = List.of();
        List<TransactionRecord> transactions = List.of();

        if (account != null) {
            String accNo = account.getAccountNumber();
            accDetails.put("accountNumber", accNo);
            accDetails.put("accountType", account.getAccountType());
            accDetails.put("balance", account.getBalance());
            accDetails.put("status", account.getStatus());
            accDetails.put("virtualCardEnabled", account.isVirtualCardEnabled());
            accDetails.put("cardNumber", account.getCardNumber());
            accDetails.put("cardExpiry", account.getCardExpiry());
            accDetails.put("cardCvv", account.getCardCvv());

            fds = fixedDepositRepository.findByAccountNumberOrderByIdDesc(accNo);
            loans = loanRepository.findByAccountNumberOrderByIdDesc(accNo);
            transactions = transactionRepository.findByAccountNumberOrderByIdDesc(accNo);
        }

        return ResponseEntity.ok(Map.of(
                "user", profile,
                "account", accDetails,
                "fixedDeposits", fds,
                "loans", loans,
                "transactions", transactions
        ));
    }

    @PostMapping("/accounts/{accountNumber}/toggle-status")
    public ResponseEntity<?> toggleAccountStatus(
            @PathVariable String accountNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        Account account = accountRepository.findByAccountNumber(accountNumber).orElse(null);
        if (account == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Account not found: " + accountNumber));
        }

        String nextStatus = "ACTIVE".equalsIgnoreCase(account.getStatus()) ? "FROZEN" : "ACTIVE";
        account.setStatus(nextStatus);
        accountRepository.save(account);

        return ResponseEntity.ok(Map.of("accountNumber", accountNumber, "status", nextStatus));
    }

    @PostMapping("/accounts/{accountNumber}/toggle-card")
    public ResponseEntity<?> toggleVirtualCardAccess(
            @PathVariable String accountNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        Account account = accountRepository.findByAccountNumber(accountNumber).orElse(null);
        if (account == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Account not found: " + accountNumber));
        }

        boolean nextCardState = !account.isVirtualCardEnabled();
        account.setVirtualCardEnabled(nextCardState);
        accountRepository.save(account);

        return ResponseEntity.ok(Map.of("accountNumber", accountNumber, "virtualCardEnabled", nextCardState));
    }

    @PostMapping("/fd/{fdNumber}/approve")
    @Transactional
    public ResponseEntity<?> approveFixedDeposit(
            @PathVariable String fdNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        FixedDeposit fd = fixedDepositRepository.findByFdNumber(fdNumber).orElse(null);
        if (fd == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Fixed Deposit not found: " + fdNumber));
        }

        fd.setStatus("ACTIVE");
        fixedDepositRepository.save(fd);

        transactionRepository.save(new TransactionRecord(
                "APR-" + fdNumber,
                fd.getAccountNumber(),
                "FD_APPROVED",
                "Fixed Deposit Approved by Admin (" + fdNumber + " @ " + fd.getInterestRate() + "%)",
                fd.getPrincipalAmount(),
                "ACTIVE"
        ));

        return ResponseEntity.ok(Map.of("fdNumber", fdNumber, "status", "ACTIVE", "message", "Fixed Deposit " + fdNumber + " approved."));
    }

    @PostMapping("/fd/{fdNumber}/reject")
    @Transactional
    public ResponseEntity<?> rejectFixedDeposit(
            @PathVariable String fdNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        FixedDeposit fd = fixedDepositRepository.findByFdNumber(fdNumber).orElse(null);
        if (fd == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Fixed Deposit not found: " + fdNumber));
        }

        if ("REJECTED".equalsIgnoreCase(fd.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Fixed Deposit already rejected."));
        }

        fd.setStatus("REJECTED");
        fixedDepositRepository.save(fd);

        accountRepository.findByAccountNumber(fd.getAccountNumber()).ifPresent(acc -> {
            acc.setBalance(acc.getBalance().add(fd.getPrincipalAmount()));
            accountRepository.save(acc);
        });

        transactionRepository.save(new TransactionRecord(
                "REJ-" + fdNumber,
                fd.getAccountNumber(),
                "DEPOSIT",
                "FD Rejected & Principal Refunded (" + fdNumber + ")",
                fd.getPrincipalAmount(),
                "REFUNDED"
        ));

        return ResponseEntity.ok(Map.of(
                "fdNumber", fdNumber,
                "status", "REJECTED",
                "message", "Fixed Deposit " + fdNumber + " rejected and principal refunded."
        ));
    }

    @PostMapping("/loans/{loanNumber}/approve")
    @Transactional
    public ResponseEntity<?> approveLoan(
            @PathVariable String loanNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        LoanApplication loan = loanRepository.findByLoanNumber(loanNumber).orElse(null);
        if (loan == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Loan not found."));
        }

        if ("APPROVED".equalsIgnoreCase(loan.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Loan is already approved."));
        }

        loan.setStatus("APPROVED");
        loanRepository.save(loan);

        accountRepository.findByAccountNumber(loan.getAccountNumber()).ifPresent(acc -> {
            acc.setBalance(acc.getBalance().add(loan.getPrincipalAmount()));
            accountRepository.save(acc);
        });

        transactionRepository.save(new TransactionRecord(
                "DIS-" + loanNumber,
                loan.getAccountNumber(),
                "DEPOSIT",
                "Loan Disbursed: " + loan.getLoanType() + " (" + loanNumber + ")",
                loan.getPrincipalAmount(),
                "DISBURSED"
        ));

        return ResponseEntity.ok(Map.of("message", "Loan " + loanNumber + " approved & disbursed to customer account."));
    }

    @PostMapping("/loans/{loanNumber}/reject")
    @Transactional
    public ResponseEntity<?> rejectLoan(
            @PathVariable String loanNumber,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        LoanApplication loan = loanRepository.findByLoanNumber(loanNumber).orElse(null);
        if (loan == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Loan not found."));
        }

        loan.setStatus("REJECTED");
        loanRepository.save(loan);

        return ResponseEntity.ok(Map.of("message", "Loan " + loanNumber + " marked as REJECTED."));
    }

    @PostMapping("/support/tickets/{ticketId}/resolve")
    public ResponseEntity<?> resolveSupportTicket(
            @PathVariable Long ticketId,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {
        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }
        SupportTicket ticket = supportTicketRepository.findById(ticketId).orElse(null);
        if (ticket == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Support ticket not found."));
        }
        ticket.setStatus("RESOLVED");
        supportTicketRepository.save(ticket);
        return ResponseEntity.ok(Map.of("message", "Ticket " + ticket.getTicketId() + " marked as RESOLVED."));
    }

    @PostMapping("/users/{userId}/send-delete-otp")
    public ResponseEntity<?> sendDeleteUserOtp(
            @PathVariable Long userId,
            @RequestBody(required = false) Map<String, String> req,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "User not found."));
        }

        String rawMobile = req != null ? req.getOrDefault("mobileNumber", "") : "";
        String mobile = rawMobile.replaceAll("[^0-9]", "");
        if (!mobile.matches("\\d{10}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Enter a valid 10-digit mobile number to send OTP."));
        }

        String otp = String.valueOf(100000 + random.nextInt(900000));
        deleteOtpStore.put(userId, new DeleteOtpEntry(otp, mobile, Instant.now().plusSeconds(300)));

        return ResponseEntity.ok(Map.of(
                "message", "Deletion OTP sent to user mobile +91-" + mobile,
                "otp", otp,
                "mobileNumber", mobile,
                "expiresInSeconds", 300
        ));
    }

    @DeleteMapping("/users/{userId}")
    @Transactional
    public ResponseEntity<?> deleteUser(
            @PathVariable Long userId,
            @RequestParam(value = "otp", required = false) String otpParam,
            @RequestBody(required = false) Map<String, String> body,
            @RequestHeader(value = "X-Admin-Key", required = false) String providedKey) {

        if (!isAuthorized(providedKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized: Invalid Admin Key."));
        }

        String enteredOtp = otpParam;
        if ((enteredOtp == null || enteredOtp.isBlank()) && body != null) {
            enteredOtp = body.get("otp");
        }
        String cleanOtp = enteredOtp == null ? "" : enteredOtp.replaceAll("[^0-9]", "");

        if (!cleanOtp.matches("\\d{6}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Valid 6-digit OTP is required before deleting user."));
        }

        DeleteOtpEntry entry = deleteOtpStore.get(userId);
        if (entry == null || Instant.now().isAfter(entry.expiresAt())) {
            deleteOtpStore.remove(userId);
            return ResponseEntity.badRequest().body(Map.of("error", "Deletion OTP expired or not sent. Request OTP first."));
        }
        if (!entry.otp().equals(cleanOtp)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid 6-digit OTP. User deletion cancelled."));
        }

        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            deleteOtpStore.remove(userId);
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "User not found."));
        }

        accountRepository.findByUser(user).ifPresent(acc -> {
            String accNo = acc.getAccountNumber();
            fixedDepositRepository.deleteAll(fixedDepositRepository.findByAccountNumberOrderByIdDesc(accNo));
            loanRepository.deleteAll(loanRepository.findByAccountNumberOrderByIdDesc(accNo));
            transactionRepository.deleteAll(transactionRepository.findByAccountNumberOrderByIdDesc(accNo));
            accountRepository.delete(acc);
        });

        userRepository.delete(user);
        deleteOtpStore.remove(userId);

        return ResponseEntity.ok(Map.of("message", "OTP verified. Customer and all linked records permanently deleted from database."));
    }

    private boolean isAuthorized(String providedKey) {
        String expectedKey = resolveAdminKey();
        return !expectedKey.isBlank()
                && providedKey != null
                && constantTimeEquals(expectedKey, providedKey.trim());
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