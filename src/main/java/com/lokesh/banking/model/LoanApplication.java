package com.lokesh.banking.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "loan_applications")
public class LoanApplication {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "loan_number", nullable = false, unique = true, length = 16)
	private String loanNumber;

	@Column(name = "account_number", nullable = false, length = 12)
	private String accountNumber;

	@Column(name = "loan_type", nullable = false)
	private String loanType;

	@Column(name = "principal_amount", nullable = false, precision = 15, scale = 2)
	private BigDecimal principalAmount;

	@Column(name = "interest_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal interestRate;

	@Column(name = "tenure_months", nullable = false)
	private Integer tenureMonths;

	@Column(name = "monthly_emi", nullable = false, precision = 15, scale = 2)
	private BigDecimal monthlyEmi;

	@Column(name = "mobile_number", nullable = false, length = 15)
	private String mobileNumber;

	@Column(name = "pan_number", nullable = false, length = 12)
	private String panNumber;

	@Column(name = "employment_type", nullable = false)
	private String employmentType;

	@Column(name = "monthly_income", nullable = false, precision = 15, scale = 2)
	private BigDecimal monthlyIncome;

	@Column(name = "purpose_details", length = 300)
	private String purposeDetails;

	@Column(name = "applied_date", nullable = false)
	private LocalDate appliedDate;

	@Column(name = "status", nullable = false)
	private String status = "PENDING_APPROVAL";

	public LoanApplication() {
	}

	public LoanApplication(String loanNumber, String accountNumber, String loanType, BigDecimal principalAmount,
			BigDecimal interestRate, Integer tenureMonths, BigDecimal monthlyEmi, String mobileNumber, String panNumber,
			String employmentType, BigDecimal monthlyIncome, String purposeDetails) {
		this.loanNumber = loanNumber;
		this.accountNumber = accountNumber;
		this.loanType = loanType;
		this.principalAmount = principalAmount;
		this.interestRate = interestRate;
		this.tenureMonths = tenureMonths;
		this.monthlyEmi = monthlyEmi;
		this.mobileNumber = mobileNumber;
		this.panNumber = panNumber;
		this.employmentType = employmentType;
		this.monthlyIncome = monthlyIncome;
		this.purposeDetails = purposeDetails;
		this.appliedDate = LocalDate.now();
		this.status = "PENDING_APPROVAL";
	}

	public Long getId() {
		return id;
	}

	public String getLoanNumber() {
		return loanNumber;
	}

	public void setLoanNumber(String loanNumber) {
		this.loanNumber = loanNumber;
	}

	public String getAccountNumber() {
		return accountNumber;
	}

	public void setAccountNumber(String accountNumber) {
		this.accountNumber = accountNumber;
	}

	public String getLoanType() {
		return loanType;
	}

	public void setLoanType(String loanType) {
		this.loanType = loanType;
	}

	public BigDecimal getPrincipalAmount() {
		return principalAmount;
	}

	public void setPrincipalAmount(BigDecimal principalAmount) {
		this.principalAmount = principalAmount;
	}

	public BigDecimal getInterestRate() {
		return interestRate;
	}

	public void setInterestRate(BigDecimal interestRate) {
		this.interestRate = interestRate;
	}

	public Integer getTenureMonths() {
		return tenureMonths;
	}

	public void setTenureMonths(Integer tenureMonths) {
		this.tenureMonths = tenureMonths;
	}

	public BigDecimal getMonthlyEmi() {
		return monthlyEmi;
	}

	public void setMonthlyEmi(BigDecimal monthlyEmi) {
		this.monthlyEmi = monthlyEmi;
	}

	public String getMobileNumber() {
		return mobileNumber;
	}

	public void setMobileNumber(String mobileNumber) {
		this.mobileNumber = mobileNumber;
	}

	public String getPanNumber() {
		return panNumber;
	}

	public void setPanNumber(String panNumber) {
		this.panNumber = panNumber;
	}

	public String getEmploymentType() {
		return employmentType;
	}

	public void setEmploymentType(String employmentType) {
		this.employmentType = employmentType;
	}

	public BigDecimal getMonthlyIncome() {
		return monthlyIncome;
	}

	public void setMonthlyIncome(BigDecimal monthlyIncome) {
		this.monthlyIncome = monthlyIncome;
	}

	public String getPurposeDetails() {
		return purposeDetails;
	}

	public void setPurposeDetails(String purposeDetails) {
		this.purposeDetails = purposeDetails;
	}

	public LocalDate getAppliedDate() {
		return appliedDate;
	}

	public void setAppliedDate(LocalDate appliedDate) {
		this.appliedDate = appliedDate;
	}

	public String getStatus() {
		return status;
	}

	public void setStatus(String status) {
		this.status = status;
	}
}