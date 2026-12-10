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

	@Column(name = "loan_number", unique = true, length = 16)
	private String loanNumber;

	@Column(name = "account_number", length = 12)
	private String accountNumber;

	@Column(name = "applicant_name", columnDefinition = "varchar(255) default 'Customer'")
	private String applicantName;

	@Column(name = "mobile_number", length = 15, columnDefinition = "varchar(15) default '0000000000'")
	private String mobileNumber;

	@Column(name = "pan_number", length = 12, columnDefinition = "varchar(12) default 'PENDING000'")
	private String panNumber;

	@Column(name = "employment_type", columnDefinition = "varchar(60) default 'SALARIED'")
	private String employmentType;

	@Column(name = "monthly_income", precision = 15, scale = 2, columnDefinition = "numeric(15,2) default 0")
	private BigDecimal monthlyIncome;

	@Column(name = "loan_type")
	private String loanType;

	@Column(name = "principal_amount", precision = 15, scale = 2)
	private BigDecimal principalAmount;

	@Column(name = "interest_rate", precision = 5, scale = 2)
	private BigDecimal interestRate;

	@Column(name = "tenure_months")
	private Integer tenureMonths;

	@Column(name = "monthly_emi", precision = 15, scale = 2)
	private BigDecimal monthlyEmi;

	@Column(name = "purpose_collateral", length = 255)
	private String purposeCollateral;

	@Column(name = "applied_date")
	private LocalDate appliedDate;

	@Column(name = "status", columnDefinition = "varchar(40) default 'PENDING_APPROVAL'")
	private String status = "PENDING_APPROVAL";

	public LoanApplication() {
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

	public String getApplicantName() {
		return applicantName;
	}

	public void setApplicantName(String applicantName) {
		this.applicantName = applicantName;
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

	public String getPurposeCollateral() {
		return purposeCollateral;
	}

	public void setPurposeCollateral(String purposeCollateral) {
		this.purposeCollateral = purposeCollateral;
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