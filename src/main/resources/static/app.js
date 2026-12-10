let currentUser = null;
let localLedger = [];
let userFixedDeposits = [];
let userLoans = [];
let adminKey = sessionStorage.getItem('lokesh_admin_key') || '';
let cachedAdminUsers = [];
let cachedPendingFds = [];
let cachedPendingLoans = [];
let inspectedUserId = null;
let isCardMasked = true;
let autoRefreshSeconds = 30;

function blurActiveInput() {
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.location.search === '?') {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  applyTheme(localStorage.getItem('lokesh_theme') || 'dark');

  document.addEventListener('touchstart', (e) => {
    if (!e.target.closest('input, select, textarea, button')) {
      blurActiveInput();
    }
  }, { passive: true });

  bindForm('register-form', handleRegister);
  bindForm('login-form', handleLogin);
  bindForm('deposit-form', handleDeposit);
  bindForm('withdraw-form', handleWithdraw);
  bindForm('transfer-form', handleTransfer);
  bindForm('fd-form', handleCreateFd);
  bindForm('loan-form', handleApplyLoan);
  bindForm('change-pin-form', handleChangePin);
  bindForm('freeze-form', handleFreezeAccount);
  bindForm('contact-form', handleContactSubmit);
  bindForm('admin-edit-form', handleSaveEditedCustomer);

  calculateEMI();
  previewLoanApplicationEmi();
  checkApiHealth();
  startAutoRefreshLoop();

  const savedUser = sessionStorage.getItem('lokesh_banking_user');
  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      localLedger = JSON.parse(sessionStorage.getItem('lokesh_banking_ledger') || '[]');
      userFixedDeposits = JSON.parse(sessionStorage.getItem('lokesh_banking_fds') || '[]');
      userLoans = JSON.parse(sessionStorage.getItem('lokesh_banking_loans') || '[]');
      renderDashboard();
      renderFixedDeposits();
      renderLoans();
      switchView('dashboard-view');
      syncCustomerSession(true);
    } catch (e) {
      sessionStorage.removeItem('lokesh_banking_user');
    }
  }
});

// 30-Second Auto-Refresh Engine
function startAutoRefreshLoop() {
  setInterval(async () => {
    autoRefreshSeconds--;
    const badge = document.getElementById('auto-refresh-badge');
    if (badge) badge.textContent = `Auto-Sync: ${autoRefreshSeconds}s`;

    if (autoRefreshSeconds <= 0) {
      autoRefreshSeconds = 30;
      const isTyping = document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
      if (isTyping) return;

      const adminVisible = document.getElementById('admin-view')?.style.display !== 'none';
      if (adminVisible && adminKey) {
        await refreshAdminUsers();
        if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
      } else if (currentUser) {
        await syncCustomerSession(true);
      }
    }
  }, 1000);
}

function bindForm(id, handler) {
  const form = document.getElementById(id);
  if (form) form.addEventListener('submit', handler);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('lokesh_theme', theme);
  const btn = document.getElementById('theme-toggle-btn');
  if (btn) btn.textContent = theme === 'light' ? 'Switch to Sovereign Dark' : 'Switch to Daylight Ivory';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

async function checkApiHealth() {
  const badge = document.getElementById('api-status-badge');
  if (!badge) return;
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      badge.textContent = 'Core Engine: Online (Cloud DB)';
      badge.className = 'status-badge online';
    } else {
      throw new Error('Health check failed');
    }
  } catch (err) {
    badge.textContent = 'Core Engine: Waking Up...';
    badge.className = 'status-badge offline';
    setTimeout(checkApiHealth, 4000);
  }
}

function switchView(viewId) {
  blurActiveInput();

  if (['dashboard-view', 'loans-view', 'wealth-view', 'security-view'].includes(viewId) && !currentUser) {
    showToast('Please sign in or open an account first.', 'info');
    viewId = 'auth-view';
  }

  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.style.display = 'none';
  });
  const target = document.getElementById(viewId);
  if (target) target.style.display = 'block';

  document.querySelectorAll('.nav-item, .mobile-nav button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
}

function showToast(message, type = 'info') {
  const banner = document.getElementById('toast-banner');
  if (!banner) return;
  banner.textContent = message;
  banner.className = `toast ${type}`;
  banner.style.display = 'block';

  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    banner.style.display = 'none';
  }, 7000);
}

function showDebitReminder(amount, reason, refId, remainingBalance) {
  const box = document.getElementById('debit-reminder-card');
  const title = document.getElementById('debit-reminder-title');
  const msg = document.getElementById('debit-reminder-msg');
  if (!box || !msg) return;

  const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  title.textContent = `Debit Alert: ${formatINR(amount)} Deducted`;
  msg.textContent = `${reason} (Ref: ${refId || 'TXN'}) at ${timeStr}. Available Balance: ${formatINR(remainingBalance)}.`;
  box.style.display = 'flex';
}

function dismissDebitReminder() {
  const box = document.getElementById('debit-reminder-card');
  if (box) box.style.display = 'none';
}

function formatINR(amount) {
  const num = Number(amount || 0);
  return '\u20B9' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function normalizeUserPayload(data, fallbackName = '', fallbackEmail = '') {
  const userObj = data.user || data;
  const accountObj = data.account || (Array.isArray(data.accounts) ? data.accounts[0] : null) || data;
  return {
    id: userObj.id || data.userId || '\u2014',
    fullName: userObj.fullName || userObj.name || fallbackName || 'Customer',
    email: userObj.email || fallbackEmail || '',
    accountNumber: accountObj.accountNumber || '\u2014',
    accountType: accountObj.accountType || 'SAVINGS',
    status: accountObj.status || 'ACTIVE',
    virtualCardEnabled: accountObj.virtualCardEnabled !== false,
    cardNumber: accountObj.cardNumber || '4532000000000000',
    cardExpiry: accountObj.cardExpiry || '12/30',
    cardCvv: accountObj.cardCvv || '842',
    balance: accountObj.balance !== undefined ? Number(accountObj.balance) : 0,
    ifsc: 'LOKB0001024',
    transactions: Array.isArray(data.transactions) ? data.transactions : null,
    fixedDeposits: Array.isArray(data.fixedDeposits) ? data.fixedDeposits : null,
    loans: Array.isArray(data.loans) ? data.loans : null
  };
}

async function parseResponse(res) {
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch (e) {
    json = { message: text };
  }
  if (!res.ok) {
    const errMsg =
      (json && (json.message || json.error || json.details)) ||
      `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return json;
}

// Register & Login
async function handleRegister(event) {
  if (event) event.preventDefault();
  blurActiveInput();

  const btn = document.getElementById('register-btn');
  btn.disabled = true;
  btn.textContent = 'Creating Account...';

  const fullName = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const accountType = document.getElementById('reg-account-type').value;
  const password = document.getElementById('reg-password').value;
  const pin = document.getElementById('reg-pin').value.trim();

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, accountType, password, pin })
    });
    const data = await parseResponse(res);
    currentUser = normalizeUserPayload(data, fullName, email);
    localLedger = currentUser.transactions || [];
    userFixedDeposits = currentUser.fixedDeposits || [];
    userLoans = currentUser.loans || [];

    persistSession();
    renderDashboard();
    renderFixedDeposits();
    renderLoans();
    document.getElementById('register-form').reset();
    switchView('dashboard-view');
    showToast(`Welcome ${currentUser.fullName}! Account ${currentUser.accountNumber} created with \u20B910,000 bonus.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Bank Account';
  }
  return false;
}

async function handleLogin(event) {
  if (event) event.preventDefault();
  blurActiveInput();

  const btn = document.getElementById('login-btn');
  btn.disabled = true;
  btn.textContent = 'Signing In...';

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await parseResponse(res);
    currentUser = normalizeUserPayload(data, '', email);
    localLedger = currentUser.transactions || [];
    userFixedDeposits = currentUser.fixedDeposits || [];
    userLoans = currentUser.loans || [];

    persistSession();
    renderDashboard();
    renderFixedDeposits();
    renderLoans();
    document.getElementById('login-form').reset();
    switchView('dashboard-view');
    showToast(`Welcome back, ${currentUser.fullName}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Access Digital Vault';
  }
  return false;
}

async function syncCustomerSession(silent = false) {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/accounts/session/${encodeURIComponent(currentUser.accountNumber)}`);
    const data = await parseResponse(res);
    currentUser = normalizeUserPayload(data, currentUser.fullName, currentUser.email);
    localLedger = currentUser.transactions || localLedger;
    userFixedDeposits = currentUser.fixedDeposits || userFixedDeposits;
    userLoans = currentUser.loans || userLoans;
    persistSession();
    renderDashboard();
    renderFixedDeposits();
    renderLoans();
    if (!silent) showToast('Account synced with Cloud DB.', 'success');
  } catch (err) {
    if (!silent) showToast(err.message, 'error');
  }
}

// ==========================================
// QUICK AMOUNTS & WORKING OTP FLOW
// ==========================================
function setQuickAmount(inputId, value) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.value = value;
  if (inputId === 'withdraw-amount') toggleHighValueOtp('withdraw');
  if (inputId === 'transfer-amount') toggleHighValueOtp('transfer');
}

function toggleHighValueOtp(kind) {
  const amt = parseFloat(document.getElementById(`${kind}-amount`)?.value || '0');
  const box = document.getElementById(`${kind}-otp-box`);
  if (!box) return;
  const threshold = kind === 'withdraw' ? 25000 : 50000;
  box.style.display = amt > threshold ? 'block' : 'none';
}

async function requestOtp(kind) {
  blurActiveInput();
  if (!currentUser) {
    showToast('Please sign in first.', 'error');
    return;
  }

  const mobileInput = document.getElementById(`${kind}-mobile`);
  const sendBtn = document.getElementById(`${kind}-send-otp-btn`);
  const displayBox = document.getElementById(`${kind}-otp-display`);
  const mobile = (mobileInput?.value || '').replace(/\D/g, '');

  if (!/^\d{10}$/.test(mobile)) {
    showToast('Enter a valid 10-digit mobile number first.', 'error');
    if (mobileInput) mobileInput.focus();
    return;
  }

  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';
  }

  try {
    const res = await fetch('/api/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        mobileNumber: mobile,
        purpose: kind === 'withdraw' ? 'WITHDRAW' : 'TRANSFER'
      })
    });
    const data = await parseResponse(res);
    const code = data.otp || data.demoOtp;

    if (displayBox && code) {
      displayBox.innerHTML = `
        <span>SMS OTP to +91-${mobile}: <strong class="mono" style="font-size:1rem;">${code}</strong></span>
        <button type="button" class="btn btn-primary btn-sm" onclick="autoFillOtp('${kind}', '${code}')">Auto-Fill OTP</button>
      `;
      displayBox.style.display = 'flex';
    }
    showToast(`OTP ${code} sent to +91-${mobile}. Valid for 5 minutes.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Resend OTP';
    }
  }
}

function autoFillOtp(kind, code) {
  const otpInput = document.getElementById(`${kind}-otp`);
  if (otpInput) {
    otpInput.value = code;
    showToast('6-digit OTP filled automatically.', 'info');
  }
}

// Deposit
async function handleDeposit(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const amount = parseFloat(document.getElementById('deposit-amount').value);
  const source = document.getElementById('deposit-source').value;
  const remarks = document.getElementById('deposit-remarks').value.trim();

  try {
    const res = await fetch('/api/transactions/deposit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountNumber: currentUser.accountNumber, amount, source, remarks })
    });
    const data = await parseResponse(res);
    if (data.updatedBalance !== undefined) currentUser.balance = Number(data.updatedBalance);
    if (data.transaction) localLedger.unshift(data.transaction);

    persistSession();
    renderDashboard();
    document.getElementById('deposit-amount').value = '';
    document.getElementById('deposit-remarks').value = '';
    showToast(`Deposited ${formatINR(amount)} via ${source}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

// Withdraw (with OTP if > 25,000)
async function handleWithdraw(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const amount = parseFloat(document.getElementById('withdraw-amount').value);
  const purpose = document.getElementById('withdraw-purpose').value;
  const pin = document.getElementById('withdraw-pin').value.trim();
  const mobileNumber = (document.getElementById('withdraw-mobile')?.value || '').replace(/\D/g, '');
  const otp = (document.getElementById('withdraw-otp')?.value || '').replace(/\D/g, '');

  if (amount > 25000 && (!/^\d{10}$/.test(mobileNumber) || !/^\d{6}$/.test(otp))) {
    document.getElementById('withdraw-otp-box').style.display = 'block';
    showToast('Withdrawals above \u20B925,000 require Mobile Number + 6-digit OTP verification.', 'error');
    return false;
  }

  try {
    const res = await fetch('/api/transactions/withdraw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        amount,
        pin,
        purpose,
        mobileNumber,
        otp
      })
    });
    const data = await parseResponse(res);
    if (data.updatedBalance !== undefined) currentUser.balance = Number(data.updatedBalance);
    if (data.transaction) localLedger.unshift(data.transaction);

    persistSession();
    renderDashboard();
    document.getElementById('withdraw-form').reset();
    document.getElementById('withdraw-otp-box').style.display = 'none';
    document.getElementById('withdraw-otp-display').style.display = 'none';
    showToast(`Withdrew ${formatINR(amount)} successfully.`, 'success');
    showDebitReminder(amount, purpose, data.transaction?.referenceId, currentUser.balance);
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

// Beneficiary Lookup + Transfer (with OTP if > 50,000)
async function verifyBeneficiary() {
  blurActiveInput();
  const targetAcc = document.getElementById('transfer-to').value.trim();
  const preview = document.getElementById('beneficiary-preview');
  if (!targetAcc) {
    showToast('Enter a beneficiary account number first.', 'info');
    return;
  }

  try {
    const res = await fetch(`/api/accounts/lookup/${encodeURIComponent(targetAcc)}`);
    const data = await parseResponse(res);
    preview.textContent = `Verified Payee: ${data.fullName} (${data.accountType} \u2022 ${data.status})`;
    preview.style.display = 'block';
  } catch (err) {
    preview.style.display = 'none';
    showToast(err.message, 'error');
  }
}

async function handleTransfer(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const targetAccount = document.getElementById('transfer-to').value.trim();
  const amount = parseFloat(document.getElementById('transfer-amount').value);
  const remarks = document.getElementById('transfer-remarks').value.trim();
  const pin = document.getElementById('transfer-pin').value.trim();
  const mobileNumber = (document.getElementById('transfer-mobile')?.value || '').replace(/\D/g, '');
  const otp = (document.getElementById('transfer-otp')?.value || '').replace(/\D/g, '');

  if (amount > 50000 && (!/^\d{10}$/.test(mobileNumber) || !/^\d{6}$/.test(otp))) {
    document.getElementById('transfer-otp-box').style.display = 'block';
    showToast('Transfers above \u20B950,000 require Mobile Number + 6-digit OTP verification.', 'error');
    return false;
  }

  try {
    const res = await fetch('/api/transactions/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceAccount: currentUser.accountNumber,
        targetAccount,
        amount,
        pin,
        remarks,
        mobileNumber,
        otp
      })
    });
    const data = await parseResponse(res);
    if (data.updatedBalance !== undefined) currentUser.balance = Number(data.updatedBalance);
    if (data.transaction) localLedger.unshift(data.transaction);

    persistSession();
    renderDashboard();
    document.getElementById('transfer-form').reset();
    document.getElementById('beneficiary-preview').style.display = 'none';
    document.getElementById('transfer-otp-box').style.display = 'none';
    document.getElementById('transfer-otp-display').style.display = 'none';
    showToast(`Transferred ${formatINR(amount)} to ${targetAccount}.`, 'success');
    showDebitReminder(amount, `NEFT/IMPS Transfer to A/C ${targetAccount}`, data.transaction?.referenceId, currentUser.balance);
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

async function refreshTransactionHistory() {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/transactions/history/${encodeURIComponent(currentUser.accountNumber)}`);
    const data = await parseResponse(res);
    if (Array.isArray(data)) {
      localLedger = data;
      persistSession();
      renderDashboard();
      showToast('Statement synced from PostgreSQL.', 'success');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function exportStatementCSV() {
  if (!currentUser || localLedger.length === 0) {
    showToast('No transactions available to export.', 'info');
    return;
  }
  const rows = [['Reference ID', 'Type', 'Description', 'Status', 'Amount (INR)']];
  localLedger.forEach((tx) => {
    rows.push([
      tx.referenceId || tx.txnId || '',
      tx.type || '',
      `"${String(tx.description || '').replace(/"/g, '""')}"`,
      tx.status || 'SUCCESS',
      tx.amount || 0
    ]);
  });
  const csv = rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `LokeshBanking_Statement_${currentUser.accountNumber}.csv`;
  link.click();
}

// ==========================================
// LOANS & DYNAMIC EMI CALCULATOR
// ==========================================
const LOAN_RATES = {
  HOME_LOAN: 8.5,
  PERSONAL_LOAN: 11.25,
  EDUCATION_LOAN: 7.9,
  VEHICLE_LOAN: 9.15,
  BUSINESS_LOAN: 10.5,
  GOLD_LOAN: 8.25
};

function onLoanTypeChange() {
  previewLoanApplicationEmi();
}

function previewLoanApplicationEmi() {
  const type = document.getElementById('loan-type')?.value || 'PERSONAL_LOAN';
  const rate = LOAN_RATES[type] || 11.25;
  const P = parseFloat(document.getElementById('loan-principal')?.value || '0');
  const N = parseInt(document.getElementById('loan-tenure')?.value || '12', 10);
  const el = document.getElementById('loan-app-emi-preview');
  if (!el || P <= 0 || N <= 0) return;

  const r = rate / 12 / 100;
  const emi = (P * r * Math.pow(1 + r, N)) / (Math.pow(1 + r, N) - 1);
  el.textContent = `Estimated Monthly EMI: ${formatINR(emi)} @ ${rate.toFixed(2)}% p.a.`;
}

async function handleApplyLoan(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const payload = {
    accountNumber: currentUser.accountNumber,
    loanType: document.getElementById('loan-type').value,
    mobileNumber: document.getElementById('loan-mobile').value.replace(/\D/g, ''),
    panNumber: document.getElementById('loan-pan').value.trim().toUpperCase(),
    employmentType: document.getElementById('loan-employment').value,
    monthlyIncome: parseFloat(document.getElementById('loan-income').value),
    principalAmount: parseFloat(document.getElementById('loan-principal').value),
    tenureMonths: parseInt(document.getElementById('loan-tenure').value, 10),
    purposeCollateral: document.getElementById('loan-purpose').value.trim(),
    pin: document.getElementById('loan-pin').value.trim()
  };

  try {
    const res = await fetch('/api/loans/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseResponse(res);
    if (data.loan) userLoans.unshift(data.loan);
    persistSession();
    renderLoans();
    document.getElementById('loan-form').reset();
    previewLoanApplicationEmi();
    showToast(data.message || 'Loan application submitted.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

function renderLoans() {
  const tbody = document.getElementById('loans-tbody');
  if (!tbody) return;
  if (!userLoans || userLoans.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center muted">No loan applications submitted yet.</td></tr>';
    return;
  }
  tbody.innerHTML = userLoans.map((ln) => {
    const st = (ln.status || 'PENDING_APPROVAL').toUpperCase();
    const badgeClass = st === 'APPROVED' ? 'badge-credit' : (st === 'REJECTED' ? 'badge-debit' : 'badge-frozen');
    return `
      <tr>
        <td class="mono">${ln.loanNumber}</td>
        <td>${String(ln.loanType || '').replace('_', ' ')}</td>
        <td>${formatINR(ln.principalAmount)}</td>
        <td>${ln.interestRate}% p.a.</td>
        <td>${ln.tenureMonths} Months</td>
        <td><strong>${formatINR(ln.monthlyEmi)}</strong></td>
        <td><span class="badge ${badgeClass}">${st}</span></td>
      </tr>
    `;
  }).join('');
}

function syncEmiInputs(source) {
  const amtSlider = document.getElementById('emi-amount-slider');
  const amtNum = document.getElementById('emi-amount');
  const rateSlider = document.getElementById('emi-rate-slider');
  const rateNum = document.getElementById('emi-rate');
  const monSlider = document.getElementById('emi-months-slider');
  const monNum = document.getElementById('emi-months');

  if (source === 'slider') {
    amtNum.value = amtSlider.value;
    rateNum.value = rateSlider.value;
    monNum.value = monSlider.value;
  } else {
    amtSlider.value = Math.min(5000000, Math.max(10000, Number(amtNum.value || 10000)));
    rateSlider.value = Math.min(24, Math.max(1, Number(rateNum.value || 1)));
    monSlider.value = Math.min(360, Math.max(6, Number(monNum.value || 6)));
  }

  document.getElementById('emi-amount-tag').textContent = formatINR(amtNum.value);
  document.getElementById('emi-rate-tag').textContent = `${Number(rateNum.value || 0).toFixed(1)}%`;
  document.getElementById('emi-months-tag').textContent = `${monNum.value} Months`;

  calculateEMI();
}

function calculateEMI() {
  const P = parseFloat(document.getElementById('emi-amount')?.value || '0');
  const annualRate = parseFloat(document.getElementById('emi-rate')?.value || '0');
  const N = parseInt(document.getElementById('emi-months')?.value || '1', 10);
  if (P <= 0 || N <= 0) return;

  const r = annualRate / 12 / 100;
  const emi = r === 0 ? P / N : (P * r * Math.pow(1 + r, N)) / (Math.pow(1 + r, N) - 1);
  const totalPayment = emi * N;
  const totalInterest = totalPayment - P;

  const emiEl = document.getElementById('emi-monthly-val');
  const intEl = document.getElementById('emi-interest-val');
  const totEl = document.getElementById('emi-total-val');
  if (emiEl) emiEl.textContent = formatINR(emi);
  if (intEl) intEl.textContent = formatINR(Math.max(0, totalInterest));
  if (totEl) totEl.textContent = formatINR(Math.max(0, totalPayment));
}

// ==========================================
// FIXED DEPOSITS
// ==========================================
function previewFdMaturity() {
  const p = parseFloat(document.getElementById('fd-principal').value || '0');
  const m = parseInt(document.getElementById('fd-tenure').value || '12', 10);
  const maturity = p + (p * 7.25 * (m / 12)) / 100;
  const el = document.getElementById('fd-maturity-preview');
  if (el) el.textContent = `Estimated Maturity Value: ${formatINR(maturity)}`;
}

async function handleCreateFd(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const principal = parseFloat(document.getElementById('fd-principal').value);
  const tenureMonths = parseInt(document.getElementById('fd-tenure').value, 10);
  const pin = document.getElementById('fd-pin').value.trim();

  try {
    const res = await fetch('/api/fd/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        principal,
        tenureMonths,
        pin
      })
    });
    const data = await parseResponse(res);
    if (data.updatedBalance !== undefined) currentUser.balance = Number(data.updatedBalance);
    if (data.fixedDeposit) userFixedDeposits.unshift(data.fixedDeposit);
    if (data.transaction) localLedger.unshift(data.transaction);

    persistSession();
    renderDashboard();
    renderFixedDeposits();
    document.getElementById('fd-pin').value = '';
    showToast(`Fixed Deposit request submitted (${data.fixedDeposit?.fdNumber}). Awaiting Admin approval.`, 'success');
    showDebitReminder(principal, `Fixed Deposit Request (${data.fixedDeposit?.fdNumber})`, data.transaction?.referenceId, currentUser.balance);
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

function renderFixedDeposits() {
  const tbody = document.getElementById('fd-tbody');
  if (!tbody) return;
  if (!userFixedDeposits || userFixedDeposits.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center muted">No Fixed Deposits booked yet.</td></tr>';
    return;
  }
  tbody.innerHTML = userFixedDeposits.map((fd) => {
    const st = (fd.status || 'PENDING_APPROVAL').toUpperCase();
    const badgeClass = st === 'ACTIVE' ? 'badge-credit' : (st === 'REJECTED' ? 'badge-debit' : 'badge-frozen');
    return `
      <tr>
        <td class="mono">${fd.fdNumber}</td>
        <td>${formatINR(fd.principalAmount)}</td>
        <td>${fd.tenureMonths} Months</td>
        <td><span class="badge ${badgeClass}">${st}</span></td>
        <td>${fd.maturityDate}</td>
        <td class="text-right text-green"><strong>${formatINR(fd.maturityAmount)}</strong></td>
      </tr>
    `;
  }).join('');
}

// ==========================================
// SECURITY & CONTACT SUPPORT
// ==========================================
async function handleChangePin(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const enteredAccount = document.getElementById('pin-account-number').value.trim();
  const password = document.getElementById('pin-current-password').value;
  const newPin = document.getElementById('pin-new-val').value.trim();

  try {
    const res = await fetch('/api/auth/change-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loggedInAccount: currentUser.accountNumber,
        enteredAccount,
        password,
        newPin
      })
    });
    const data = await parseResponse(res);
    document.getElementById('change-pin-form').reset();
    showToast(data.message || '4-digit PIN updated.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

async function handleFreezeAccount(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  if (!currentUser) return false;

  const pin = document.getElementById('freeze-pin').value.trim();
  try {
    const res = await fetch('/api/accounts/freeze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountNumber: currentUser.accountNumber, pin })
    });
    const data = await parseResponse(res);
    currentUser.status = 'FROZEN';
    persistSession();
    renderDashboard();
    document.getElementById('freeze-pin').value = '';
    showToast(data.message, 'error');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

function handleContactSubmit(event) {
  if (event) event.preventDefault();
  blurActiveInput();
  const name = document.getElementById('contact-name').value.trim();
  const topic = document.getElementById('contact-topic').value;
  const ticketId = 'SUP' + Math.floor(100000 + Math.random() * 900000);
  document.getElementById('contact-form').reset();
  showToast(`Thank you ${name}! Support Ticket #${ticketId} (${topic}) logged. Our concierge will call you within 15 minutes.`, 'success');
  return false;
}

// ==========================================
// DASHBOARD & VIRTUAL CARD RENDERING
// ==========================================
function toggleMaskCard() {
  if (!currentUser) return;
  if (!currentUser.virtualCardEnabled) {
    showToast('Virtual Card access is disabled by Admin.', 'error');
    return;
  }
  isCardMasked = !isCardMasked;
  renderDashboard();
}

function copyAccountNumber() {
  if (!currentUser) return;
  navigator.clipboard.writeText(currentUser.accountNumber);
  showToast(`Copied Account Number: ${currentUser.accountNumber}`, 'success');
}

function renderDashboard() {
  if (!currentUser) return;

  const isFrozen = (currentUser.status || 'ACTIVE').toUpperCase() === 'FROZEN';
  const cardEnabled = currentUser.virtualCardEnabled !== false;

  document.getElementById('dash-welcome').textContent = `Welcome, ${currentUser.fullName}`;
  document.getElementById('dash-account-meta').textContent =
    `Account No: ${currentUser.accountNumber} | IFSC: ${currentUser.ifsc}`;
  document.getElementById('dash-balance').textContent = formatINR(currentUser.balance);
  document.getElementById('dash-acc-type').textContent = currentUser.accountType || 'SAVINGS';
  document.getElementById('dash-card-access').textContent = cardEnabled ? 'ENABLED' : 'REVOKED BY ADMIN';

  document.getElementById('vc-holder-name').textContent = (currentUser.fullName || 'CUSTOMER').toUpperCase();

  const cardBox = document.getElementById('virtual-card-box');
  const rawCard = String(currentUser.cardNumber || '4532000000000000').padEnd(16, '0');
  const formattedCard = rawCard.replace(/(.{4})/g, '$1 ').trim();

  if (!cardEnabled) {
    cardBox.classList.add('card-revoked');
    document.getElementById('vc-acc-display').textContent = 'CARD ACCESS REVOKED';
    document.getElementById('vc-expiry-display').textContent = '--/--';
    document.getElementById('vc-cvv-display').textContent = '---';
    document.getElementById('vc-toggle-btn').style.display = 'none';
  } else {
    cardBox.classList.remove('card-revoked');
    document.getElementById('vc-toggle-btn').style.display = 'inline-flex';
    document.getElementById('vc-toggle-btn').textContent = isCardMasked ? 'Show Details' : 'Hide Details';
    document.getElementById('vc-acc-display').textContent = isCardMasked
      ? `${rawCard.slice(0, 4)} \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ${rawCard.slice(-4)}`
      : formattedCard;
    document.getElementById('vc-expiry-display').textContent = isCardMasked ? '\u2022\u2022/\u2022\u2022' : currentUser.cardExpiry;
    document.getElementById('vc-cvv-display').textContent = isCardMasked ? '\u2022\u2022\u2022' : currentUser.cardCvv;
  }

  const vcBadge = document.getElementById('vc-status-badge');
  vcBadge.textContent = isFrozen ? 'FROZEN' : (cardEnabled ? 'ACTIVE' : 'DISABLED');
  vcBadge.className = `badge ${isFrozen || !cardEnabled ? 'badge-frozen' : 'badge-credit'}`;

  document.getElementById('frozen-warning-banner').style.display = isFrozen ? 'block' : 'none';
  document.querySelectorAll('.op-btn').forEach((btn) => {
    btn.disabled = isFrozen;
  });

  const secStatus = document.getElementById('sec-status-text');
  if (secStatus) {
    secStatus.textContent = isFrozen ? 'FROZEN (Locked — Contact Admin to Unfreeze)' : 'ACTIVE';
    secStatus.className = isFrozen ? 'text-red' : 'text-green';
  }
  const freezeBtn = document.getElementById('freeze-btn');
  if (freezeBtn) {
    freezeBtn.textContent = isFrozen ? 'Account Frozen (Admin Unfreeze Required)' : 'Freeze My Account';
  }

  let inflow = 0;
  let outflow = 0;
  localLedger.forEach((tx) => {
    const type = String(tx.type || '').toUpperCase();
    const amt = Number(tx.amount || 0);
    if (type.includes('DEPOSIT') || type.includes('CREDIT')) inflow += amt;
    else outflow += amt;
  });
  const total = inflow + outflow;
  const creditPct = total > 0 ? Math.round((inflow / total) * 100) : 100;
  document.getElementById('bar-credit').style.width = creditPct + '%';
  document.getElementById('bar-debit').style.width = (100 - creditPct) + '%';
  document.getElementById('analytics-inflow').textContent = formatINR(inflow);
  document.getElementById('analytics-outflow').textContent = formatINR(outflow);
  document.getElementById('analytics-count').textContent = `${localLedger.length} total ledger transactions`;

  renderStatementTable();
}

function renderStatementTable() {
  const tbody = document.getElementById('statement-tbody');
  const filter = document.getElementById('tx-filter-type')?.value || 'ALL';

  const filtered = localLedger.filter((tx) => {
    const t = String(tx.type || '').toUpperCase();
    const isCredit = t.includes('DEPOSIT') || t.includes('CREDIT');
    if (filter === 'CREDIT') return isCredit;
    if (filter === 'DEBIT') return !isCredit;
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center muted">No matching transactions found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((tx) => {
    const ref = tx.referenceId || tx.txnId || tx.id || '\u2014';
    const rawType = String(tx.type || 'TXN').toUpperCase();
    const isCredit = rawType.includes('DEPOSIT') || rawType.includes('CREDIT');
    const desc = tx.description || rawType;
    const status = tx.status || 'SUCCESS';
    const amt = Number(tx.amount || 0);

    return `
      <tr>
        <td class="mono">${ref}</td>
        <td><span class="badge ${isCredit ? 'badge-credit' : 'badge-debit'}">${rawType}</span></td>
        <td>${desc}</td>
        <td>${status}</td>
        <td class="text-right ${isCredit ? 'text-green' : 'text-red'}">
          ${isCredit ? '+' : '-'}${formatINR(amt)}
        </td>
      </tr>
    `;
  }).join('');
}

function persistSession() {
  sessionStorage.setItem('lokesh_banking_user', JSON.stringify(currentUser));
  sessionStorage.setItem('lokesh_banking_ledger', JSON.stringify(localLedger));
  sessionStorage.setItem('lokesh_banking_fds', JSON.stringify(userFixedDeposits));
  sessionStorage.setItem('lokesh_banking_loans', JSON.stringify(userLoans));
}

function logoutUser() {
  blurActiveInput();
  dismissDebitReminder();
  currentUser = null;
  localLedger = [];
  userFixedDeposits = [];
  userLoans = [];
  sessionStorage.removeItem('lokesh_banking_user');
  sessionStorage.removeItem('lokesh_banking_ledger');
  sessionStorage.removeItem('lokesh_banking_fds');
  sessionStorage.removeItem('lokesh_banking_loans');
  document.getElementById('frozen-warning-banner').style.display = 'none';
  switchView('auth-view');
  showToast('Signed out safely.', 'info');
}

// ==========================================
// ADMIN CONTROL CENTER + 360° CUSTOMER INSPECTOR
// ==========================================
async function openAdminDirectory() {
  blurActiveInput();
  if (!adminKey) {
    const entered = prompt('Enter Lokesh Banking Admin Secret Key:');
    if (!entered || !entered.trim()) return;
    adminKey = entered.trim();
  }

  const ok = await refreshAdminUsers();
  if (ok) {
    sessionStorage.setItem('lokesh_admin_key', adminKey);
    switchView('admin-view');
  } else {
    adminKey = '';
    sessionStorage.removeItem('lokesh_admin_key');
  }
}

async function refreshAdminUsers() {
  try {
    const res = await fetch('/api/admin/users', {
      method: 'GET',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    cachedAdminUsers = Array.isArray(data) ? data : data.users || [];
    cachedPendingFds = Array.isArray(data.pendingFds) ? data.pendingFds : [];
    cachedPendingLoans = Array.isArray(data.pendingLoans) ? data.pendingLoans : [];
    renderAdminTable(cachedAdminUsers, data.totalTransactions);
    renderAdminPendingFds(cachedPendingFds);
    renderAdminPendingLoans(cachedPendingLoans);
    return true;
  } catch (err) {
    showToast(err.message || 'Unauthorized Admin Key.', 'error');
    return false;
  }
}

async function inspectCustomer360(userId, silent = false) {
  inspectedUserId = userId;
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/full-details`, {
      method: 'GET',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    const u = data.user || {};
    const acc = data.account || {};
    const fds = data.fixedDeposits || [];
    const loans = data.loans || [];
    const txs = data.transactions || [];

    const card = document.getElementById('admin-inspector-card');
    card.style.display = 'block';
    document.getElementById('insp-title').textContent = `Customer 360\u00B0 Profile: ${u.fullName} (ID: ${u.id})`;
    document.getElementById('insp-subtitle').textContent = `Email: ${u.email} | A/C: ${acc.accountNumber || 'N/A'} | Card: ${acc.cardNumber || 'N/A'}`;

    const isFrozen = (acc.status || 'ACTIVE').toUpperCase() === 'FROZEN';
    const cardEnabled = acc.virtualCardEnabled !== false;
    const safeName = String(u.fullName || '').replace(/'/g, "\\'");

    document.getElementById('insp-quick-actions').innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" onclick="openEditCustomerModal(${u.id})">Edit Details</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="adminToggleAccount('${acc.accountNumber}')">${isFrozen ? 'Unfreeze Account' : 'Freeze Account'}</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="adminToggleCardAccess('${acc.accountNumber}')">${cardEnabled ? 'Revoke Card' : 'Grant Card'}</button>
      <button type="button" class="btn btn-danger btn-sm" onclick="adminDeleteUser(${u.id}, '${safeName}')">Delete User</button>
      <button type="button" class="btn btn-dark btn-sm" onclick="closeInspector()">Close</button>
    `;

    document.getElementById('insp-summary-cards').innerHTML = `
      <div class="card" style="background:var(--surface-2);padding:14px;">
        <span class="stat-label">Balance &amp; Type</span>
        <div class="text-green" style="font-size:1.3rem;font-weight:700;margin-top:4px;">${formatINR(acc.balance)}</div>
        <small class="muted">${acc.accountType || 'SAVINGS'} &bull; Status: ${acc.status || 'ACTIVE'}</small>
      </div>
      <div class="card" style="background:var(--surface-2);padding:14px;">
        <span class="stat-label">Virtual Card Details</span>
        <div class="mono" style="font-size:0.95rem;font-weight:700;margin-top:6px;">${acc.cardNumber || 'N/A'}</div>
        <small class="muted">Exp: ${acc.cardExpiry || '12/30'} &bull; Access: ${cardEnabled ? 'ENABLED' : 'REVOKED'}</small>
      </div>
      <div class="card" style="background:var(--surface-2);padding:14px;">
        <span class="stat-label">Portfolio Summary</span>
        <div style="font-size:0.95rem;font-weight:700;margin-top:6px;">${loans.length} Loans &bull; ${fds.length} FDs &bull; ${txs.length} Txns</div>
        <small class="muted">Live PostgreSQL Snapshot</small>
      </div>
    `;

    const loansTbody = document.getElementById('insp-loans-tbody');
    loansTbody.innerHTML = loans.length === 0
      ? '<tr><td colspan="7" class="text-center muted">No loans</td></tr>'
      : loans.map((ln) => {
          const st = (ln.status || '').toUpperCase();
          return `
            <tr>
              <td class="mono">${ln.loanNumber}</td>
              <td>${String(ln.loanType || '').replace('_', ' ')}</td>
              <td>${ln.mobileNumber}<br/><small class="muted">${ln.panNumber}</small></td>
              <td>${formatINR(ln.principalAmount)}</td>
              <td>${formatINR(ln.monthlyEmi)}</td>
              <td><span class="badge ${st === 'APPROVED' ? 'badge-credit' : (st === 'REJECTED' ? 'badge-debit' : 'badge-frozen')}">${st}</span></td>
              <td>
                ${st === 'PENDING_APPROVAL' ? `
                  <button type="button" class="btn btn-primary btn-sm" onclick="adminApproveLoan('${ln.loanNumber}')">Approve</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="adminRejectLoan('${ln.loanNumber}')">Reject</button>
                ` : '\u2014'}
              </td>
            </tr>
          `;
        }).join('');

    const fdsTbody = document.getElementById('insp-fds-tbody');
    fdsTbody.innerHTML = fds.length === 0
      ? '<tr><td colspan="5" class="text-center muted">No Fixed Deposits</td></tr>'
      : fds.map((fd) => {
          const st = (fd.status || '').toUpperCase();
          return `
            <tr>
              <td class="mono">${fd.fdNumber}</td>
              <td>${formatINR(fd.principalAmount)}</td>
              <td>${formatINR(fd.maturityAmount)}</td>
              <td><span class="badge ${st === 'ACTIVE' ? 'badge-credit' : (st === 'REJECTED' ? 'badge-debit' : 'badge-frozen')}">${st}</span></td>
              <td>
                ${st === 'PENDING_APPROVAL' ? `
                  <button type="button" class="btn btn-primary btn-sm" onclick="adminApproveFd('${fd.fdNumber}')">Approve</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="adminRejectFd('${fd.fdNumber}')">Reject</button>
                ` : '\u2014'}
              </td>
            </tr>
          `;
        }).join('');

    const txsTbody = document.getElementById('insp-txs-tbody');
    txsTbody.innerHTML = txs.length === 0
      ? '<tr><td colspan="5" class="text-center muted">No transactions</td></tr>'
      : txs.map((tx) => {
          const isCredit = String(tx.type || '').toUpperCase().includes('DEPOSIT');
          return `
            <tr>
              <td class="mono">${tx.referenceId}</td>
              <td><span class="badge ${isCredit ? 'badge-credit' : 'badge-debit'}">${tx.type}</span></td>
              <td>${tx.description}</td>
              <td>${tx.status}</td>
              <td class="text-right ${isCredit ? 'text-green' : 'text-red'}">${isCredit ? '+' : '-'}${formatINR(tx.amount)}</td>
            </tr>
          `;
        }).join('');

    if (!silent) card.scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function closeInspector() {
  inspectedUserId = null;
  const card = document.getElementById('admin-inspector-card');
  if (card) card.style.display = 'none';
}

function renderAdminPendingFds(fds) {
  const tbody = document.getElementById('admin-fd-tbody');
  if (!tbody) return;
  if (!fds || fds.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center muted">No pending Fixed Deposit requests.</td></tr>';
    return;
  }
  tbody.innerHTML = fds.map((fd) => `
    <tr>
      <td class="mono">${fd.fdNumber}</td>
      <td class="mono">${fd.accountNumber}</td>
      <td>${formatINR(fd.principalAmount)}</td>
      <td>${fd.tenureMonths} Months</td>
      <td class="text-green"><strong>${formatINR(fd.maturityAmount)}</strong></td>
      <td><span class="badge badge-frozen">${fd.status}</span></td>
      <td class="text-right" style="display:flex;gap:6px;justify-content:flex-end;">
        <button type="button" class="btn btn-primary btn-sm" onclick="adminApproveFd('${fd.fdNumber}')">Approve</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="adminRejectFd('${fd.fdNumber}')">Reject</button>
      </td>
    </tr>
  `).join('');
}

function renderAdminPendingLoans(loans) {
  const tbody = document.getElementById('admin-loans-tbody');
  if (!tbody) return;
  if (!loans || loans.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center muted">No pending loan applications.</td></tr>';
    return;
  }
  tbody.innerHTML = loans.map((ln) => `
    <tr>
      <td class="mono">${ln.loanNumber}</td>
      <td><strong>${ln.applicantName}</strong><br/><small class="muted">Mob: ${ln.mobileNumber}</small></td>
      <td>${String(ln.loanType || '').replace('_', ' ')}</td>
      <td>${formatINR(ln.principalAmount)}</td>
      <td><strong>${formatINR(ln.monthlyEmi)}</strong></td>
      <td>${formatINR(ln.monthlyIncome)}/mo<br/><small class="mono muted">PAN: ${ln.panNumber}</small></td>
      <td class="text-right" style="display:flex;gap:6px;justify-content:flex-end;">
        <button type="button" class="btn btn-primary btn-sm" onclick="adminApproveLoan('${ln.loanNumber}')">Approve &amp; Disburse</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="adminRejectLoan('${ln.loanNumber}')">Reject</button>
      </td>
    </tr>
  `).join('');
}

async function adminApproveFd(fdNumber) {
  try {
    const res = await fetch(`/api/admin/fd/${encodeURIComponent(fdNumber)}/approve`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(data.message || `Fixed Deposit ${fdNumber} approved.`, 'success');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminRejectFd(fdNumber) {
  if (!confirm(`Reject Fixed Deposit ${fdNumber} and refund the principal back to the customer's savings balance?`)) return;
  try {
    const res = await fetch(`/api/admin/fd/${encodeURIComponent(fdNumber)}/reject`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(data.message || `Fixed Deposit ${fdNumber} rejected.`, 'info');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminApproveLoan(loanNumber) {
  try {
    const res = await fetch(`/api/admin/loans/${encodeURIComponent(loanNumber)}/approve`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(data.message || `Loan ${loanNumber} approved.`, 'success');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminRejectLoan(loanNumber) {
  if (!confirm(`Reject loan application ${loanNumber}?`)) return;
  try {
    const res = await fetch(`/api/admin/loans/${encodeURIComponent(loanNumber)}/reject`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(data.message || `Loan ${loanNumber} rejected.`, 'info');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminToggleAccount(accountNumber) {
  try {
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(accountNumber)}/toggle-status`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(`Account ${accountNumber} set to ${data.status}.`, 'info');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminToggleCardAccess(accountNumber) {
  try {
    const res = await fetch(`/api/admin/accounts/${encodeURIComponent(accountNumber)}/toggle-card`, {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    showToast(`Virtual Card for ${accountNumber}: ${data.virtualCardEnabled ? 'ENABLED' : 'REVOKED'}.`, 'info');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openEditCustomerModal(userId) {
  const user = cachedAdminUsers.find((u) => u.id === userId);
  if (!user) return;
  document.getElementById('edit-user-id').value = user.id;
  document.getElementById('edit-full-name').value = user.fullName || '';
  document.getElementById('edit-email').value = user.email || '';
  document.getElementById('edit-account-type').value = user.accountType || 'SAVINGS';
  const modal = document.getElementById('admin-edit-modal');
  modal.style.display = 'block';
  modal.scrollIntoView({ behavior: 'smooth' });
}

function closeEditCustomerModal() {
  document.getElementById('admin-edit-modal').style.display = 'none';
}

async function handleSaveEditedCustomer(event) {
  if (event) event.preventDefault();
  blurActiveInput();

  const userId = document.getElementById('edit-user-id').value;
  const fullName = document.getElementById('edit-full-name').value.trim();
  const email = document.getElementById('edit-email').value.trim();
  const accountType = document.getElementById('edit-account-type').value;

  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Key': adminKey
      },
      body: JSON.stringify({ fullName, email, accountType })
    });
    const data = await parseResponse(res);
    closeEditCustomerModal();
    showToast(data.message || 'Customer updated.', 'success');
    await refreshAdminUsers();
    if (inspectedUserId) await inspectCustomer360(inspectedUserId, true);
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

async function adminDeleteUser(userId, fullName) {
  if (!confirm(`Permanently delete customer "${fullName}" (ID: ${userId}) and all linked accounts, loans, FDs, and transactions from the database?`)) {
    return;
  }
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { 'X-Admin-Key': adminKey }
    });
    const data = await parseResponse(res);
    if (inspectedUserId === userId) closeInspector();
    showToast(data.message || 'Customer deleted.', 'success');
    await refreshAdminUsers();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminTable(users, txCount) {
  const tbody = document.getElementById('admin-users-tbody');
  const summary = document.getElementById('admin-summary');
  const totalDeposits = users.reduce((sum, u) => sum + Number(u.balance || 0), 0);
  const txLabel = txCount !== undefined ? ` | Total Ledger Txns: ${txCount}` : '';

  summary.textContent = `Total Customers: ${users.length} | Total Deposits: ${formatINR(totalDeposits)}${txLabel}`;

  if (users.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center muted">No customer accounts found.</td></tr>';
    return;
  }

  tbody.innerHTML = users.map((u) => {
    const status = (u.status || 'ACTIVE').toUpperCase();
    const isFrozen = status === 'FROZEN';
    const cardEnabled = u.virtualCardEnabled !== false;
    const safeName = String(u.fullName || '').replace(/'/g, "\\'");

    return `
      <tr>
        <td class="mono">${u.id || '\u2014'}</td>
        <td><strong class="user-link" onclick="inspectCustomer360(${u.id})">${u.fullName || '\u2014'}</strong></td>
        <td>${u.email || '\u2014'}</td>
        <td class="mono">${u.accountNumber || '\u2014'}</td>
        <td><span class="badge ${isFrozen ? 'badge-frozen' : 'badge-credit'}">${status}</span></td>
        <td><span class="badge ${cardEnabled ? 'badge-credit' : 'badge-debit'}">${cardEnabled ? 'ENABLED' : 'REVOKED'}</span></td>
        <td class="text-right text-green"><strong>${formatINR(u.balance)}</strong></td>
        <td class="text-right" style="display:flex;gap:5px;justify-content:flex-end;">
          <button type="button" class="btn btn-primary btn-sm" onclick="inspectCustomer360(${u.id})">View 360&deg;</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="openEditCustomerModal(${u.id})">Edit</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="adminToggleAccount('${u.accountNumber}')">
            ${isFrozen ? 'Unfreeze' : 'Freeze'}
          </button>
          <button type="button" class="btn btn-outline btn-sm" onclick="adminToggleCardAccess('${u.accountNumber}')">
            ${cardEnabled ? 'Revoke Card' : 'Grant Card'}
          </button>
          <button type="button" class="btn btn-danger btn-sm" onclick="adminDeleteUser(${u.id}, '${safeName}')">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

function filterAdminTable() {
  const q = document.getElementById('admin-search').value.toLowerCase().trim();
  if (!q) {
    renderAdminTable(cachedAdminUsers);
    return;
  }
  const filtered = cachedAdminUsers.filter((u) =>
    String(u.fullName || '').toLowerCase().includes(q) ||
    String(u.email || '').toLowerCase().includes(q) ||
    String(u.accountNumber || '').toLowerCase().includes(q)
  );
  renderAdminTable(filtered);
}

function lockAdminSession() {
  adminKey = '';
  cachedAdminUsers = [];
  cachedPendingFds = [];
  cachedPendingLoans = [];
  closeInspector();
  sessionStorage.removeItem('lokesh_admin_key');
  switchView(currentUser ? 'dashboard-view' : 'auth-view');
  showToast('Admin session locked.', 'info');
}