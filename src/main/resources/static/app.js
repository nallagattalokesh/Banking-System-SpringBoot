const API_BASE_URL = "http://localhost:9090/api";
let useLiveBackend = false;

let state = {
  user: null,
  account: {
    accountNumber: "401074829104",
    accountType: "SAVINGS",
    balance: 25000.00,
    pin: "1234"
  },
  transactions: [
    { refId: "TXN90124", timestamp: "2026-12-06 10:15", type: "DEPOSIT", details: "Opening Account Credit", amount: 25000.00, status: "SUCCESS" }
  ]
};

async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, { method: "GET" });
    if (res.ok) {
      useLiveBackend = true;
      document.getElementById("api-mode-badge").textContent = "Mode: Spring Boot API Live";
    } else {
      document.getElementById("api-mode-badge").textContent = "Mode: Local Sandbox";
    }
  } catch {
    useLiveBackend = false;
    document.getElementById("api-mode-badge").textContent = "Mode: Local Sandbox";
  }
}
checkBackendHealth();

function switchAuthTab(tab) {
  document.getElementById("tab-login").classList.toggle("active", tab === "login");
  document.getElementById("tab-register").classList.toggle("active", tab === "register");
  document.getElementById("login-form").classList.toggle("hidden", tab !== "login");
  document.getElementById("register-form").classList.toggle("hidden", tab !== "register");
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  if (useLiveBackend) {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message || "Invalid email or password");
    state.user = data.user;
    state.account = data.account;
    state.transactions = data.transactions || [];
  } else {
    state.user = { fullName: email.split("@")[0].toUpperCase(), email };
  }
  enterDashboard();
}

async function handleRegister(e) {
  e.preventDefault();
  const payload = {
    fullName: document.getElementById("reg-name").value.trim(),
    email: document.getElementById("reg-email").value.trim(),
    accountType: document.getElementById("reg-type").value,
    password: document.getElementById("reg-password").value,
    pin: document.getElementById("reg-pin").value
  };

  if (useLiveBackend) {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message || "Registration failed");
    state.user = data.user;
    state.account = data.account;
    state.transactions = data.transactions || [];
  } else {
    state.user = { fullName: payload.fullName, email: payload.email };
    state.account = {
      accountNumber: "4010" + Math.floor(10000000 + Math.random() * 90000000),
      accountType: payload.accountType,
      balance: 10000.00,
      pin: payload.pin
    };
    state.transactions = [{
      refId: "TXN" + Math.floor(10000 + Math.random() * 90000),
      timestamp: new Date().toLocaleString(),
      type: "DEPOSIT",
      details: "Welcome Bonus Deposit",
      amount: 10000.00,
      status: "SUCCESS"
    }];
  }
  enterDashboard();
}

function enterDashboard() {
  document.getElementById("auth-section").classList.add("hidden");
  document.getElementById("dashboard-section").classList.remove("hidden");
  renderDashboard();
}

function logout() {
  state.user = null;
  document.getElementById("dashboard-section").classList.add("hidden");
  document.getElementById("auth-section").classList.remove("hidden");
}

function showPanel(panelName, btn) {
  document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
  btn.classList.add("active");
  ["overview", "deposit", "transfer"].forEach(p => {
    document.getElementById(`panel-${p}`).classList.toggle("hidden", p !== panelName);
  });
}

function togglePinField() {
  const type = document.getElementById("self-tx-type").value;
  document.getElementById("withdraw-pin-group").classList.toggle("hidden", type === "DEPOSIT");
}

function showAlert(msg, type = "success") {
  const box = document.getElementById("toast-alert");
  box.textContent = msg;
  box.className = `alert ${type}`;
  setTimeout(() => box.classList.add("hidden"), 4000);
}

async function handleSelfTransaction(e) {
  e.preventDefault();
  const type = document.getElementById("self-tx-type").value;
  const amount = parseFloat(document.getElementById("self-tx-amount").value);
  const pin = document.getElementById("self-tx-pin").value;

  if (useLiveBackend) {
    const endpoint = type === "DEPOSIT" ? "/transactions/deposit" : "/transactions/withdraw";
    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountNumber: state.account.accountNumber, amount, pin })
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.message || "Transaction failed", "error");
    state.account.balance = data.updatedBalance;
    state.transactions.unshift(data.transaction);
  } else {
    if (type === "WITHDRAWAL") {
      if (pin !== state.account.pin) return showAlert("Invalid 4-digit Transaction PIN!", "error");
      if (amount > state.account.balance) return showAlert("Insufficient Account Balance!", "error");
      state.account.balance -= amount;
    } else {
      state.account.balance += amount;
    }
    state.transactions.unshift({
      refId: "TXN" + Math.floor(10000 + Math.random() * 90000),
      timestamp: new Date().toLocaleString(),
      type,
      details: type === "DEPOSIT" ? "Self Cash Deposit" : "ATM / Branch Withdrawal",
      amount,
      status: "SUCCESS"
    });
  }

  e.target.reset();
  togglePinField();
  renderDashboard();
  showAlert(`${type} of ₹${amount.toFixed(2)} completed successfully!`);
}

async function handleTransfer(e) {
  e.preventDefault();
  const targetAccount = document.getElementById("transfer-target").value.trim();
  const amount = parseFloat(document.getElementById("transfer-amount").value);
  const pin = document.getElementById("transfer-pin").value;

  if (targetAccount === state.account.accountNumber) {
    return showAlert("Cannot transfer funds to your own account.", "error");
  }

  if (useLiveBackend) {
    const res = await fetch(`${API_BASE_URL}/transactions/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceAccount: state.account.accountNumber,
        targetAccount,
        amount,
        pin
      })
    });
    const data = await res.json();
    if (!res.ok) return showAlert(data.message || "Transfer failed", "error");
    state.account.balance = data.updatedBalance;
    state.transactions.unshift(data.transaction);
  } else {
    if (pin !== state.account.pin) return showAlert("Security Alert: Invalid Transaction PIN!", "error");
    if (amount > state.account.balance) return showAlert("Insufficient Funds for Transfer!", "error");
    state.account.balance -= amount;
    state.transactions.unshift({
      refId: "TXN" + Math.floor(10000 + Math.random() * 90000),
      timestamp: new Date().toLocaleString(),
      type: "TRANSFER",
      details: `To A/C ${targetAccount}`,
      amount,
      status: "SUCCESS"
    });
  }

  e.target.reset();
  renderDashboard();
  showAlert(`Transferred ₹${amount.toFixed(2)} to A/C ${targetAccount}`);
}

function renderDashboard() {
  document.getElementById("welcome-user").textContent = `Welcome, ${state.user.fullName}`;
  document.getElementById("account-meta").textContent = `A/C: ${state.account.accountNumber} | Type: ${state.account.accountType}`;
  document.getElementById("display-balance").textContent = `₹${Number(state.account.balance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
  document.getElementById("display-acc-no").textContent = state.account.accountNumber;
  document.getElementById("display-tx-count").textContent = state.transactions.length;

  const tbody = document.getElementById("tx-table-body");
  tbody.innerHTML = state.transactions.map(tx => {
    const isCredit = tx.type === "DEPOSIT";
    return `
      <tr>
        <td><strong>${tx.refId}</strong></td>
        <td>${tx.timestamp}</td>
        <td>${tx.type}</td>
        <td>${tx.details}</td>
        <td class="${isCredit ? "credit" : "debit"}">${isCredit ? "+" : "-"}₹${Number(tx.amount).toFixed(2)}</td>
        <td>${tx.status}</td>
      </tr>
    `;
  }).join("");
}

function exportStatement() {
  const lines = [
    `NOVATRUST BANK - ACCOUNT STATEMENT`,
    `Holder: ${state.user.fullName} | A/C: ${state.account.accountNumber}`,
    `Available Balance: INR ${Number(state.account.balance).toFixed(2)}`,
    `------------------------------------------------------------`,
    ...state.transactions.map(t => `${t.timestamp} | ${t.refId} | ${t.type} | INR ${Number(t.amount).toFixed(2)} | ${t.details}`)
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Statement_${state.account.accountNumber}.txt`;
  link.click();
}