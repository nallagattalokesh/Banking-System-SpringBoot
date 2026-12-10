package com.lokesh.banking.model;

import jakarta.persistence.*;
import java.math.BigDecimal;

@Entity
@Table(name = "bank_accounts")
public class Account {

	@Id
	@GeneratedValue(strategy = GenerationType.TABLE)
	private Long id;

	@Column(name = "account_number", nullable = false, unique = true, length = 12)
	private String accountNumber;

	@Column(name = "account_type", nullable = false)
	private String accountType;

	@Column(name = "balance", nullable = false, precision = 15, scale = 2)
	private BigDecimal balance;

	@Column(name = "pin_hash", nullable = false)
	private String pinHash;

	@Column(name = "account_status", nullable = false)
	private String status = "ACTIVE";

	@Column(name = "virtual_card_enabled", columnDefinition = "boolean default true")
	private Boolean virtualCardEnabled = true;

	@Column(name = "card_number", length = 16)
	private String cardNumber;

	@Column(name = "card_expiry", length = 7)
	private String cardExpiry = "12/30";

	@Column(name = "card_cvv", length = 4)
	private String cardCvv = "842";

	@OneToOne
	@JoinColumn(name = "user_id", referencedColumnName = "id")
	private User user;

	public Account() {
	}

	public Account(String accountNumber, String accountType, BigDecimal balance, String pinHash, User user) {
		this.accountNumber = accountNumber;
		this.accountType = accountType;
		this.balance = balance;
		this.pinHash = pinHash;
		this.user = user;
		this.status = "ACTIVE";
		this.virtualCardEnabled = true;
	}

	public Long getId() {
		return id;
	}

	public String getAccountNumber() {
		return accountNumber;
	}

	public void setAccountNumber(String accountNumber) {
		this.accountNumber = accountNumber;
	}

	public String getAccountType() {
		return accountType;
	}

	public void setAccountType(String accountType) {
		this.accountType = accountType;
	}

	public BigDecimal getBalance() {
		return balance;
	}

	public void setBalance(BigDecimal balance) {
		this.balance = balance;
	}

	public String getPinHash() {
		return pinHash;
	}

	public void setPinHash(String pinHash) {
		this.pinHash = pinHash;
	}

	public String getStatus() {
		return status;
	}

	public void setStatus(String status) {
		this.status = status;
	}

	public boolean isVirtualCardEnabled() {
		return virtualCardEnabled == null || virtualCardEnabled;
	}

	public void setVirtualCardEnabled(Boolean virtualCardEnabled) {
		this.virtualCardEnabled = virtualCardEnabled;
	}

	public String getCardNumber() {
		return cardNumber;
	}

	public void setCardNumber(String cardNumber) {
		this.cardNumber = cardNumber;
	}

	public String getCardExpiry() {
		return cardExpiry;
	}

	public void setCardExpiry(String cardExpiry) {
		this.cardExpiry = cardExpiry;
	}

	public String getCardCvv() {
		return cardCvv;
	}

	public void setCardCvv(String cardCvv) {
		this.cardCvv = cardCvv;
	}

	public User getUser() {
		return user;
	}

	public void setUser(User user) {
		this.user = user;
	}
}