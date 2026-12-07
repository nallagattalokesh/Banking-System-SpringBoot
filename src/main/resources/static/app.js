let currentUser = null;
let localLedger = [];
let adminKey = sessionStorage.getItem('lokesh_admin_key') || '';
let cachedAdminUsers = [];

function initBankingApp() {
  if (window.__lokeshBankingInitialized) return;
  window.__lokeshBankingInitialized = true;

  // Strip stray '?' from URL if a previous form submitted natively
  if (window.location.search === '?') {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Bind all 5 forms cleanly
  bindForm('register-form', handleRegister);
  bindForm('login-form', handleLogin);
  bindForm('deposit-form', handleDeposit);
  bindForm('withdraw-form', handleWithdraw);
  bindForm('transfer-form', handleTransfer);

  checkApiHealth();

  const savedUser = sessionStorage.getItem('lokesh_banking_user');
  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      localLedger = JSON.parse(sessionStorage.getItem('lokesh_banking_ledger') || '[]');
      renderDashboard();
      switchView('dashboard-view');
    } catch (e) {
      sessionStorage.removeItem('lokesh_banking_user');
      sessionStorage.removeItem('lokesh_banking_ledger');
    }
  }
}

function bindForm(formId, handler) {
  const form = document.getElementById(formId);
  if (form) {
    form.setAttribute('action', 'javascript:void(0);');
    form.addEventListener('submit', handler);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBankingApp);
} else {
  initBankingApp();
}

// 1. Health Check (/api/health)
async function checkApiHealth() {
  const badge = document.getElementById('api-status-badge');
  if (!badge) return;
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      badge.textContent = 'Core Engine: Online (Cloud DB)';
      badge.className = 'status-badge online';
    } else {
      throw new Error('Health check returned ' + res.status);
    }
  } catch (err) {
    badge.textContent = 'Core Engine: Waking Up...';
    badge.className = 'status-badge offline';
    setTimeout(checkApiHealth, 4000);
  }
}

// 2. Navigation & Alerts
function switchView(viewId) {
  if (viewId === 'dashboard-view' && !currentUser) {
    showToast('Please sign in or open an account first.', 'info');
    viewId = 'auth-view';
  }

  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.style.display = 'none';
  });
  const target = document.getElementById(viewId);
  if (target) {
    target.style.display = 'block';
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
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
  }, 6000);
}

function formatINR(amount) {
  const num = Number(amount || 0);
  return '\u20B9' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Normalize user/account fields across backend DTO or Entity responses
function normalizeUserPayload(data, fallbackName = '', fallbackEmail = '') {
  const accountObj = data.account || (Array.isArray(data.accounts) ? data.accounts[0] : null) || {};
  return {
    id: data.id || data.userId || accountObj.userId || '\u2014',
    fullName: data.fullName || data.name || data.customerName || fallbackName || 'Customer',
    email: data.email || fallbackEmail || '',
    accountNumber:
      data.accountNumber ||
      accountObj.accountNumber ||
      data.accNo ||
      '\u2014',
    balance:
      data.balance !== undefined
        ? Number(data.balance)
        : accountObj.balance !== undefined
        ? Number(accountObj.balance)
        : 0,
    ifsc: data.ifsc || accountObj.ifsc || 'LOKB0001024',
    transactions: data.transactions || accountObj.transactions || null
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

// 3. Register Account (/api/auth/register + optional initial /api/transactions/deposit)
async function handleRegister(event) {
  if (event) event.preventDefault();
  const btn = document.getElementById('register-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Creating Account...';
  }

  const fullName = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const accountTypeEl = document.getElementById('reg-account-type');
  const accountType = accountTypeEl ? accountTypeEl.value : 'SAVINGS';
  const password = document.getElementById('reg-password').value;
  const pin = document.getElementById('reg-pin').value.trim();
  const initialDeposit = parseFloat(document.getElementById('reg-deposit').value || '0');

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, accountType, password, pin })
    });
    const data = await parseResponse(res);
    let user = normalizeUserPayload(data, fullName, email);

    localLedger = [];

    if (initialDeposit > 0 && user.accountNumber && user.accountNumber !== '\u2014' && user.balance === 0) {
      const depRes = await fetch('/api/transactions/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber: user.accountNumber,
          amount: initialDeposit
        })
      });
      const depData = await parseResponse(depRes);
      const updated = normalizeUserPayload(depData, user.fullName, user.email);
      user.balance = updated.balance || initialDeposit;
      recordLedgerEntry('CREDIT', 'Initial Account Opening Deposit', initialDeposit);
    } else if (user.balance > 0) {
      recordLedgerEntry('CREDIT', 'Initial Account Opening Deposit', user.balance);
    }

    currentUser = user;
    persistSession();
    renderDashboard();
    switchView('dashboard-view');
    document.getElementById('register-form').reset();
    showToast(`Welcome ${currentUser.fullName}! Account ${currentUser.accountNumber} is active.`, 'success');
  } catch (err) {
    console.error('Register error:', err);
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Create Bank Account';
    }
  }
  return false;
}

// 4. Customer Login (/api/auth/login)
async function handleLogin(event) {
  if (event) event.preventDefault();
  const btn = document.getElementById('login-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Signing In...';
  }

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

    localLedger = Array.isArray(currentUser.transactions) ? currentUser.transactions : [];

    persistSession();
    renderDashboard();
    switchView('dashboard-view');
    document.getElementById('login-form').reset();
    showToast(`Signed in as ${currentUser.fullName}.`, 'success');
  } catch (err) {
    console.error('Login error:', err);
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Access Dashboard';
    }
  }
  return false;
}

// 5. Deposit (/api/transactions/deposit)
async function handleDeposit(event) {
  if (event) event.preventDefault();
  if (!currentUser) return false;

  const amount = parseFloat(document.getElementById('deposit-amount').value);
  try {
    const res = await fetch('/api/transactions/deposit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        amount: amount
      })
    });
    const data = await parseResponse(res);
    const updated = normalizeUserPayload(data, currentUser.fullName, currentUser.email);
    currentUser.balance =
      data.balance !== undefined || (data.account && data.account.balance !== undefined)
        ? updated.balance
        : currentUser.balance + amount;

    recordLedgerEntry('CREDIT', 'Cash / Online Deposit', amount);
    persistSession();
    renderDashboard();
    document.getElementById('deposit-amount').value = '';
    showToast(`Deposited ${formatINR(amount)} successfully.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

// 6. Withdraw (/api/transactions/withdraw)
async function handleWithdraw(event) {
  if (event) event.preventDefault();
  if (!currentUser) return false;

  const amount = parseFloat(document.getElementById('withdraw-amount').value);
  const pin = document.getElementById('withdraw-pin').value.trim();

  try {
    const res = await fetch('/api/transactions/withdraw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        amount: amount,
        pin: pin
      })
    });
    const data = await parseResponse(res);
    const updated = normalizeUserPayload(data, currentUser.fullName, currentUser.email);
    currentUser.balance =
      data.balance !== undefined || (data.account && data.account.balance !== undefined)
        ? updated.balance
        : currentUser.balance - amount;

    recordLedgerEntry('DEBIT', 'Account Withdrawal', amount);
    persistSession();
    renderDashboard();
    document.getElementById('withdraw-amount').value = '';
    document.getElementById('withdraw-pin').value = '';
    showToast(`Withdrew ${formatINR(amount)} successfully.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

// 7. Transfer (/api/transactions/transfer)
async function handleTransfer(event) {
  if (event) event.preventDefault();
  if (!currentUser) return false;

  const targetAccount = document.getElementById('transfer-to').value.trim();
  const amount = parseFloat(document.getElementById('transfer-amount').value);
  const pin = document.getElementById('transfer-pin').value.trim();

  try {
    const res = await fetch('/api/transactions/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceAccount: currentUser.accountNumber,
        targetAccount: targetAccount,
        amount: amount,
        pin: pin
      })
    });
    const data = await parseResponse(res);
    const updated = normalizeUserPayload(data, currentUser.fullName, currentUser.email);
    currentUser.balance =
      data.balance !== undefined || (data.account && data.account.balance !== undefined)
        ? updated.balance
        : currentUser.balance - amount;

    recordLedgerEntry('DEBIT', `NEFT/IMPS Transfer to ${targetAccount}`, amount);
    persistSession();
    renderDashboard();
    document.getElementById('transfer-to').value = '';
    document.getElementById('transfer-amount').value = '';
    document.getElementById('transfer-pin').value = '';
    showToast(`Transferred ${formatINR(amount)} to ${targetAccount}.`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
  return false;
}

// 8. Dashboard Rendering & Ledger
function recordLedgerEntry(type, description, amount) {
  localLedger.unshift({
    txnId: 'TXN' + Math.floor(100000 + Math.random() * 900000),
    type,
    description,
    timestamp: new Date().toLocaleString('en-IN'),
    amount
  });
}

function renderDashboard() {
  if (!currentUser) return;
  const welcomeEl = document.getElementById('dash-welcome');
  const metaEl = document.getElementById('dash-account-meta');
  const balEl = document.getElementById('dash-balance');
  const accEl = document.getElementById('dash-acc-num');

  if (welcomeEl) welcomeEl.textContent = `Welcome, ${currentUser.fullName}`;
  if (metaEl) metaEl.textContent = `Account No: ${currentUser.accountNumber} | IFSC: ${currentUser.ifsc}`;
  if (balEl) balEl.textContent = formatINR(currentUser.balance);
  if (accEl) accEl.textContent = currentUser.accountNumber;
  loadStatement();
}

function loadStatement() {
  const tbody = document.getElementById('statement-tbody');
  if (!tbody) return;
  if (!localLedger || localLedger.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-center muted">No transactions in current session yet.</td></tr>';
    return;
  }

  tbody.innerHTML = localLedger
    .map((tx) => {
      const txnId = tx.txnId || tx.transactionId || tx.id || '\u2014';
      const rawType = (tx.type || tx.transactionType || 'TXN').toUpperCase();
      const isCredit = rawType.includes('CREDIT') || rawType.includes('DEPOSIT');
      const desc = tx.description || tx.remarks || rawType;
      const time = tx.timestamp || tx.createdAt || tx.date || '\u2014';
      const amt = Number(tx.amount || 0);

      return `
        <tr>
          <td class="mono">${txnId}</td>
          <td><span class="badge ${isCredit ? 'badge-credit' : 'badge-debit'}">${rawType}</span></td>
          <td>${desc}</td>
          <td>${time}</td>
          <td class="text-right ${isCredit ? 'text-green' : 'text-red'}">
            ${isCredit ? '+' : '-'}${formatINR(amt)}
          </td>
        </tr>
      `;
    })
    .join('');
}

function persistSession() {
  sessionStorage.setItem('lokesh_banking_user', JSON.stringify(currentUser));
  sessionStorage.setItem('lokesh_banking_ledger', JSON.stringify(localLedger));
}

function logoutUser() {
  currentUser = null;
  localLedger = [];
  sessionStorage.removeItem('lokesh_banking_user');
  sessionStorage.removeItem('lokesh_banking_ledger');
  switchView('auth-view');
  showToast('Signed out safely.', 'info');
}

// 9. Secured Admin Directory (/api/admin/users with X-Admin-Key)
async function openAdminDirectory() {
  if (!adminKey) {
    const entered = prompt('Enter Lokesh Banking Admin Secret Key:');
    if (!entered || !entered.trim()) {
      return;
    }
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
      headers: {
        'X-Admin-Key': adminKey
      }
    });
    const data = await parseResponse(res);
    cachedAdminUsers = Array.isArray(data) ? data : data.users || [];
    renderAdminTable(cachedAdminUsers);
    return true;
  } catch (err) {
    showToast(err.message || 'Invalid Admin Key or unauthorized access.', 'error');
    return false;
  }
}

function renderAdminTable(users) {
  const tbody = document.getElementById('admin-users-tbody');
  const summary = document.getElementById('admin-summary');
  if (!tbody) return;

  const totalDeposits = users.reduce((sum, u) => {
    const bal =
      u.balance !== undefined
        ? Number(u.balance)
        : u.account && u.account.balance !== undefined
        ? Number(u.account.balance)
        : 0;
    return sum + bal;
  }, 0);

  if (summary) {
    summary.textContent = `Total Customers: ${users.length} | Total Bank Deposits: ${formatINR(totalDeposits)}`;
  }

  if (users.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-center muted">No customer accounts found.</td></tr>';
    return;
  }

  tbody.innerHTML = users
    .map((u) => {
      const id = u.id || u.userId || '\u2014';
      const name = u.fullName || u.name || '\u2014';
      const email = u.email || '\u2014';
      const accNo =
        u.accountNumber || (u.account && u.account.accountNumber) || '\u2014';
      const ifsc = u.ifsc || (u.account && u.account.ifsc) || 'LOKB0001024';
      const bal =
        u.balance !== undefined
          ? Number(u.balance)
          : u.account && u.account.balance !== undefined
          ? Number(u.account.balance)
          : 0;

      return `
        <tr>
          <td class="mono">${id}</td>
          <td><strong>${name}</strong></td>
          <td>${email}</td>
          <td class="mono">${accNo}</td>
          <td class="mono">${ifsc}</td>
          <td class="text-right text-green"><strong>${formatINR(bal)}</strong></td>
        </tr>
      `;
    })
    .join('');
}

function filterAdminTable() {
  const searchEl = document.getElementById('admin-search');
  const q = searchEl ? searchEl.value.toLowerCase().trim() : '';
  if (!q) {
    renderAdminTable(cachedAdminUsers);
    return;
  }

  const filtered = cachedAdminUsers.filter((u) => {
    const name = (u.fullName || u.name || '').toLowerCase();
    const email = (u.email || '').toLowerCase();
    const accNo = String(
      u.accountNumber || (u.account && u.account.accountNumber) || ''
    ).toLowerCase();
    return name.includes(q) || email.includes(q) || accNo.includes(q);
  });

  renderAdminTable(filtered);
}

function lockAdminSession() {
  adminKey = '';
  cachedAdminUsers = [];
  sessionStorage.removeItem('lokesh_admin_key');
  switchView(currentUser ? 'dashboard-view' : 'auth-view');
  showToast('Admin session locked.', 'info');
}