let currentUser = null;
let cachedAdminUsers = [];

document.addEventListener("DOMContentLoaded", () => {
  checkApiHealth();
  const savedUser = sessionStorage.getItem("lb_current_user");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    renderDashboard();
    switchView("dashboard-view");
  }
});

async function checkApiHealth() {
  const badge = document.getElementById("api-status-badge");
  try {
    const res = await fetch("/api/users");
    badge.textContent = res.ok || res.status === 401 || res.status === 404
      ? "Mode: Spring Boot API Live"
      : "Mode: Spring Boot API Live";
  } catch (e) {
    badge.textContent = "Mode: Offline / Reconnecting";
    badge.style.color = "#fbbf24";
  }
}

function switchView(viewId) {
  document.querySelectorAll(".view-section").forEach(sec => {
    sec.style.display = "none";
  });
  document.getElementById(viewId).style.display = "block";

  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === viewId);
  });
}

function showToast(message, isError = false) {
  const banner = document.getElementById("toast-banner");
  banner.textContent = message;
  banner.style.display = "block";
  banner.style.background = isError ? "#fee2e2" : "#dcfce7";
  banner.style.color = isError ? "#991b1b" : "#166534";
  banner.style.borderColor = isError ? "#fca5a5" : "#86efac";
  setTimeout(() => {
    banner.style.display = "none";
  }, 4500);
}

/* ==================== CUSTOMER AUTH & BANKING ==================== */

async function handleRegister(event) {
  event.preventDefault();
  const payload = {
    fullName: document.getElementById("reg-name").value.trim(),
    email: document.getElementById("reg-email").value.trim(),
    password: document.getElementById("reg-password").value,
    initialDeposit: parseFloat(document.getElementById("reg-deposit").value || "0")
  };

  try {
    const res = await fetch("/api/banking/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || data.error || "Registration failed");

    currentUser = data;
    sessionStorage.setItem("lb_current_user", JSON.stringify(currentUser));
    showToast("Lokesh Banking account created successfully!");
    renderDashboard();
    switchView("dashboard-view");
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleLogin(event) {
  event.preventDefault();
  const payload = {
    email: document.getElementById("login-email").value.trim(),
    password: document.getElementById("login-password").value
  };

  try {
    const res = await fetch("/api/banking/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || data.error || "Invalid credentials");

    currentUser = data;
    sessionStorage.setItem("lb_current_user", JSON.stringify(currentUser));
    showToast("Signed in to Lokesh Banking.");
    renderDashboard();
    switchView("dashboard-view");
  } catch (err) {
    showToast(err.message, true);
  }
}

function logoutUser() {
  currentUser = null;
  sessionStorage.removeItem("lb_current_user");
  switchView("auth-view");
  showToast("Signed out safely.");
}

function renderDashboard() {
  if (!currentUser) return;
  const name = currentUser.fullName || currentUser.name || "Customer";
  const accNum = currentUser.accountNumber || "—";
  const balance = Number(currentUser.balance || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  document.getElementById("dash-welcome").textContent = `Welcome, ${name}`;
  document.getElementById("dash-account-meta").textContent = `Account No: ${accNum} | IFSC: LOKB0001024`;
  document.getElementById("dash-balance").textContent = `₹${balance}`;
  document.getElementById("dash-acc-num").textContent = accNum;

  loadStatement();
}

async function handleTransaction(event, type) {
  event.preventDefault();
  if (!currentUser) return showToast("Please sign in first.", true);

  const inputId = type === "deposit" ? "deposit-amount" : "withdraw-amount";
  const amount = parseFloat(document.getElementById(inputId).value);

  try {
    const res = await fetch(`/api/banking/${type}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountNumber: currentUser.accountNumber,
        amount: amount
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || data.error || `${type} failed`);

    currentUser.balance = data.balance ?? currentUser.balance;
    sessionStorage.setItem("lb_current_user", JSON.stringify(currentUser));
    document.getElementById(inputId).value = "";
    renderDashboard();
    showToast(`${type === "deposit" ? "Deposit" : "Withdrawal"} of ₹${amount} completed.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleTransfer(event) {
  event.preventDefault();
  if (!currentUser) return showToast("Please sign in first.", true);

  const toAccount = document.getElementById("transfer-to").value.trim();
  const amount = parseFloat(document.getElementById("transfer-amount").value);

  try {
    const res = await fetch("/api/banking/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromAccountNumber: currentUser.accountNumber,
        toAccountNumber: toAccount,
        amount: amount
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || data.error || "Transfer failed");

    currentUser.balance = data.balance ?? currentUser.balance;
    sessionStorage.setItem("lb_current_user", JSON.stringify(currentUser));
    document.getElementById("transfer-to").value = "";
    document.getElementById("transfer-amount").value = "";
    renderDashboard();
    showToast(`Transferred ₹${amount} to ${toAccount}.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function loadStatement() {
  if (!currentUser || !currentUser.accountNumber) return;
  const tbody = document.getElementById("statement-tbody");

  try {
    const res = await fetch(`/api/banking/transactions/${encodeURIComponent(currentUser.accountNumber)}`);
    if (!res.ok) return;
    const txns = await res.json();

    if (!txns.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center muted">No transactions recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = txns.map(t => {
      const amt = Number(t.amount || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      const isCredit = String(t.type || "").toUpperCase().includes("DEPOSIT") || String(t.type || "").toUpperCase().includes("CREDIT");
      return `
        <tr>
          <td class="mono">#${escapeHtml(String(t.id || "-"))}</td>
          <td><strong>${escapeHtml(String(t.type || "-"))}</strong></td>
          <td>${escapeHtml(String(t.description || "Lokesh Banking Ledger"))}</td>
          <td>${escapeHtml(String(t.timestamp || t.createdAt || "-"))}</td>
          <td class="text-right ${isCredit ? "text-green" : "text-red"}">
            ${isCredit ? "+" : "-"}₹${amt}
          </td>
        </tr>
      `;
    }).join("");
  } catch (err) {
    console.error(err);
  }
}

/* ==================== ADMIN DIRECTORY ==================== */

async function openAdminDirectory() {
  let adminKey = sessionStorage.getItem("lb_admin_key");
  if (!adminKey) {
    adminKey = prompt("Enter Lokesh Banking Admin Secret Key:");
    if (!adminKey) return;
    sessionStorage.setItem("lb_admin_key", adminKey.trim());
  }
  await fetchAndRenderAdminUsers(adminKey);
}

async function refreshAdminUsers() {
  const adminKey = sessionStorage.getItem("lb_admin_key");
  if (!adminKey) return openAdminDirectory();
  await fetchAndRenderAdminUsers(adminKey);
}

function lockAdminSession() {
  sessionStorage.removeItem("lb_admin_key");
  cachedAdminUsers = [];
  switchView("auth-view");
  showToast("Admin session locked.");
}

async function fetchAndRenderAdminUsers(adminKey) {
  try {
    const res = await fetch("/api/admin/users", {
      method: "GET",
      headers: {
        "X-Admin-Key": adminKey,
        "Accept": "application/json"
      }
    });

    if (res.status === 401) {
      sessionStorage.removeItem("lb_admin_key");
      showToast("Unauthorized: Invalid Admin Secret Key.", true);
      return;
    }

    if (!res.ok) {
      throw new Error("HTTP " + res.status);
    }

    const data = await res.json();
    cachedAdminUsers = data.users || [];

    const totalFormatted = Number(data.totalDeposits || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    document.getElementById("admin-summary").textContent =
      `Total Customers: ${data.totalUsers} | Total Bank Deposits: ₹${totalFormatted}`;

    renderAdminRows(cachedAdminUsers);
    switchView("admin-view");
  } catch (err) {
    showToast("Failed to load admin directory: " + err.message, true);
  }
}

function renderAdminRows(users) {
  const tbody = document.getElementById("admin-users-tbody");
  if (!users.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center muted">No customer records found.</td></tr>`;
    return;
  }

  tbody.innerHTML = users.map(u => {
    const bal = Number(u.balance || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return `
      <tr>
        <td class="mono"><strong>#${escapeHtml(String(u.id))}</strong></td>
        <td>${escapeHtml(u.fullName || "-")}</td>
        <td>${escapeHtml(u.email || "-")}</td>
        <td class="mono">${escapeHtml(u.accountNumber || "N/A")}</td>
        <td class="mono">LOKB0001024</td>
        <td class="text-right text-green"><strong>₹${bal}</strong></td>
      </tr>
    `;
  }).join("");
}

function filterAdminTable() {
  const query = (document.getElementById("admin-search").value || "").toLowerCase().trim();
  if (!query) {
    renderAdminRows(cachedAdminUsers);
    return;
  }
  const filtered = cachedAdminUsers.filter(u =>
    String(u.fullName || "").toLowerCase().includes(query) ||
    String(u.email || "").toLowerCase().includes(query) ||
    String(u.accountNumber || "").toLowerCase().includes(query)
  );
  renderAdminRows(filtered);
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}