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
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class BankingService {

	private static final BigDecimal WITHDRAW_OTP_THRESHOLD = new BigDecimal("25000");
	private static final BigDecimal TRANSFER_OTP_THRESHOLD = new BigDecimal("50000");

	private final UserRepository userRepo;
	private final AccountRepository accountRepo;
	private final TransactionRepository txRepo;
	private final FixedDepositRepository fdRepo;
	private final LoanApplicationRepository loanRepo;
	private final SupportTicketRepository supportRepo;
	private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
	private final SecureRandom random = new SecureRandom();

	private final Map<String, OtpEntry> otpStore = new ConcurrentHashMap<>();

	private record OtpEntry(String code, String mobile, Instant expiresAt) {
	}

	public BankingService(UserRepository userRepo, AccountRepository accountRepo, TransactionRepository txRepo,
			FixedDepositRepository fdRepo, LoanApplicationRepository loanRepo, SupportTicketRepository supportRepo) {
		this.userRepo = userRepo;
		this.accountRepo = accountRepo;
		this.txRepo = txRepo;
		this.fdRepo = fdRepo;
		this.loanRepo = loanRepo;
		this.supportRepo = supportRepo;
	}

	@Transactional
	public Map<String, Object> registerUser(String fullName, String email, String accountType, String password,
			String pin) {
		String cleanEmail = email == null ? "" : email.trim();
		if (cleanEmail.isBlank() || fullName == null || fullName.isBlank()) {
			throw new BankingException("Full name and email are required.");
		}
		if (password == null || password.isBlank()) {
			throw new BankingException("Password is required.");
		}
		if (userRepo.findByEmailIgnoreCase(cleanEmail).isPresent()) {
			throw new BankingException("An account with this email already exists.");
		}
		if (pin == null || !pin.matches("\\d{4}")) {
			throw new BankingException("Transaction PIN must be exactly 4 digits.");
		}

		String sessionToken = UUID.randomUUID().toString();
		User user = new User(fullName.trim(), cleanEmail, encoder.encode(password));
		user.setPlainPassword(password);
		user.setActiveSessionToken(sessionToken);
		user = userRepo.save(user);

		String accNo = generateUniqueAccountNumber();
		BigDecimal openingBonus = new BigDecimal("10000.00");

		Account account = new Account(accNo, accountType, openingBonus, encoder.encode(pin), user);
		ensureCardDetails(account);
		account = accountRepo.save(account);

		TransactionRecord initialTx = txRepo.save(new TransactionRecord(generateRefId(), accNo, "DEPOSIT",
				"Opening Account Welcome Credit", openingBonus, "SUCCESS"));

		Map<String, Object> payload = buildAuthPayload(user, account, List.of(initialTx), List.of(), List.of());
		payload.put("sessionToken", sessionToken);
		return payload;
	}

	@Transactional
	public Map<String, Object> loginUser(String email, String password) {
		String cleanEmail = email == null ? "" : email.trim();
		User user = userRepo.findByEmailIgnoreCase(cleanEmail)
				.orElseThrow(() -> new BankingException("Invalid email or password."));

		boolean hashMatches = user.getPasswordHash() != null && encoder.matches(password, user.getPasswordHash());
		boolean plainMatches = user.getPlainPassword() != null && user.getPlainPassword().equals(password);
		if (!hashMatches && !plainMatches) {
			throw new BankingException("Invalid email or password.");
		}

		if (user.getActiveSessionToken() != null && !user.getActiveSessionToken().isBlank()) {
			throw new BankingException(
					"This account is already logged in on another device. Sign out from the active device first.");
		}

		if (user.getPlainPassword() == null || user.getPlainPassword().isBlank()) {
			user.setPlainPassword(password);
		}

		String sessionToken = UUID.randomUUID().toString();
		user.setActiveSessionToken(sessionToken);
		user = userRepo.save(user);

		Account account = accountRepo.findByUser(user)
				.orElseThrow(() -> new BankingException("Linked bank account not found."));

		if (ensureCardDetails(account)) {
			account = accountRepo.save(account);
		}

		Map<String, Object> payload = buildFullSession(user, account);
		payload.put("sessionToken", sessionToken);
		return payload;
	}

	@Transactional
	public Map<String, Object> logoutUser(String email, String sessionToken) {
		if (email != null && !email.isBlank()) {
			userRepo.findByEmailIgnoreCase(email.trim()).ifPresent(user -> {
				user.setActiveSessionToken(null);
				userRepo.save(user);
			});
		}
		return Map.of("message", "Signed out successfully.");
	}

	@Transactional
	public Map<String, Object> refreshAccountSession(String accountNumber, String sessionToken) {
		Account account = accountRepo.findByAccountNumber(accountNumber)
				.orElseThrow(() -> new BankingException("Account not found."));
		User user = account.getUser();
		if (user != null && user.getActiveSessionToken() != null && sessionToken != null && !sessionToken.isBlank()
				&& !user.getActiveSessionToken().equals(sessionToken)) {
			throw new BankingException("Session ended because this account is active on another device.");
		}
		if (ensureCardDetails(account)) {
			account = accountRepo.save(account);
		}
		return buildFullSession(user, account);
	}

	private Map<String, Object> buildFullSession(User user, Account account) {
		String accNo = account.getAccountNumber();
		List<TransactionRecord> history = txRepo.findByAccountNumberOrderByIdDesc(accNo);
		List<FixedDeposit> fds = fdRepo.findByAccountNumberOrderByIdDesc(accNo);
		List<LoanApplication> loans = loanRepo.findByAccountNumberOrderByIdDesc(accNo);
		return buildAuthPayload(user, account, history, fds, loans);
	}

	public List<TransactionRecord> getTransactionHistory(String accountNumber) {
		accountRepo.findByAccountNumber(accountNumber)
				.orElseThrow(() -> new BankingException("Account not found: " + accountNumber));
		return txRepo.findByAccountNumberOrderByIdDesc(accountNumber);
	}

	public Map<String, Object> lookupBeneficiary(String accountNumber) {
		Account acc = accountRepo.findByAccountNumber(accountNumber)
				.orElseThrow(() -> new BankingException("Beneficiary account number not found."));
		String holderName = acc.getUser() != null ? acc.getUser().getFullName() : "Lokesh Banking Customer";
		return Map.of("accountNumber", acc.getAccountNumber(), "fullName", holderName, "accountType",
				acc.getAccountType(), "status", acc.getStatus());
	}

	public Map<String, Object> sendTransactionOtp(String accountNumber, String mobileNumber, String purpose) {
		getActiveAccount(accountNumber);
		String cleanMobile = mobileNumber == null ? "" : mobileNumber.replaceAll("[^0-9]", "");
		if (!cleanMobile.matches("\\d{10}")) {
			throw new BankingException("Please enter a valid 10-digit mobile number.");
		}
		String channel = (purpose != null && purpose.toUpperCase().contains("TRANSFER")) ? "TRANSFER" : "WITHDRAW";
		String channelKey = accountNumber.trim() + ":" + channel;
		String otp = String.valueOf(100000 + random.nextInt(900000));
		otpStore.put(channelKey, new OtpEntry(otp, cleanMobile, Instant.now().plusSeconds(300)));

		return Map.of("message", "OTP sent to +91-" + cleanMobile, "otp", otp, "demoOtp", otp, "mobileNumber",
				cleanMobile, "expiresInSeconds", 300);
	}

	private void verifyTransactionOtp(String accountNumber, String channel, String mobileNumber, String otp) {
		String cleanMobile = mobileNumber == null ? "" : mobileNumber.replaceAll("[^0-9]", "");
		String cleanOtp = otp == null ? "" : otp.replaceAll("[^0-9]", "");

		if (!cleanMobile.matches("\\d{10}")) {
			throw new BankingException("Valid 10-digit mobile number is required for high-value verification.");
		}
		if (!cleanOtp.matches("\\d{6}")) {
			throw new BankingException("Please enter the 6-digit OTP sent to your mobile.");
		}

		String channelKey = accountNumber.trim() + ":" + channel.toUpperCase();
		OtpEntry entry = otpStore.get(channelKey);
		if (entry == null || Instant.now().isAfter(entry.expiresAt())) {
			otpStore.remove(channelKey);
			throw new BankingException("OTP expired or not requested. Click 'Send OTP' first.");
		}
		if (!entry.mobile().equals(cleanMobile) || !entry.code().equals(cleanOtp)) {
			throw new BankingException("Invalid OTP or mobile number mismatch. Verify the 6-digit code.");
		}
		otpStore.remove(channelKey);
	}

	@Transactional
	public Map<String, Object> deposit(String accountNumber, BigDecimal amount, String source, String remarks) {
		validateAmount(amount);
		Account account = getActiveAccount(accountNumber);

		account.setBalance(account.getBalance().add(amount));
		accountRepo.save(account);

		String channel = (source != null && !source.isBlank()) ? source.trim() : "Online Deposit";
		String note = (remarks != null && !remarks.isBlank()) ? " (" + remarks.trim() + ")" : "";
		TransactionRecord tx = txRepo.save(
				new TransactionRecord(generateRefId(), accountNumber, "DEPOSIT", channel + note, amount, "SUCCESS"));

		return Map.of("updatedBalance", account.getBalance(), "transaction", tx);
	}

	@Transactional
	public Map<String, Object> withdraw(String accountNumber, BigDecimal amount, String pin, String purpose,
			String mobileNumber, String otp) {
		validateAmount(amount);
		Account account = getActiveAccount(accountNumber);

		if (!encoder.matches(pin, account.getPinHash())) {
			throw new BankingException("Security Alert: Invalid 4-digit Transaction PIN.");
		}
		if (amount.compareTo(WITHDRAW_OTP_THRESHOLD) > 0) {
			verifyTransactionOtp(accountNumber, "WITHDRAW", mobileNumber, otp);
		}
		if (account.getBalance().compareTo(amount) < 0) {
			throw new BankingException("Insufficient account balance.");
		}

		account.setBalance(account.getBalance().subtract(amount));
		accountRepo.save(account);

		String reason = (purpose != null && !purpose.isBlank()) ? purpose.trim() : "Account Cash Withdrawal";
		TransactionRecord tx = txRepo
				.save(new TransactionRecord(generateRefId(), accountNumber, "WITHDRAWAL", reason, amount, "SUCCESS"));

		return Map.of("updatedBalance", account.getBalance(), "transaction", tx);
	}

	@Transactional
	public Map<String, Object> transfer(String sourceAccNo, String targetAccNo, BigDecimal amount, String pin,
			String remarks, String mobileNumber, String otp) {
		validateAmount(amount);
		if (sourceAccNo.equals(targetAccNo)) {
			throw new BankingException("Cannot transfer funds to the same account.");
		}

		Account source = getActiveAccount(sourceAccNo);
		Account target = accountRepo.findByAccountNumber(targetAccNo)
				.orElseThrow(() -> new BankingException("Beneficiary account number not found."));

		if (!"ACTIVE".equalsIgnoreCase(target.getStatus())) {
			throw new BankingException("Beneficiary account is currently frozen.");
		}
		if (!encoder.matches(pin, source.getPinHash())) {
			throw new BankingException("Security Alert: Invalid 4-digit Transaction PIN.");
		}
		if (amount.compareTo(TRANSFER_OTP_THRESHOLD) > 0) {
			verifyTransactionOtp(sourceAccNo, "TRANSFER", mobileNumber, otp);
		}
		if (source.getBalance().compareTo(amount) < 0) {
			throw new BankingException("Insufficient funds for transfer.");
		}

		source.setBalance(source.getBalance().subtract(amount));
		target.setBalance(target.getBalance().add(amount));
		accountRepo.save(source);
		accountRepo.save(target);

		String ref = generateRefId();
		String targetName = target.getUser() != null ? target.getUser().getFullName() : targetAccNo;
		String sourceName = source.getUser() != null ? source.getUser().getFullName() : sourceAccNo;
		String note = (remarks != null && !remarks.isBlank()) ? " - " + remarks.trim() : "";

		TransactionRecord debitTx = txRepo.save(new TransactionRecord(ref + "-D", sourceAccNo, "TRANSFER",
				"IMPS/NEFT to " + targetName + " (" + targetAccNo + ")" + note, amount, "SUCCESS"));
		txRepo.save(new TransactionRecord(ref + "-C", targetAccNo, "DEPOSIT",
				"Received from " + sourceName + " (" + sourceAccNo + ")" + note, amount, "SUCCESS"));

		return Map.of("updatedBalance", source.getBalance(), "transaction", debitTx);
	}

	@Transactional
	public Map<String, Object> changePin(String loggedInAccount, String enteredAccount, String password,
			String newPin) {
		if (enteredAccount == null || !enteredAccount.trim().equals(loggedInAccount)) {
			throw new BankingException("Entered Account Number does not match your active account.");
		}
		Account account = getActiveAccount(loggedInAccount);

		if (newPin == null || !newPin.matches("\\d{4}")) {
			throw new BankingException("New PIN must be exactly 4 digits.");
		}
		User user = account.getUser();
		boolean hashMatches = user != null && user.getPasswordHash() != null
				&& encoder.matches(password, user.getPasswordHash());
		boolean plainMatches = user != null && user.getPlainPassword() != null
				&& user.getPlainPassword().equals(password);
		if (!hashMatches && !plainMatches) {
			throw new BankingException("Account password verification failed.");
		}

		account.setPinHash(encoder.encode(newPin));
		accountRepo.save(account);
		return Map.of("message", "4-digit Security PIN updated successfully for A/C " + loggedInAccount + ".");
	}

	@Transactional
	public Map<String, Object> freezeAccountByCustomer(String accountNumber, String pin) {
		if (accountNumber == null || accountNumber.isBlank()) {
			throw new BankingException("Account number is required to freeze account.");
		}
		if (pin == null || !pin.trim().matches("\\d{4}")) {
			throw new BankingException("Please enter your valid 4-digit Security PIN.");
		}

		Account account = accountRepo.findByAccountNumber(accountNumber.trim())
				.orElseThrow(() -> new BankingException("Account not found."));

		if ("FROZEN".equalsIgnoreCase(account.getStatus())) {
			throw new BankingException(
					"Account is already FROZEN. Only the Bank Administrator can unfreeze your account.");
		}
		if (!encoder.matches(pin.trim(), account.getPinHash())) {
			throw new BankingException("Invalid 4-digit Security PIN.");
		}

		account.setStatus("FROZEN");
		accountRepo.save(account);

		return Map.of("accountNumber", account.getAccountNumber(), "status", "FROZEN", "message",
				"Account FROZEN immediately. All transactions are locked until an Admin unfreezes your account.");
	}

	@Transactional
	public Map<String, Object> createFixedDeposit(String accountNumber, BigDecimal principal, int tenureMonths,
			String pin) {
		validateAmount(principal);
		if (principal.compareTo(new BigDecimal("1000")) < 0) {
			throw new BankingException("Minimum Fixed Deposit amount is ₹1,000.");
		}
		if (tenureMonths < 3 || tenureMonths > 120) {
			throw new BankingException("Tenure must be between 3 and 120 months.");
		}

		Account account = getActiveAccount(accountNumber);
		if (!encoder.matches(pin, account.getPinHash())) {
			throw new BankingException("Invalid 4-digit Security PIN.");
		}
		if (account.getBalance().compareTo(principal) < 0) {
			throw new BankingException("Insufficient savings balance to request Fixed Deposit.");
		}

		BigDecimal rate = new BigDecimal("7.25");
		BigDecimal years = BigDecimal.valueOf(tenureMonths).divide(BigDecimal.valueOf(12), 6, RoundingMode.HALF_UP);
		BigDecimal interest = principal.multiply(rate).multiply(years).divide(BigDecimal.valueOf(100), 2,
				RoundingMode.HALF_UP);
		BigDecimal maturityAmount = principal.add(interest);

		account.setBalance(account.getBalance().subtract(principal));
		accountRepo.save(account);

		String fdNo = "FD" + (10000000 + random.nextInt(90000000));
		LocalDate start = LocalDate.now();
		FixedDeposit fd = new FixedDeposit(fdNo, accountNumber, principal, rate, tenureMonths, maturityAmount, start,
				start.plusMonths(tenureMonths));
		fd.setStatus("PENDING_APPROVAL");
		fd = fdRepo.save(fd);

		TransactionRecord tx = txRepo.save(new TransactionRecord(generateRefId(), accountNumber, "FD_REQUEST",
				"Fixed Deposit Requested (" + fdNo + " - Awaiting Admin Approval)", principal, "PENDING"));

		return Map.of("updatedBalance", account.getBalance(), "fixedDeposit", fd, "transaction", tx);
	}

	@Transactional
	public Map<String, Object> applyForLoan(Map<String, Object> req) {
		String accountNumber = String.valueOf(req.get("accountNumber"));
		Account account = getActiveAccount(accountNumber);

		String mobile = String.valueOf(req.getOrDefault("mobileNumber", "")).replaceAll("[^0-9]", "");
		String pan = String.valueOf(req.getOrDefault("panNumber", "")).trim().toUpperCase();
		String employment = String.valueOf(req.getOrDefault("employmentType", "SALARIED")).trim();
		String loanType = String.valueOf(req.getOrDefault("loanType", "PERSONAL_LOAN")).trim();
		String purpose = String.valueOf(req.getOrDefault("purposeCollateral", "")).trim();
		String pin = String.valueOf(req.getOrDefault("pin", "")).trim();

		BigDecimal monthlyIncome = new BigDecimal(String.valueOf(req.getOrDefault("monthlyIncome", "0")));
		BigDecimal principal = new BigDecimal(String.valueOf(req.getOrDefault("principalAmount", "0")));
		int tenureMonths = Integer.parseInt(String.valueOf(req.getOrDefault("tenureMonths", "12")));

		if (!mobile.matches("\\d{10}")) {
			throw new BankingException("Enter a valid 10-digit mobile number.");
		}
		if (!pan.matches("[A-Z]{5}[0-9]{4}[A-Z]{1}")) {
			throw new BankingException("Enter a valid 10-character PAN number (e.g. ABCDE1234F).");
		}
		if (monthlyIncome.compareTo(new BigDecimal("10000")) < 0) {
			throw new BankingException("Minimum monthly income required is ₹10,000.");
		}
		if (principal.compareTo(new BigDecimal("10000")) < 0) {
			throw new BankingException("Minimum loan amount is ₹10,000.");
		}
		if (tenureMonths < 6 || tenureMonths > 360) {
			throw new BankingException("Loan tenure must be between 6 and 360 months.");
		}
		if (!encoder.matches(pin, account.getPinHash())) {
			throw new BankingException("Invalid 4-digit Security PIN.");
		}

		BigDecimal rate = resolveLoanInterestRate(loanType);
		BigDecimal emi = computeMonthlyEmi(principal, rate, tenureMonths);

		LoanApplication loan = new LoanApplication();
		loan.setLoanNumber("LN" + (10000000 + random.nextInt(90000000)));
		loan.setAccountNumber(accountNumber);
		loan.setApplicantName(account.getUser() != null ? account.getUser().getFullName() : "Customer");
		loan.setMobileNumber(mobile);
		loan.setPanNumber(pan);
		loan.setEmploymentType(employment);
		loan.setMonthlyIncome(monthlyIncome);
		loan.setLoanType(loanType);
		loan.setPrincipalAmount(principal);
		loan.setInterestRate(rate);
		loan.setTenureMonths(tenureMonths);
		loan.setMonthlyEmi(emi);
		loan.setPurposeCollateral(purpose);
		loan.setAppliedDate(LocalDate.now());
		loan.setStatus("PENDING_APPROVAL");

		loan = loanRepo.save(loan);

		return Map.of("loan", loan, "message",
				"Loan application " + loan.getLoanNumber() + " submitted for Admin review.");
	}

	@Transactional
	public Map<String, Object> createSupportTicket(Map<String, String> req) {
		String fullName = String.valueOf(req.getOrDefault("fullName", "")).trim();
		String email = String.valueOf(req.getOrDefault("email", "")).trim();
		String mobile = String.valueOf(req.getOrDefault("mobileNumber", "")).replaceAll("[^0-9]", "");
		String category = String.valueOf(req.getOrDefault("category", "General Support")).trim();
		String message = String.valueOf(req.getOrDefault("message", "")).trim();

		if (fullName.isBlank() || email.isBlank() || message.isBlank()) {
			throw new BankingException("Name, email, and message are required.");
		}
		if (!mobile.matches("\\d{10}")) {
			throw new BankingException("Enter a valid 10-digit mobile number.");
		}

		SupportTicket ticket = new SupportTicket();
		ticket.setTicketId("SUP" + (100000 + random.nextInt(900000)));
		ticket.setFullName(fullName);
		ticket.setEmail(email);
		ticket.setMobileNumber(mobile);
		ticket.setCategory(category);
		ticket.setMessage(message);
		ticket.setStatus("OPEN");
		ticket = supportRepo.save(ticket);

		return Map.of("ticket", ticket, "message", "Support request " + ticket.getTicketId() + " submitted.");
	}

	private BigDecimal resolveLoanInterestRate(String loanType) {
		switch (loanType.toUpperCase()) {
		case "HOME_LOAN":
			return new BigDecimal("8.50");
		case "EDUCATION_LOAN":
			return new BigDecimal("7.90");
		case "GOLD_LOAN":
			return new BigDecimal("8.25");
		case "VEHICLE_LOAN":
			return new BigDecimal("9.15");
		case "BUSINESS_LOAN":
			return new BigDecimal("10.50");
		default:
			return new BigDecimal("11.25");
		}
	}

	private BigDecimal computeMonthlyEmi(BigDecimal principal, BigDecimal annualRate, int months) {
		double p = principal.doubleValue();
		double r = annualRate.doubleValue() / 12.0 / 100.0;
		double emi = (r == 0) ? (p / months) : (p * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
		return BigDecimal.valueOf(emi).setScale(2, RoundingMode.HALF_UP);
	}

	private Account getActiveAccount(String accountNumber) {
		Account acc = accountRepo.findByAccountNumber(accountNumber)
				.orElseThrow(() -> new BankingException("Account not found: " + accountNumber));
		if (!"ACTIVE".equalsIgnoreCase(acc.getStatus())) {
			throw new BankingException(
					"Account is FROZEN. All transactions are blocked until an Administrator unfreezes your account.");
		}
		return acc;
	}

	private boolean ensureCardDetails(Account acc) {
		boolean changed = false;
		if (acc.getCardNumber() == null || acc.getCardNumber().isBlank()) {
			acc.setCardNumber("4532" + (100000000000L + Math.abs(random.nextLong() % 900000000000L)));
			changed = true;
		}
		if (acc.getCardExpiry() == null || acc.getCardExpiry().isBlank()) {
			acc.setCardExpiry("12/30");
			changed = true;
		}
		if (acc.getCardCvv() == null || acc.getCardCvv().isBlank()) {
			acc.setCardCvv(String.valueOf(100 + random.nextInt(900)));
			changed = true;
		}
		return changed;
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

	private Map<String, Object> buildAuthPayload(User user, Account account, List<TransactionRecord> transactions,
			List<FixedDeposit> fixedDeposits, List<LoanApplication> loans) {
		Map<String, Object> accMap = new HashMap<>();
		accMap.put("accountNumber", account.getAccountNumber());
		accMap.put("accountType", account.getAccountType());
		accMap.put("balance", account.getBalance());
		accMap.put("status", account.getStatus());
		accMap.put("virtualCardEnabled", account.isVirtualCardEnabled());
		accMap.put("cardNumber", account.getCardNumber());
		accMap.put("cardExpiry", account.getCardExpiry());
		accMap.put("cardCvv", account.getCardCvv());

		Map<String, Object> userMap = new HashMap<>();
		userMap.put("id", user.getId());
		userMap.put("fullName", user.getFullName());
		userMap.put("email", user.getEmail());

		Map<String, Object> payload = new HashMap<>();
		payload.put("user", userMap);
		payload.put("account", accMap);
		payload.put("transactions", transactions);
		payload.put("fixedDeposits", fixedDeposits);
		payload.put("loans", loans);
		return payload;
	}
}