package com.lokesh.banking.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

@Entity
@Table(name = "bank_transactions")
public class TransactionRecord {

	@Id
	@GeneratedValue(strategy = GenerationType.TABLE)
	private Long id;

	@Column(name = "ref_id", nullable = false, unique = true)
	private String refId;

	@Column(name = "account_number", nullable = false)
	private String accountNumber;

	@Column(name = "tx_type", nullable = false)
	private String type;

	@Column(name = "details", nullable = false)
	private String details;

	@Column(name = "amount", nullable = false, precision = 15, scale = 2)
	private BigDecimal amount;

	@Column(name = "tx_status", nullable = false)
	private String status;

	@Column(name = "tx_timestamp", nullable = false)
	private String timestamp;

	public TransactionRecord() {
	}

	public void setId(Long id) {
		this.id = id;
	}

	public void setRefId(String refId) {
		this.refId = refId;
	}

	public void setAccountNumber(String accountNumber) {
		this.accountNumber = accountNumber;
	}

	public void setType(String type) {
		this.type = type;
	}

	public void setDetails(String details) {
		this.details = details;
	}

	public void setAmount(BigDecimal amount) {
		this.amount = amount;
	}

	public void setStatus(String status) {
		this.status = status;
	}

	public void setTimestamp(String timestamp) {
		this.timestamp = timestamp;
	}

	public TransactionRecord(String refId, String accountNumber, String type, String details, BigDecimal amount,
			String status) {
		this.refId = refId;
		this.accountNumber = accountNumber;
		this.type = type;
		this.details = details;
		this.amount = amount;
		this.status = status;
		this.timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
	}

	public Long getId() {
		return id;
	}

	public String getRefId() {
		return refId;
	}

	public String getAccountNumber() {
		return accountNumber;
	}

	public String getType() {
		return type;
	}

	public String getDetails() {
		return details;
	}

	public BigDecimal getAmount() {
		return amount;
	}

	public String getStatus() {
		return status;
	}

	public String getTimestamp() {
		return timestamp;
	}
}