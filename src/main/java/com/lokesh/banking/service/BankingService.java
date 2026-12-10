package com.lokesh.banking.service;

import com.lokesh.banking.exception.BankingException;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
@Transactional
public class BankingService {

    private static final BigDecimal OPENING_BALANCE = new BigDecimal("10000.00");
    private static final BigDecimal WITHDRAW_OTP_THRESHOLD = new BigDecimal("25000.00");
    private static final BigDecimal TRANSFER_OTP_THRESHOLD = new BigDecimal("50000.00");
    private static final BigDecimal FD_INTEREST_RATE = new BigDecimal("7.25");

    private final UserRepository userRepository;
    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final FixedDepositRepository fixedDepositRepository;
    private final LoanApplicationRepository loanApplicationRepository;
    private final SupportTicketRepository supportTicketRepository;
    private final PasswordEncoder passwordEncoder;

    private final Map<String, String> otpStore = new ConcurrentHashMap<>();
    private final Random random = new Random();

    public BankingService(
            UserRepository userRepository,
            AccountRepository accountRepository,
            TransactionRepository transactionRepository,
            FixedDepositRepository fixedDepositRepository,
            LoanApplicationRepository loanApplicationRepository,
            SupportTicketRepository supportTicketRepository,
            PasswordEncoder passwordEncoder
    ) {
        this.userRepository = userRepository;
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.fixedDepositRepository = fixedDepositRepository;
        this.loanApplicationRepository = loanApplicationRepository;
        this.supportTicketRepository = supportTicketRepository;
        this.passwordEncoder = passwordEncoder;
    }

    public Map<String, Object> registerUser(
            String fullName,
            String email,
            String accountType,
            String rawPassword,
            String rawPin
    ) {
        String cleanName = fullName == null ? "" : fullName.trim();
        String cleanEmail = email == null ? "" : email.trim().toLowerCase();
        String cleanType = (accountType == null || accountType.isBlank()) ? "SAVINGS" : accountType.trim().toUpperCase();
        String cleanPin = rawPin == null ? "" : rawPin.trim();

        if (cleanName.isBlank()) {
            throw new BankingException("Full name is required.");
        }
        if (cleanEmail.isBlank() || !cleanEmail.contains("@")) {
            throw new BankingException("Valid email address is required.");
        }
        if (rawPassword == null || rawPassword.length() < 4) {
            throw new BankingException("Password must be at least 4 characters long.");
        }
        if (!cleanPin.matches("\\d{4}")) {
            throw new BankingException("Transaction PIN must be exactly 4 digits.");
        }
        if (userRepository.findByEmailIgnoreCase(cleanEmail).isPresent()) {
            throw new BankingException("An account with this email already exists.");
        }

        String sessionToken = UUID.randomUUID().toString();

        User user = new User();
        user.setFullName(cleanName);
        user.setEmail(cleanEmail);
        user.setPasswordHash(passwordEncoder.encode(rawPassword));
        user.setPlainPassword(rawPassword);
        user.setActiveSessionToken(sessionToken);
        User savedUser = userRepository.saveAndFlush(user);

        Account account = new Account();
        account.setAccountNumber(generateUniqueAccountNumber());
        account.setAccountType(cleanType);
        account.setBalance(OPENING_BALANCE);
        account.setStatus("ACTIVE");
        account.setPinHash(passwordEncoder.encode(cleanPin));
        account.setVirtualCardEnabled(Boolean.TRUE);
        account.setCardNumber(generateCardNumber());
        account.setCardExpiry("12/30");
        account.setCardCvv(generateCvv());
        attachUserToAccount(account, savedUser);
        Account savedAccount = accountRepository.saveAndFlush(account);

        TransactionRecord openingTx = recordTransaction(
                savedAccount.getAccountNumber(),
                "DEPOSIT",
                OPENING_BALANCE,
                "SUCCESS",
                "Welcome Opening Bonus Credit"
        );

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", "Account registered successfully.");
        response.put("sessionToken", sessionToken);
        response.put("user", savedUser);
        response.put("account", savedAccount);
        response.put("transactions", List.of(openingTx));
        return response;
    }

    public Map<String, Object> loginUser(String email, String password) {
        String cleanEmail = email == null ? "" : email.trim().toLowerCase();
        User user = userRepository.findByEmailIgnoreCase(cleanEmail)
                .orElseThrow(() -> new BankingException("Invalid email or password."));

        if (password == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new BankingException("Invalid email or password.");
        }

        // Automatically replace any leftover session token on sign-in so logging out or
        // closing a tab never locks the account as logged in on another device.
        String newToken = UUID.randomUUID().toString();
        user.setActiveSessionToken(newToken);
        if (user.getPlainPassword() == null) {
            user.setPlainPassword(password);
        }
        User savedUser = userRepository.saveAndFlush(user);

        Account account = findAccountForUser(savedUser)
                .orElseThrow(() -> new BankingException("Bank account not found for user."));

        List<TransactionRecord> transactions = transactionRepository
                .findByAccountNumberOrderByIdDesc(account.getAccountNumber());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", "Login successful.");
        response.put("sessionToken", newToken);
        response.put("user", savedUser);
        response.put("account", account);
        response.put("transactions", transactions);
        return response;
    }

    public Map<String, Object> logoutUser(String email, String sessionToken) {
        if (email != null && !email.isBlank()) {
            userRepository.findByEmailIgnoreCase(email.trim().toLowerCase()).ifPresent(user -> {
                user.setActiveSessionToken(null);
                userRepository.saveAndFlush(user);
            });
        } else if (sessionToken != null && !sessionToken.isBlank()) {
            userRepository.findByActiveSessionToken(sessionToken).ifPresent(user -> {
                user.setActiveSessionToken(null);
                userRepository.saveAndFlush(user);
            });
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", "Logged out successfully.");
        return response;
    }

    public Map<String, Object> refreshAccountSession(String accountNumber, String sessionToken) {
        Account account = requireAccount(accountNumber);
        User user = resolveUserForAccount(account);

        List<TransactionRecord> transactions = transactionRepository
                .findByAccountNumberOrderByIdDesc(account.getAccountNumber());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("user", user);
        response.put("account", account);
        response.put("transactions", transactions);
        return response;
    }

    public List<TransactionRecord> getTransactionHistory(String accountNumber) {
        Account account = requireAccount(accountNumber);
        return transactionRepository.findByAccountNumberOrderByIdDesc(account.getAccountNumber());
    }

    public Map<String, Object> lookupBeneficiary(String accountNumber) {
        Account target = requireAccount(accountNumber);
        User owner = resolveUserForAccount(target);

        Map<String, Object> info = new LinkedHashMap<>();
        info.put("accountNumber", target.getAccountNumber());
        info.put("fullName", owner.getFullName());
        info.put("accountType", target.getAccountType());
        info.put("status", target.getStatus());
        return info;
    }

    public Map<String, Object> sendTransactionOtp(String accountNumber, String mobileNumber, String purpose) {
        requireAccount(accountNumber);
        String cleanMobile = mobileNumber == null ? "" : mobileNumber.trim();
        if (!cleanMobile.matches("\\d{10}")) {
            throw new BankingException("Please enter a valid 10-digit mobile number.");
        }
        String otp = String.format("%06d", random.nextInt(1_000_000));
        String key = accountNumber.trim() + ":" + (purpose == null ? "TX" : purpose.trim().toUpperCase());
        otpStore.put(key, otp);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "OTP sent to mobile " + cleanMobile);
        res.put("otp", otp);
        return res;
    }

    public Map<String, Object> deposit(String accountNumber, BigDecimal amount, String source, String remarks) {
        Account account = requireActiveAccount(accountNumber);
        validatePositiveAmount(amount);

        BigDecimal updatedBalance = account.getBalance().add(amount).setScale(2, RoundingMode.HALF_UP);
        account.setBalance(updatedBalance);
        accountRepository.saveAndFlush(account);

        String desc = buildDescription(source, remarks, "Account Deposit");
        TransactionRecord tx = recordTransaction(account.getAccountNumber(), "DEPOSIT", amount, "SUCCESS", desc);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Deposit credited successfully.");
        res.put("updatedBalance", updatedBalance);
        res.put("transaction", tx);
        return res;
    }

    public Map<String, Object> withdraw(
            String accountNumber,
            BigDecimal amount,
            String pin,
            String purpose,
            String mobileNumber,
            String otp
    ) {
        Account account = requireActiveAccount(accountNumber);
        validatePositiveAmount(amount);
        verifyPin(account, pin);

        if (amount.compareTo(WITHDRAW_OTP_THRESHOLD) > 0) {
            verifyOtp(account.getAccountNumber(), "WITHDRAW", otp);
        }

        if (account.getBalance().compareTo(amount) < 0) {
            throw new BankingException("Insufficient account balance for withdrawal.");
        }

        BigDecimal updatedBalance = account.getBalance().subtract(amount).setScale(2, RoundingMode.HALF_UP);
        account.setBalance(updatedBalance);
        accountRepository.saveAndFlush(account);

        String desc = buildDescription("Withdrawal", purpose, "Cash / Account Withdrawal");
        TransactionRecord tx = recordTransaction(account.getAccountNumber(), "WITHDRAWAL", amount, "SUCCESS", desc);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Withdrawal completed successfully.");
        res.put("updatedBalance", updatedBalance);
        res.put("transaction", tx);
        return res;
    }

    public Map<String, Object> transfer(
            String sourceAccountNumber,
            String targetAccountNumber,
            BigDecimal amount,
            String pin,
            String remarks,
            String mobileNumber,
            String otp
    ) {
        Account source = requireActiveAccount(sourceAccountNumber);
        Account target = requireActiveAccount(targetAccountNumber);

        if (source.getAccountNumber().equals(target.getAccountNumber())) {
            throw new BankingException("Source and beneficiary accounts must be different.");
        }

        validatePositiveAmount(amount);
        verifyPin(source, pin);

        if (amount.compareTo(TRANSFER_OTP_THRESHOLD) > 0) {
            verifyOtp(source.getAccountNumber(), "TRANSFER", otp);
        }

        if (source.getBalance().compareTo(amount) < 0) {
            throw new BankingException("Insufficient balance for transfer.");
        }

        BigDecimal newSourceBalance = source.getBalance().subtract(amount).setScale(2, RoundingMode.HALF_UP);
        BigDecimal newTargetBalance = target.getBalance().add(amount).setScale(2, RoundingMode.HALF_UP);

        source.setBalance(newSourceBalance);
        target.setBalance(newTargetBalance);
        accountRepository.saveAndFlush(source);
        accountRepository.saveAndFlush(target);

        String debitDesc = buildDescription("Transfer to " + target.getAccountNumber(), remarks, "Funds Transfer");
        String creditDesc = buildDescription("Transfer from " + source.getAccountNumber(), remarks, "Funds Received");

        TransactionRecord debitTx = recordTransaction(source.getAccountNumber(), "TRANSFER", amount, "SUCCESS", debitDesc);
        recordTransaction(target.getAccountNumber(), "DEPOSIT", amount, "SUCCESS", creditDesc);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Transfer completed successfully.");
        res.put("updatedBalance", newSourceBalance);
        res.put("transaction", debitTx);
        return res;
    }

    public Map<String, Object> freezeAccountByCustomer(String accountNumber, String pin) {
        Account account = requireAccount(accountNumber);
        verifyPin(account, pin);
        account.setStatus("FROZEN");
        accountRepository.saveAndFlush(account);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Account has been frozen.");
        res.put("status", account.getStatus());
        return res;
    }

    public Map<String, Object> changePin(
            String loggedInAccountNumber,
            String enteredAccountNumber,
            String password,
            String newPin
    ) {
        Account account = requireAccount(loggedInAccountNumber);
        String cleanEnteredAcc = enteredAccountNumber == null ? "" : enteredAccountNumber.trim();
        if (!account.getAccountNumber().equals(cleanEnteredAcc)) {
            throw new BankingException("Entered account number does not match your logged-in account.");
        }

        User user = resolveUserForAccount(account);
        if (password == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new BankingException("Invalid account password.");
        }

        String cleanPin = newPin == null ? "" : newPin.trim();
        if (!cleanPin.matches("\\d{4}")) {
            throw new BankingException("New PIN must be exactly 4 digits.");
        }

        account.setPinHash(passwordEncoder.encode(cleanPin));
        accountRepository.saveAndFlush(account);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Transaction PIN updated successfully.");
        return res;
    }

    public Map<String, Object> createFixedDeposit(
            String accountNumber,
            BigDecimal principalAmount,
            int tenureMonths,
            String pin
    ) {
        Account account = requireActiveAccount(accountNumber);
        verifyPin(account, pin);

        if (principalAmount == null || principalAmount.compareTo(new BigDecimal("1000")) < 0) {
            throw new BankingException("Minimum Fixed Deposit amount is ₹1,000.");
        }
        if (tenureMonths < 3 || tenureMonths > 120) {
            throw new BankingException("FD tenure must be between 3 and 120 months.");
        }
        if (account.getBalance().compareTo(principalAmount) < 0) {
            throw new BankingException("Insufficient balance to book Fixed Deposit.");
        }

        BigDecimal updatedBalance = account.getBalance().subtract(principalAmount).setScale(2, RoundingMode.HALF_UP);
        account.setBalance(updatedBalance);
        accountRepository.saveAndFlush(account);

        BigDecimal interest = principalAmount
                .multiply(FD_INTEREST_RATE)
                .multiply(BigDecimal.valueOf(tenureMonths))
                .divide(BigDecimal.valueOf(1200), 2, RoundingMode.HALF_UP);
        BigDecimal maturityAmount = principalAmount.add(interest).setScale(2, RoundingMode.HALF_UP);

        FixedDeposit fd = new FixedDeposit();
        fd.setFdNumber("FD" + (100000 + random.nextInt(900000)));
        fd.setAccountNumber(account.getAccountNumber());
        fd.setPrincipalAmount(principalAmount.setScale(2, RoundingMode.HALF_UP));
        fd.setInterestRate(FD_INTEREST_RATE);
        fd.setTenureMonths(tenureMonths);
        fd.setMaturityAmount(maturityAmount);
        fd.setStatus("PENDING");
        populateTimestampIfPresent(fd, LocalDateTime.now());
        fixedDepositRepository.saveAndFlush(fd);

        TransactionRecord tx = recordTransaction(
                account.getAccountNumber(),
                "FIXED_DEPOSIT",
                principalAmount,
                "SUCCESS",
                "FD Booking " + fd.getFdNumber() + " (" + tenureMonths + "m @ " + FD_INTEREST_RATE + "%)"
        );

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Fixed Deposit " + fd.getFdNumber() + " submitted for approval.");
        res.put("updatedBalance", updatedBalance);
        res.put("transaction", tx);
        return res;
    }

    public Map<String, Object> applyForLoan(Map<String, Object> req) {
        String accountNumber = String.valueOf(req.get("accountNumber"));
        Account account = requireActiveAccount(accountNumber);
        User user = resolveUserForAccount(account);

        String loanType = String.valueOf(req.getOrDefault("loanType", "PERSONAL_LOAN")).trim().toUpperCase();
        BigDecimal principal = new BigDecimal(String.valueOf(req.get("principalAmount")));
        int tenureMonths = Integer.parseInt(String.valueOf(req.get("tenureMonths")));
        String mobileNumber = String.valueOf(req.getOrDefault("mobileNumber", "")).trim();
        String panNumber = String.valueOf(req.getOrDefault("panNumber", "")).trim().toUpperCase();
        BigDecimal monthlyIncome = new BigDecimal(String.valueOf(req.get("monthlyIncome")));
        String pin = String.valueOf(req.getOrDefault("pin", "")).trim();
        String purpose = String.valueOf(req.getOrDefault("purposeCollateral", "")).trim();

        verifyPin(account, pin);

        if (principal.compareTo(new BigDecimal("10000")) < 0) {
            throw new BankingException("Minimum loan amount is ₹10,000.");
        }
        if (tenureMonths < 6 || tenureMonths > 360) {
            throw new BankingException("Loan tenure must be between 6 and 360 months.");
        }
        if (!mobileNumber.matches("\\d{10}")) {
            throw new BankingException("Please enter a valid 10-digit mobile number.");
        }
        if (!panNumber.matches("[A-Z]{5}[0-9]{4}[A-Z]")) {
            throw new BankingException("Please enter a valid 10-character PAN number.");
        }

        BigDecimal rate = getInterestRateForLoanType(loanType);

        LoanApplication loan = new LoanApplication();
        loan.setLoanNumber("LN" + (100000 + random.nextInt(900000)));
        loan.setAccountNumber(account.getAccountNumber());
        loan.setApplicantName(user.getFullName());
        loan.setLoanType(loanType);
        loan.setPrincipalAmount(principal.setScale(2, RoundingMode.HALF_UP));
        loan.setInterestRate(rate);
        loan.setTenureMonths(tenureMonths);
        loan.setMobileNumber(mobileNumber);
        loan.setPanNumber(panNumber);
        loan.setMonthlyIncome(monthlyIncome.setScale(2, RoundingMode.HALF_UP));
        loan.setPurposeCollateral(purpose.isBlank() ? "General Loan Request" : purpose);
        loan.setStatus("PENDING");
        populateTimestampIfPresent(loan, LocalDateTime.now());
        loanApplicationRepository.saveAndFlush(loan);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Loan application " + loan.getLoanNumber() + " submitted for Admin review.");
        res.put("loanNumber", loan.getLoanNumber());
        return res;
    }

    public Map<String, Object> createSupportTicket(Map<String, String> req) {
        String fullName = String.valueOf(req.getOrDefault("fullName", "Customer")).trim();
        String email = String.valueOf(req.getOrDefault("email", "")).trim();
        String mobileNumber = String.valueOf(req.getOrDefault("mobileNumber", "")).trim();
        String category = String.valueOf(req.getOrDefault("category", "General Support")).trim();
        String message = String.valueOf(req.getOrDefault("message", "")).trim();

        if (!mobileNumber.matches("\\d{10}")) {
            throw new BankingException("Please enter a valid 10-digit mobile number.");
        }
        if (message.isBlank()) {
            throw new BankingException("Support message cannot be empty.");
        }

        SupportTicket ticket = new SupportTicket();
        ticket.setTicketId("SUP" + (100000 + random.nextInt(900000)));
        ticket.setFullName(fullName);
        ticket.setEmail(email);
        ticket.setMobileNumber(mobileNumber);
        ticket.setCategory(category);
        ticket.setMessage(message);
        ticket.setStatus("OPEN");
        populateTimestampIfPresent(ticket, LocalDateTime.now());
        supportTicketRepository.saveAndFlush(ticket);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("message", "Support ticket " + ticket.getTicketId() + " created.");
        res.put("ticketId", ticket.getTicketId());
        return res;
    }

    private void invokeStringSetterIfPresent(Object target, String[] methodNames, String value) {
        invokeSetterIfPresent(target, methodNames, String.class, value);
    }

    private <T> void invokeSetterIfPresent(Object target, String[] methodNames, Class<T> paramType, T value) {
        if (target == null || methodNames == null) {
            return;
        }
        for (String methodName : methodNames) {
            try {
                Method m = target.getClass().getMethod(methodName, paramType);
                m.invoke(target, value);
                return;
            } catch (ReflectiveOperationException ignored) {
                // Try next candidate setter
            }
        }
    }

    private void populateTimestampIfPresent(Object target, LocalDateTime now) {
        if (target == null || now == null) {
            return;
        }
        String[] methodNames = {"setTimestamp", "setCreatedAt", "setCreatedOn", "setDate", "setTxnDate"};
        for (String methodName : methodNames) {
            for (Method m : target.getClass().getMethods()) {
                if (!m.getName().equals(methodName) || m.getParameterCount() != 1) {
                    continue;
                }
                Class<?> paramType = m.getParameterTypes()[0];
                try {
                    if (paramType == LocalDateTime.class) {
                        m.invoke(target, now);
                        return;
                    } else if (paramType == Instant.class) {
                        m.invoke(target, now.atZone(ZoneId.systemDefault()).toInstant());
                        return;
                    } else if (paramType == LocalDate.class) {
                        m.invoke(target, now.toLocalDate());
                        return;
                    } else if (paramType == Date.class) {
                        m.invoke(target, Date.from(now.atZone(ZoneId.systemDefault()).toInstant()));
                        return;
                    } else if (paramType == Timestamp.class) {
                        m.invoke(target, Timestamp.valueOf(now));
                        return;
                    } else if (paramType == Long.class || paramType == long.class) {
                        m.invoke(target, now.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli());
                        return;
                    } else if (paramType == String.class) {
                        m.invoke(target, now.toString());
                        return;
                    }
                } catch (ReflectiveOperationException ignored) {
                    // Try next matching method
                }
            }
        }
    }

    private void attachUserToAccount(Account account, User user) {
        try {
            account.getClass().getMethod("setUser", User.class).invoke(account, user);
        } catch (ReflectiveOperationException ignored) {
            try {
                account.getClass().getMethod("setUserId", Long.class).invoke(account, user.getId());
            } catch (ReflectiveOperationException ignoredAgain) {
                // Account entity does not expose setUser or setUserId
            }
        }
    }

    private Optional<Account> findAccountForUser(User user) {
        for (Account acc : accountRepository.findAll()) {
            try {
                Object linkedUser = acc.getClass().getMethod("getUser").invoke(acc);
                if (linkedUser instanceof User u && user.getId() != null && user.getId().equals(u.getId())) {
                    return Optional.of(acc);
                }
            } catch (ReflectiveOperationException ignored) {
                // Fall through to ID-based check
            }
            try {
                Object userIdObj = acc.getClass().getMethod("getUserId").invoke(acc);
                if (userIdObj != null && userIdObj.equals(user.getId())) {
                    return Optional.of(acc);
                }
            } catch (ReflectiveOperationException ignored) {
                // Continue scanning
            }
        }
        return Optional.empty();
    }

    private User resolveUserForAccount(Account account) {
        try {
            Object linkedUser = account.getClass().getMethod("getUser").invoke(account);
            if (linkedUser instanceof User u) {
                return u;
            }
        } catch (ReflectiveOperationException ignored) {
            // Fall through to ID-based lookup
        }
        try {
            Object userIdObj = account.getClass().getMethod("getUserId").invoke(account);
            if (userIdObj instanceof Long id) {
                return userRepository.findById(id)
                        .orElseThrow(() -> new BankingException("User profile not found."));
            }
        } catch (ReflectiveOperationException ignored) {
            // Fall through
        }
        throw new BankingException("User profile not found for account " + account.getAccountNumber());
    }

    private BigDecimal getInterestRateForLoanType(String loanType) {
        if ("HOME_LOAN".equals(loanType)) {
            return new BigDecimal("8.50");
        }
        if ("EDUCATION_LOAN".equals(loanType)) {
            return new BigDecimal("7.90");
        }
        if ("VEHICLE_LOAN".equals(loanType)) {
            return new BigDecimal("9.15");
        }
        if ("GOLD_LOAN".equals(loanType)) {
            return new BigDecimal("8.25");
        }
        if ("BUSINESS_LOAN".equals(loanType)) {
            return new BigDecimal("10.50");
        }
        return new BigDecimal("11.25");
    }

    private Account requireAccount(String accountNumber) {
        String cleanAcc = accountNumber == null ? "" : accountNumber.trim();
        if (cleanAcc.isBlank()) {
            throw new BankingException("Account number is required.");
        }
        return accountRepository.findByAccountNumber(cleanAcc)
                .orElseThrow(() -> new BankingException("Account not found: " + cleanAcc));
    }

    private Account requireActiveAccount(String accountNumber) {
        Account account = requireAccount(accountNumber);
        if (!"ACTIVE".equalsIgnoreCase(account.getStatus())) {
            throw new BankingException("Account is " + account.getStatus() + ". Transactions are not permitted.");
        }
        return account;
    }

    private void validatePositiveAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BankingException("Amount must be greater than zero.");
        }
    }

    private void verifyPin(Account account, String rawPin) {
        String cleanPin = rawPin == null ? "" : rawPin.trim();
        if (!cleanPin.matches("\\d{4}") || account.getPinHash() == null
                || !passwordEncoder.matches(cleanPin, account.getPinHash())) {
            throw new BankingException("Invalid 4-digit transaction PIN.");
        }
    }

    private void verifyOtp(String accountNumber, String purpose, String providedOtp) {
        String key = accountNumber + ":" + purpose;
        String expected = otpStore.get(key);
        String cleanOtp = providedOtp == null ? "" : providedOtp.trim();
        if (expected == null || !expected.equals(cleanOtp)) {
            throw new BankingException("Valid 6-digit OTP is required for high-value " + purpose.toLowerCase() + ".");
        }
        otpStore.remove(key);
    }

    private String buildDescription(String primary, String remarks, String fallback) {
        String p = primary == null ? "" : primary.trim();
        String r = remarks == null ? "" : remarks.trim();
        if (!p.isBlank() && !r.isBlank()) {
            return p + " - " + r;
        }
        if (!p.isBlank()) {
            return p;
        }
        if (!r.isBlank()) {
            return r;
        }
        return fallback;
    }

    private TransactionRecord recordTransaction(
            String accountNumber,
            String type,
            BigDecimal amount,
            String status,
            String description
    ) {
        TransactionRecord tx = new TransactionRecord();
        String safeDesc = (description == null || description.isBlank()) ? type : description.trim();
        String safeStatus = (status == null || status.isBlank()) ? "SUCCESS" : status.trim();
        BigDecimal safeAmount = (amount == null ? BigDecimal.ZERO : amount).setScale(2, RoundingMode.HALF_UP);

        invokeStringSetterIfPresent(tx, new String[]{"setReferenceId", "setReference_id", "setRefId"},
                "TXN" + (1000000 + random.nextInt(9_000_000)));
        invokeStringSetterIfPresent(tx, new String[]{"setAccountNumber", "setAccount_number", "setAccNumber"},
                accountNumber);
        invokeStringSetterIfPresent(tx, new String[]{"setType", "setTransactionType", "setTxnType"},
                type);
        invokeSetterIfPresent(tx, new String[]{"setAmount"}, BigDecimal.class, safeAmount);
        invokeStringSetterIfPresent(tx, new String[]{"setStatus"}, safeStatus);
        invokeStringSetterIfPresent(tx, new String[]{"setDescription", "setRemarks", "setNarration"}, safeDesc);
        invokeStringSetterIfPresent(tx, new String[]{"setDetails"}, safeDesc);
        populateTimestampIfPresent(tx, LocalDateTime.now());

        return transactionRepository.saveAndFlush(tx);
    }

    private String generateUniqueAccountNumber() {
        for (int i = 0; i < 20; i++) {
            long suffix = 10000000L + (long) (random.nextDouble() * 89999999L);
            String candidate = "4010" + suffix;
            Optional<Account> existing = accountRepository.findByAccountNumber(candidate);
            if (existing.isEmpty()) {
                return candidate;
            }
        }
        return "4010" + System.currentTimeMillis() % 100000000L;
    }

    private String generateCardNumber() {
        StringBuilder sb = new StringBuilder("4532");
        for (int i = 0; i < 12; i++) {
            sb.append(random.nextInt(10));
        }
        return sb.toString();
    }

    private String generateCvv() {
        return String.format("%03d", random.nextInt(1000));
    }
}