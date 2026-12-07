package com.lokesh.banking.service;

import com.lokesh.banking.exception.BankingException;
import com.lokesh.banking.model.Account;
import com.lokesh.banking.model.TransactionRecord;
import com.lokesh.banking.model.User;
import com.lokesh.banking.repository.AccountRepository;
import com.lokesh.banking.repository.TransactionRepository;
import com.lokesh.banking.repository.UserRepository;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.util.List;
import java.util.Map;

@Service
public class BankingService {

    private final UserRepository userRepo;
    private final AccountRepository accountRepo;
    private final TransactionRepository txRepo;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public BankingService(UserRepository userRepo, AccountRepository accountRepo, TransactionRepository txRepo) {
        this.userRepo = userRepo;
        this.accountRepo = accountRepo;
        this.txRepo = txRepo;
    }

    @Transactional
    public Map<String, Object> registerUser(String fullName, String email, String accountType, String password, String pin) {
    	if (userRepo.findByEmail(email).isPresent()) {
    	    throw new BankingException("An account with this email already exists.");
    	}
        if (pin == null || !pin.matches("\\d{4}")) {
            throw new BankingException("Transaction PIN must be exactly 4 digits.");
        }

        User user = userRepo.save(new User(fullName, email, encoder.encode(password)));
        String accNo = generateUniqueAccountNumber();
        BigDecimal openingBonus = new BigDecimal("10000.00");

        Account account = accountRepo.save(
                new Account(accNo, accountType, openingBonus, encoder.encode(pin), user)
        );

        TransactionRecord initialTx = txRepo.save(
                new TransactionRecord(generateRefId(), accNo, "DEPOSIT", "Opening Account Credit", openingBonus, "SUCCESS")
        );

        return buildAuthPayload(user, account, List.of(initialTx));
    }

    public Map<String, Object> loginUser(String email, String password) {
        User user = userRepo.findByEmail(email)
                .orElseThrow(() -> new BankingException("Invalid email or password."));

        if (!encoder.matches(password, user.getPasswordHash())) {
            throw new BankingException("Invalid email or password.");
        }

        Account account = accountRepo.findByUser(user)
                .orElseThrow(() -> new BankingException("Linked bank account not found."));

        List<TransactionRecord> history = txRepo.findByAccountNumberOrderByIdDesc(account.getAccountNumber());
        return buildAuthPayload(user, account, history);
    }

    @Transactional
    public Map<String, Object> deposit(String accountNumber, BigDecimal amount) {
        validateAmount(amount);
        Account account = getActiveAccount(accountNumber);

        account.setBalance(account.getBalance().add(amount));
        accountRepo.save(account);

        TransactionRecord tx = txRepo.save(
                new TransactionRecord(generateRefId(), accountNumber, "DEPOSIT", "Online Cash Deposit", amount, "SUCCESS")
        );

        return Map.of("updatedBalance", account.getBalance(), "transaction", tx);
    }

    @Transactional
    public Map<String, Object> withdraw(String accountNumber, BigDecimal amount, String pin) {
        validateAmount(amount);
        Account account = getActiveAccount(accountNumber);

        if (!encoder.matches(pin, account.getPinHash())) {
            throw new BankingException("Security Alert: Invalid 4-digit Transaction PIN.");
        }
        if (account.getBalance().compareTo(amount) < 0) {
            throw new BankingException("Insufficient account balance.");
        }

        account.setBalance(account.getBalance().subtract(amount));
        accountRepo.save(account);

        TransactionRecord tx = txRepo.save(
                new TransactionRecord(generateRefId(), accountNumber, "WITHDRAWAL", "Account Withdrawal", amount, "SUCCESS")
        );

        return Map.of("updatedBalance", account.getBalance(), "transaction", tx);
    }

    @Transactional
    public Map<String, Object> transfer(String sourceAccNo, String targetAccNo, BigDecimal amount, String pin) {
        validateAmount(amount);
        if (sourceAccNo.equals(targetAccNo)) {
            throw new BankingException("Cannot transfer funds to the same account.");
        }

        Account source = getActiveAccount(sourceAccNo);
        Account target = accountRepo.findByAccountNumber(targetAccNo)
                .orElseThrow(() -> new BankingException("Beneficiary account number not found."));

        if (!encoder.matches(pin, source.getPinHash())) {
            throw new BankingException("Security Alert: Invalid 4-digit Transaction PIN.");
        }
        if (source.getBalance().compareTo(amount) < 0) {
            throw new BankingException("Insufficient funds for transfer.");
        }

        source.setBalance(source.getBalance().subtract(amount));
        target.setBalance(target.getBalance().add(amount));
        accountRepo.save(source);
        accountRepo.save(target);

        String ref = generateRefId();
        TransactionRecord debitTx = txRepo.save(
                new TransactionRecord(ref + "-D", sourceAccNo, "TRANSFER", "Transfer to A/C " + targetAccNo, amount, "SUCCESS")
        );
        txRepo.save(
                new TransactionRecord(ref + "-C", targetAccNo, "DEPOSIT", "Received from A/C " + sourceAccNo, amount, "SUCCESS")
        );

        return Map.of("updatedBalance", source.getBalance(), "transaction", debitTx);
    }

    private Account getActiveAccount(String accountNumber) {
        Account acc = accountRepo.findByAccountNumber(accountNumber)
                .orElseThrow(() -> new BankingException("Account not found: " + accountNumber));
        if (!"ACTIVE".equalsIgnoreCase(acc.getStatus())) {
            throw new BankingException("Account is frozen or inactive.");
        }
        return acc;
    }

    private void validateAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BankingException("Amount must be greater than zero.");
        }
    }

    private String generateUniqueAccountNumber() {
        String accNo;
        do {
            accNo = "4010" + (10000000 + random.nextInt(90000000));
        } while (accountRepo.findByAccountNumber(accNo).isPresent());
        return accNo;
    }
    private String generateRefId() {
        return "TXN" + (100000 + random.nextInt(900000));
    }

    private Map<String, Object> buildAuthPayload(User user, Account account, List<TransactionRecord> transactions) {
        return Map.of(
                "user", Map.of("id", user.getId(), "fullName", user.getFullName(), "email", user.getEmail()),
                "account", Map.of(
                        "accountNumber", account.getAccountNumber(),
                        "accountType", account.getAccountType(),
                        "balance", account.getBalance()
                ),
                "transactions", transactions
        );
    }
}