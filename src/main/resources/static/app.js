const STATE = {
  role: null,
  user: null,
  account: null,
  sessionToken: null,
  adminKey: null,
  cardRevealed: false,
  pollTimer: null
};

const THEME_STORAGE_KEY = 'lb_theme';
let toastTimer = null;

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.body.classList.toggle('lb-dark', isDark);

  const icon = document.getElementById('theme-toggle-icon');
  const label = document.getElementById('theme-toggle-label');
  if (icon) {
    icon.className = isDark ? 'bi bi-sun-fill me-1' : 'bi bi-moon-stars-fill me-1';
  }
  if (label) {
    label.textContent = isDark ? 'Light' : 'Dark';
  }
}

function toggleTheme() {
  const nextTheme = document.body.classList.contains('lb-dark') ? 'light' : 'dark';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Ignore storage errors in restricted browser modes
  }
  applyTheme(nextTheme);
  showToast(`Switched to ${nextTheme === 'dark' ? 'Dark' : 'Light'} theme.`, 'info');
}

document.addEventListener('DOMContentLoaded', () => {
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  } catch {
    savedTheme = 'light';
  }
  applyTheme(savedTheme);
});

function showToast(msg, variant = 'info') {
  const el = document.getElementById('toast-banner');
  if (!el) return;
  const bsMap = {
    success: 'alert-success',
    error: 'alert-danger',
    info: 'alert-info',
    warning: 'alert-warning'
  };
  el.className = `alert lb-toast shadow ${bsMap[variant] || 'alert-info'}`;
  el.textContent = msg;
  el.style.display = 'block';

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.style.display = 'none';
  }, 5000);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(amount) {
  const num = Number(amount ?? 0);
  return '₹' + (Number.isFinite(num)
    ? num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00');
}

async function apiRequest(url, options = {}) {
  const normalizedUrl = url.startsWith('/') ? url : `/${url}`;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (STATE.sessionToken) headers['X-Session-Token'] = STATE.sessionToken;
  if (STATE.adminKey) headers['X-Admin-Key'] = STATE.adminKey;

  const res = await fetch(normalizedUrl, { ...options, headers });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

function toggleInputVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  const icon = btn?.querySelector('i');
  if (icon) icon.className = show ? 'bi bi-eye-slash' : 'bi bi-eye';
}

function openAuthModal(role) {
  const title = document.getElementById('authModalTitle');
  const custForm = document.getElementById('customer-login-form');
  const admForm = document.getElementById('admin-login-form');

  if (role === 'ADMIN') {
    title.textContent = 'Admin Console Sign In';
    custForm.classList.add('d-none');
    admForm.classList.remove('d-none');
  } else {
    title.textContent = 'Customer Sign In';
    admForm.classList.add('d-none');
    custForm.classList.remove('d-none');
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('authModal')).show();
}

function switchWorkspace(mode) {
  document.getElementById('view-register').classList.toggle('d-none', mode !== 'REGISTER');
  document.getElementById('view-customer').classList.toggle('d-none', mode !== 'CUSTOMER');
  document.getElementById('view-admin').classList.toggle('d-none', mode !== 'ADMIN');

  const guestNav = document.getElementById('nav-guest-actions');
  const userNav = document.getElementById('nav-user-actions');

  if (mode === 'REGISTER') {
    guestNav.classList.remove('d-none');
    userNav.classList.add('d-none');
    userNav.classList.remove('d-flex');
  } else {
    guestNav.classList.add('d-none');
    userNav.classList.remove('d-none');
    userNav.classList.add('d-flex');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  try {
    const payload = {
      fullName: document.getElementById('reg-fullname').value.trim(),
      email: document.getElementById('reg-email').value.trim(),
      accountType: document.getElementById('reg-account-type').value,
      password: document.getElementById('reg-password').value,
      pin: document.getElementById('reg-pin').value.trim()
    };
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    enterCustomerSession(data);
    e.target.reset();
    showToast('Account created! Welcome to Lokesh Banking.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleCustomerLogin(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('login-email').value.trim(),
        password: document.getElementById('login-password').value
      })
    });
    bootstrap.Modal.getOrCreateInstance(document.getElementById('authModal')).hide();
    enterCustomerSession(data);
    showToast(`Welcome back, ${data.user.fullName}!`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  try {
    const key = document.getElementById('admin-secret-input').value.trim();
    STATE.adminKey = key;
    await apiRequest('/api/admin/verify-key', { method: 'POST' });

    STATE.role = 'ADMIN';
    document.getElementById('nav-user-badge').textContent = 'ADMIN CONSOLE';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('authModal')).hide();
    switchWorkspace('ADMIN');
    await loadAdminDashboard();
    startAutoPolling();
    showToast('Admin Console unlocked.', 'success');
  } catch (err) {
    STATE.adminKey = null;
    showToast(err.message, 'error');
  }
}

function enterCustomerSession(data) {
  STATE.role = 'CUSTOMER';
  STATE.user = data.user;
  STATE.account = data.account;
  STATE.sessionToken = data.sessionToken || STATE.sessionToken;
  STATE.cardRevealed = false;

  document.getElementById('nav-user-badge').textContent = `${data.user.fullName} (${data.account.accountNumber})`;
  switchWorkspace('CUSTOMER');
  renderCustomerDashboard(data);
  startAutoPolling();
}

function renderCustomerDashboard(data) {
  const user = data.user || STATE.user;
  const acc = data.account || STATE.account;
  STATE.user = user;
  STATE.account = acc;

  document.getElementById('cust-balance').textContent = formatInr(acc.balance);
  document.getElementById('cust-name').textContent = user.fullName;
  document.getElementById('cust-acc-no').textContent = acc.accountNumber;
  document.getElementById('cust-acc-type').textContent = acc.accountType;

  const badge = document.getElementById('cust-status-badge');
  const isActive = String(acc.status).toUpperCase() === 'ACTIVE';
  badge.textContent = acc.status;
  badge.className = `badge px-3 py-2 ${isActive ? 'bg-success' : 'bg-danger'}`;

  const cardState = document.getElementById('cust-card-state');
  cardState.textContent = acc.virtualCardEnabled ? 'ENABLED' : 'DISABLED';
  cardState.className = `badge ${acc.virtualCardEnabled ? 'bg-light text-success' : 'bg-danger text-white'}`;

  renderVirtualCardNumbers();
  if (Array.isArray(data.transactions)) {
    renderTransactionsTable(data.transactions);
  }
}

function renderVirtualCardNumbers() {
  const acc = STATE.account;
  if (!acc) return;
  const numEl = document.getElementById('cust-card-number');
  const cvvEl = document.getElementById('cust-card-cvv');
  const expEl = document.getElementById('cust-card-expiry');
  const eyeEl = document.getElementById('cust-card-eye');

  expEl.textContent = acc.cardExpiry || '12/30';
  if (STATE.cardRevealed) {
    const formatted = String(acc.cardNumber || '').replace(/(\d{4})(?=\d)/g, '$1 ');
    numEl.textContent = formatted || 'N/A';
    cvvEl.textContent = acc.cardCvv || '—';
    if (eyeEl) eyeEl.className = 'bi bi-eye-slash';
  } else {
    const last4 = String(acc.cardNumber || '').slice(-4) || '••••';
    numEl.textContent = `•••• •••• •••• ${last4}`;
    cvvEl.textContent = '•••';
    if (eyeEl) eyeEl.className = 'bi bi-eye';
  }
}

function toggleCustomerCardReveal() {
  STATE.cardRevealed = !STATE.cardRevealed;
  renderVirtualCardNumbers();
}

function renderTransactionsTable(transactions = [], tbodyId = 'transactions-tbody') {
  const tbody = document.getElementById(tbodyId);
  const countBadge = document.getElementById('tx-count-badge');
  if (countBadge && tbodyId === 'transactions-tbody') {
    countBadge.textContent = `${transactions.length} Record${transactions.length === 1 ? '' : 's'}`;
  }
  if (!tbody) return;

  if (!Array.isArray(transactions) || transactions.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center text-muted py-4">No transactions recorded yet.</td>
      </tr>`;
    return;
  }

  tbody.innerHTML = transactions.map((tx) => {
    const refId = tx.referenceId ?? tx.refId ?? tx.reference_id ?? tx.id ?? '—';
    const type = String(tx.type ?? tx.txType ?? tx.transactionType ?? 'TXN').toUpperCase();
    const description = tx.description ?? tx.remarks ?? tx.narration ?? '—';
    const status = tx.status ?? 'SUCCESS';
    const dateVal = tx.createdAt ?? tx.timestamp ?? tx.date ?? '';
    const isCredit = type === 'DEPOSIT';

    return `
      <tr>
        <td class="font-monospace small fw-semibold text-dark">${escapeHtml(refId)}</td>
        <td>
          <span class="badge ${isCredit ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-dark'}">
            ${escapeHtml(type)}
          </span>
        </td>
        <td>${escapeHtml(description)}</td>
        <td class="fw-bold ${isCredit ? 'text-success' : 'text-dark'}">${isCredit ? '+' : '-'}${formatInr(tx.amount)}</td>
        <td><span class="badge bg-light text-dark border">${escapeHtml(status)}</span></td>
        <td class="small text-muted">${escapeHtml(dateVal)}</td>
      </tr>`;
  }).join('');
}

function prependTransactionRow(tx) {
  if (!tx) return;
  const tbody = document.getElementById('transactions-tbody');
  if (!tbody) return;
  if (tbody.querySelector('td[colspan]')) {
    tbody.innerHTML = '';
  }
  const refId = tx.referenceId ?? tx.refId ?? tx.reference_id ?? tx.id ?? '—';
  const type = String(tx.type ?? tx.txType ?? tx.transactionType ?? 'TXN').toUpperCase();
  const description = tx.description ?? tx.remarks ?? tx.narration ?? '—';
  const status = tx.status ?? 'SUCCESS';
  const dateVal = tx.createdAt ?? tx.timestamp ?? tx.date ?? '';
  const isCredit = type === 'DEPOSIT';

  const rowHtml = `
    <tr>
      <td class="font-monospace small fw-semibold text-dark">${escapeHtml(refId)}</td>
      <td>
        <span class="badge ${isCredit ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-dark'}">
          ${escapeHtml(type)}
        </span>
      </td>
      <td>${escapeHtml(description)}</td>
      <td class="fw-bold ${isCredit ? 'text-success' : 'text-dark'}">${isCredit ? '+' : '-'}${formatInr(tx.amount)}</td>
      <td><span class="badge bg-light text-dark border">${escapeHtml(status)}</span></td>
      <td class="small text-muted">${escapeHtml(dateVal)}</td>
    </tr>`;
  tbody.insertAdjacentHTML('afterbegin', rowHtml);

  const countBadge = document.getElementById('tx-count-badge');
  if (countBadge) {
    const count = tbody.querySelectorAll('tr').length;
    countBadge.textContent = `${count} Record${count === 1 ? '' : 's'}`;
  }
}

function applyTransactionResponse(resData) {
  if (!resData) return;
  if (resData.updatedBalance !== undefined && STATE.account) {
    STATE.account.balance = resData.updatedBalance;
    document.getElementById('cust-balance').textContent = formatInr(resData.updatedBalance);
  }
  if (resData.transaction) {
    prependTransactionRow(resData.transaction);
  }
}

function toggleHighValueOtp(prefix, threshold) {
  const amt = Number(document.getElementById(`${prefix}-amount`).value || 0);
  const box = document.getElementById(`${prefix}-otp-box`);
  if (box) box.classList.toggle('d-none', !(amt > threshold));
}

async function requestTxOtp(purpose, mobileInputId) {
  try {
    const mobileNumber = document.getElementById(mobileInputId).value.trim();
    const data = await apiRequest('/api/accounts/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        mobileNumber,
        purpose
      })
    });
    showToast(`${data.message} (OTP: ${data.otp})`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleDeposit(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/deposit', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        amount: document.getElementById('dep-amount').value,
        source: document.getElementById('dep-source').value,
        remarks: document.getElementById('dep-remarks').value
      })
    });
    e.target.reset();
    applyTransactionResponse(data);
    await refreshCustomerSession(false);
    showToast('Deposit credited successfully.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleWithdraw(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/withdraw', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        amount: document.getElementById('wd-amount').value,
        pin: document.getElementById('wd-pin').value,
        purpose: document.getElementById('wd-purpose').value,
        mobileNumber: document.getElementById('wd-mobile').value,
        otp: document.getElementById('wd-otp').value
      })
    });
    e.target.reset();
    document.getElementById('wd-otp-box').classList.add('d-none');
    applyTransactionResponse(data);
    await refreshCustomerSession(false);
    showToast('Withdrawal completed.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function verifyBeneficiary() {
  const infoEl = document.getElementById('tr-beneficiary-info');
  try {
    const target = document.getElementById('tr-target').value.trim();
    const data = await apiRequest(`/api/accounts/lookup/${encodeURIComponent(target)}`);
    infoEl.className = 'small text-success mt-1';
    infoEl.textContent = `Verified: ${data.fullName} (${data.accountType} - ${data.status})`;
  } catch (err) {
    infoEl.className = 'small text-danger mt-1';
    infoEl.textContent = err.message;
  }
}

async function handleTransfer(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/transfer', {
      method: 'POST',
      body: JSON.stringify({
        sourceAccountNumber: STATE.account.accountNumber,
        targetAccountNumber: document.getElementById('tr-target').value.trim(),
        amount: document.getElementById('tr-amount').value,
        pin: document.getElementById('tr-pin').value,
        remarks: document.getElementById('tr-remarks').value,
        mobileNumber: document.getElementById('tr-mobile').value,
        otp: document.getElementById('tr-otp').value
      })
    });
    e.target.reset();
    document.getElementById('tr-beneficiary-info').textContent = '';
    document.getElementById('tr-otp-box').classList.add('d-none');
    applyTransactionResponse(data);
    await refreshCustomerSession(false);
    showToast('Transfer completed successfully.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleCreateFd(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/fd', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        principalAmount: document.getElementById('fd-amount').value,
        tenureMonths: document.getElementById('fd-tenure').value,
        pin: document.getElementById('fd-pin').value
      })
    });
    e.target.reset();
    applyTransactionResponse(data);
    await refreshCustomerSession(false);
    showToast('Fixed Deposit requested and sent for Admin approval.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleApplyLoan(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/loans/apply', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        loanType: document.getElementById('loan-type').value,
        principalAmount: document.getElementById('loan-amount').value,
        tenureMonths: document.getElementById('loan-tenure').value,
        mobileNumber: document.getElementById('loan-mobile').value,
        panNumber: document.getElementById('loan-pan').value.trim().toUpperCase(),
        monthlyIncome: document.getElementById('loan-income').value,
        pin: document.getElementById('loan-pin').value,
        purposeCollateral: document.getElementById('loan-purpose').value
      })
    });
    e.target.reset();
    await refreshCustomerSession(false);
    showToast(data.message || 'Loan application submitted.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleFreezeAccount(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/freeze', {
      method: 'POST',
      body: JSON.stringify({
        accountNumber: STATE.account.accountNumber,
        pin: document.getElementById('freeze-pin').value.trim()
      })
    });
    e.target.reset();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('freezeModal')).hide();
    if (STATE.account) {
      STATE.account.status = 'FROZEN';
      renderCustomerDashboard({ user: STATE.user, account: STATE.account });
    }
    await refreshCustomerSession(false);
    showToast(data.message || 'Account frozen.', 'warning');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleChangePin(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/accounts/change-pin', {
      method: 'POST',
      body: JSON.stringify({
        loggedInAccountNumber: STATE.account.accountNumber,
        enteredAccountNumber: document.getElementById('pin-acc-no').value.trim(),
        password: document.getElementById('pin-password').value,
        newPin: document.getElementById('pin-new').value.trim()
      })
    });
    e.target.reset();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('pinModal')).hide();
    showToast(data.message || 'Security PIN updated.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSupportSubmit(e) {
  e.preventDefault();
  try {
    const data = await apiRequest('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify({
        fullName: STATE.user.fullName,
        email: STATE.user.email,
        mobileNumber: document.getElementById('sup-mobile').value.trim(),
        category: document.getElementById('sup-category').value,
        message: document.getElementById('sup-message').value.trim()
      })
    });
    e.target.reset();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('supportModal')).hide();
    showToast(data.message || 'Support ticket submitted.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function refreshCustomerSession(notify = false) {
  if (STATE.role !== 'CUSTOMER' || !STATE.account) return;
  const accNo = encodeURIComponent(STATE.account.accountNumber);

  try {
    const data = await apiRequest(`/api/accounts/${accNo}/session`);
    renderCustomerDashboard(data);
    if (notify) showToast('Account data refreshed.', 'info');
  } catch (err) {
    const msg = String(err.message || '');
    if (msg.toLowerCase().includes('another device')) {
      forceLocalLogout();
      showToast(msg, 'error');
      return;
    }
    try {
      const txs = await apiRequest(`/api/accounts/${accNo}/transactions`);
      if (Array.isArray(txs)) {
        renderTransactionsTable(txs);
      }
      if (notify) showToast('Transactions refreshed.', 'info');
    } catch {
      if (notify) showToast(msg, 'error');
    }
  }
}

/* ================= ADMIN DIRECTORY ================= */

async function loadAdminDashboard() {
  if (STATE.role !== 'ADMIN') return;
  try {
    const data = await apiRequest('/api/admin/users');
    document.getElementById('adm-total-users').textContent = data.totalUsers ?? 0;
    document.getElementById('adm-total-deposits').textContent = formatInr(data.totalDeposits);
    document.getElementById('adm-total-tx').textContent = data.totalTransactions ?? 0;

    renderAdminUsers(data.users || []);
    renderAdminLoans(data.pendingLoans || []);
    renderAdminFds(data.pendingFds || []);
    renderAdminSupport(data.supportTickets || []);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminUsers(users) {
  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody) return;

  if (!users.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No customers registered.</td></tr>';
    return;
  }

  tbody.innerHTML = users.map((u) => {
    const isFrozen = String(u.status).toUpperCase() === 'FROZEN';
    const cardEnabled = Boolean(u.virtualCardEnabled);
    const pwdId = `adm-pwd-${u.id}`;

    return `
      <tr>
        <td>
          <div class="fw-bold">${escapeHtml(u.fullName)}</div>
          <div class="small text-muted">${escapeHtml(u.email)}</div>
        </td>
        <td>
          <div class="d-flex align-items-center gap-2">
            <span id="${pwdId}" class="font-monospace small" data-pwd="${escapeHtml(u.plainPassword)}" data-shown="0">••••••••</span>
            <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1" onclick="toggleAdminPwd('${pwdId}', this)">
              <i class="bi bi-eye"></i>
            </button>
          </div>
        </td>
        <td>
          <div class="font-monospace small">${escapeHtml(u.accountNumber)}</div>
          <div class="fw-bold text-success">${formatInr(u.balance)}</div>
        </td>
        <td>
          <div class="font-monospace small">${escapeHtml(u.cardNumber || 'N/A')}</div>
          <div class="small text-muted">Exp: ${escapeHtml(u.cardExpiry || '12/30')} | CVV: ${escapeHtml(u.cardCvv || '—')}</div>
          <span class="badge ${cardEnabled ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}">
            ${cardEnabled ? 'Card Enabled' : 'Card Disabled'}
          </span>
        </td>
        <td>
          <span class="badge ${isFrozen ? 'bg-danger' : 'bg-success'}">${escapeHtml(u.status)}</span>
        </td>
        <td>
          <div class="d-flex flex-wrap gap-1">
            <button class="btn btn-sm btn-outline-primary" onclick="viewCustomerFullDetails(${u.id})">Details</button>
            <button class="btn btn-sm ${isFrozen ? 'btn-outline-success' : 'btn-outline-warning'}"
                    onclick="adminToggleStatus('${escapeHtml(u.accountNumber)}')">
              ${isFrozen ? 'Unfreeze' : 'Freeze'}
            </button>
            <button class="btn btn-sm btn-outline-secondary"
                    onclick="adminToggleCard('${escapeHtml(u.accountNumber)}')">
              ${cardEnabled ? 'Disable Card' : 'Enable Card'}
            </button>
            <button class="btn btn-sm btn-outline-danger"
                    onclick="openDeleteUserModal(${u.id}, '${escapeHtml(u.fullName)}')">
              Delete
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function toggleAdminPwd(spanId, btn) {
  const el = document.getElementById(spanId);
  if (!el) return;
  const isShown = el.dataset.shown === '1';
  el.textContent = isShown ? '••••••••' : el.dataset.pwd;
  el.dataset.shown = isShown ? '0' : '1';
  const icon = btn?.querySelector('i');
  if (icon) icon.className = isShown ? 'bi bi-eye' : 'bi bi-eye-slash';
}

async function adminToggleStatus(accountNumber) {
  try {
    const data = await apiRequest(`/api/admin/accounts/${encodeURIComponent(accountNumber)}/toggle-status`, { method: 'POST' });
    await loadAdminDashboard();
    showToast(`Account ${data.accountNumber} is now ${data.status}.`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function adminToggleCard(accountNumber) {
  try {
    const data = await apiRequest(`/api/admin/accounts/${encodeURIComponent(accountNumber)}/toggle-card`, { method: 'POST' });
    await loadAdminDashboard();
    showToast(`Virtual Card ${data.virtualCardEnabled ? 'enabled' : 'disabled'} for ${data.accountNumber}.`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminLoans(loans) {
  const container = document.getElementById('admin-loans-list');
  if (!container) return;
  if (!loans.length) {
    container.innerHTML = '<div class="text-muted small">No pending loan applications.</div>';
    return;
  }
  container.innerHTML = loans.map((l) => `
    <div class="border rounded p-3 mb-2 d-flex justify-content-between align-items-center gap-2">
      <div>
        <div class="fw-bold">${escapeHtml(l.loanNumber)} • ${escapeHtml(l.applicantName)}</div>
        <div class="small text-muted">${escapeHtml(l.loanType)} | ${formatInr(l.principalAmount)} @ ${l.interestRate}% (${l.tenureMonths}m)</div>
      </div>
      <div class="d-flex gap-1">
        <button class="btn btn-sm btn-success" onclick="adminDecideLoan('${escapeHtml(l.loanNumber)}', 'approve')">Approve</button>
        <button class="btn btn-sm btn-outline-danger" onclick="adminDecideLoan('${escapeHtml(l.loanNumber)}', 'reject')">Reject</button>
      </div>
    </div>
  `).join('');
}

async function adminDecideLoan(loanNumber, action) {
  try {
    const data = await apiRequest(`/api/admin/loans/${encodeURIComponent(loanNumber)}/${action}`, { method: 'POST' });
    await loadAdminDashboard();
    showToast(data.message, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminFds(fds) {
  const container = document.getElementById('admin-fds-list');
  if (!container) return;
  if (!fds.length) {
    container.innerHTML = '<div class="text-muted small">No pending Fixed Deposit requests.</div>';
    return;
  }
  container.innerHTML = fds.map((fd) => `
    <div class="border rounded p-3 mb-2 d-flex justify-content-between align-items-center gap-2">
      <div>
        <div class="fw-bold">${escapeHtml(fd.fdNumber)} • A/C ${escapeHtml(fd.accountNumber)}</div>
        <div class="small text-muted">Principal: ${formatInr(fd.principalAmount)} | Maturity: ${formatInr(fd.maturityAmount)} (${fd.tenureMonths}m)</div>
      </div>
      <div class="d-flex gap-1">
        <button class="btn btn-sm btn-success" onclick="adminDecideFd('${escapeHtml(fd.fdNumber)}', 'approve')">Approve</button>
        <button class="btn btn-sm btn-outline-danger" onclick="adminDecideFd('${escapeHtml(fd.fdNumber)}', 'reject')">Reject</button>
      </div>
    </div>
  `).join('');
}

async function adminDecideFd(fdNumber, action) {
  try {
    const data = await apiRequest(`/api/admin/fd/${encodeURIComponent(fdNumber)}/${action}`, { method: 'POST' });
    await loadAdminDashboard();
    showToast(data.message, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderAdminSupport(tickets) {
  const tbody = document.getElementById('admin-support-tbody');
  if (!tbody) return;
  if (!tickets.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No support tickets submitted.</td></tr>';
    return;
  }
  tbody.innerHTML = tickets.map((t) => {
    const isResolved = String(t.status).toUpperCase() === 'RESOLVED';
    return `
      <tr>
        <td class="font-monospace small fw-semibold">${escapeHtml(t.ticketId)}</td>
        <td>
          <div class="fw-semibold">${escapeHtml(t.fullName)}</div>
          <div class="small text-muted">${escapeHtml(t.email)} • ${escapeHtml(t.mobileNumber)}</div>
        </td>
        <td>${escapeHtml(t.category)}</td>
        <td class="small">${escapeHtml(t.message)}</td>
        <td><span class="badge ${isResolved ? 'bg-success' : 'bg-warning text-dark'}">${escapeHtml(t.status)}</span></td>
        <td>
          ${isResolved
            ? '<span class="text-muted small">Closed</span>'
            : `<button class="btn btn-sm btn-outline-success" onclick="resolveTicket(${t.id})">Mark Resolved</button>`}
        </td>
      </tr>`;
  }).join('');
}

async function resolveTicket(id) {
  try {
    const data = await apiRequest(`/api/admin/support/tickets/${id}/resolve`, { method: 'POST' });
    await loadAdminDashboard();
    showToast(data.message, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function viewCustomerFullDetails(userId) {
  try {
    const data = await apiRequest(`/api/admin/users/${userId}/full-details`);
    const body = document.getElementById('customer-details-body');
    const txs = data.transactions || [];
    body.innerHTML = `
      <div class="mb-3">
        <h6 class="fw-bold mb-1">${escapeHtml(data.user.fullName)} (${escapeHtml(data.user.email)})</h6>
        <div class="small text-muted">Account: ${escapeHtml(data.account.accountNumber || 'N/A')} | Balance: ${formatInr(data.account.balance)}</div>
      </div>
      <h6 class="fw-bold mt-3">Transaction Ledger (with Reference ID &amp; Description)</h6>
      <div class="table-responsive">
        <table class="table table-sm table-bordered">
          <thead class="table-light">
            <tr>
              <th>Reference ID</th>
              <th>Type</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${txs.length ? txs.map((tx) => `
              <tr>
                <td class="font-monospace small">${escapeHtml(tx.referenceId ?? tx.refId ?? '—')}</td>
                <td>${escapeHtml(tx.type)}</td>
                <td>${escapeHtml(tx.description ?? '—')}</td>
                <td>${formatInr(tx.amount)}</td>
                <td>${escapeHtml(tx.status)}</td>
              </tr>`).join('') : '<tr><td colspan="5" class="text-center text-muted">No transactions</td></tr>'}
          </tbody>
        </table>
      </div>`;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('customerDetailsModal')).show();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openDeleteUserModal(userId, fullName) {
  document.getElementById('del-user-id').value = userId;
  document.getElementById('del-user-name').textContent = fullName;
  document.getElementById('del-mobile').value = '';
  document.getElementById('del-otp').value = '';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteUserModal')).show();
}

async function sendAdminDeleteOtp() {
  try {
    const userId = document.getElementById('del-user-id').value;
    const mobileNumber = document.getElementById('del-mobile').value.trim();
    const data = await apiRequest(`/api/admin/users/${userId}/send-delete-otp`, {
      method: 'POST',
      body: JSON.stringify({ mobileNumber })
    });
    showToast(`${data.message} (OTP: ${data.otp})`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmAdminDeleteUser() {
  try {
    const userId = document.getElementById('del-user-id').value;
    const otp = document.getElementById('del-otp').value.trim();
    const data = await apiRequest(`/api/admin/users/${userId}?otp=${encodeURIComponent(otp)}`, {
      method: 'DELETE',
      body: JSON.stringify({ otp })
    });
    bootstrap.Modal.getOrCreateInstance(document.getElementById('deleteUserModal')).hide();
    await loadAdminDashboard();
    showToast(data.message || 'Customer deleted.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ================= EXIT / STAY & POLLING ================= */

function promptExitConfirmation() {
  bootstrap.Modal.getOrCreateInstance(document.getElementById('exitConfirmModal')).show();
}

async function confirmSignOut() {
  bootstrap.Modal.getOrCreateInstance(document.getElementById('exitConfirmModal')).hide();
  if (STATE.role === 'CUSTOMER' && STATE.user?.email) {
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ email: STATE.user.email, sessionToken: STATE.sessionToken })
      });
    } catch {
      // Proceed with local cleanup even if network call fails
    }
  }
  forceLocalLogout();
  showToast('Signed out safely.', 'info');
}

function forceLocalLogout() {
  if (STATE.pollTimer) clearInterval(STATE.pollTimer);
  STATE.role = null;
  STATE.user = null;
  STATE.account = null;
  STATE.sessionToken = null;
  STATE.adminKey = null;
  STATE.cardRevealed = false;
  switchWorkspace('REGISTER');
}

function startAutoPolling() {
  if (STATE.pollTimer) clearInterval(STATE.pollTimer);
  STATE.pollTimer = setInterval(() => {
    if (STATE.role === 'CUSTOMER') refreshCustomerSession(false);
    else if (STATE.role === 'ADMIN') loadAdminDashboard();
  }, 10000);
}