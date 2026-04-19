const STORAGE_KEY = "rygCommunicationLog_v1_1";
const THEME_KEY = "rygCommunicationTheme";
const defaultState = { entries: [] };
const state = loadState();
let deferredPrompt = null;

document.addEventListener("DOMContentLoaded", () => {
  loadTheme();
  bindGlobalActions();
  bindSegments();
  bindForm();
  seedDefaultDateTime();
  renderAll();
  registerServiceWorker();
  setupInstallPrompt();
});

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    return { ...structuredClone(defaultState), ...JSON.parse(raw) };
  } catch (error) {
    console.error("Failed to load state:", error);
    return structuredClone(defaultState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  document.body.classList.toggle("light", saved === "light");
  updateThemeMeta();
}

function toggleTheme() {
  const isLight = document.body.classList.toggle("light");
  localStorage.setItem(THEME_KEY, isLight ? "light" : "dark");
  updateThemeMeta();
}

function updateThemeMeta() {
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (!themeMeta) return;
  themeMeta.setAttribute("content", document.body.classList.contains("light") ? "#eef4fb" : "#0f1720");
}

function bindGlobalActions() {
  document.getElementById("themeToggle").addEventListener("click", toggleTheme);
  document.getElementById("exportBtn").addEventListener("click", exportData);
  document.getElementById("importFile").addEventListener("change", importData);
  document.getElementById("clearBtn").addEventListener("click", resetForm);
  document.getElementById("nowBtn").addEventListener("click", seedDefaultDateTime);
}

function bindSegments() {
  document.querySelectorAll(".segment").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".segment").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const stateValue = btn.dataset.state;
      document.getElementById("entryState").value = stateValue;
      updateSignal(stateValue);
    });
  });
}

function bindForm() {
  document.getElementById("entryForm").addEventListener("submit", handleSubmit);
  ["entryDate"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", () => { el.value = formatDateInput(el.value); });
    el.addEventListener("blur", () => { el.value = normalizeDate(el.value); });
  });
  ["entryTime"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", () => { el.value = formatTimeInput(el.value); });
    el.addEventListener("blur", () => { el.value = normalizeTime(el.value); });
  });
}

function responseTypeForState(value) {
  if (value === "red") return "Deflect";
  if (value === "yellow") return "Contain";
  if (value === "green") return "Respond";
  return "—";
}

function handleSubmit(event) {
  event.preventDefault();
  const entry = {
    id: document.getElementById("entryId").value || generateId(),
    date: document.getElementById("entryDate").value.trim(),
    time: document.getElementById("entryTime").value.trim(),
    state: document.getElementById("entryState").value,
    responseType: responseTypeForState(document.getElementById("entryState").value),
    context: document.getElementById("entryContext").value.trim(),
    feeling: document.getElementById("entryFeeling").value.trim(),
    action: document.getElementById("entryAction").value,
    notes: document.getElementById("entryNotes").value.trim(),
    createdAt: new Date().toISOString()
  };

  if (!isValidDate(entry.date) || !isValidTime(entry.time) || !entry.state || !entry.action) return;

  const idx = state.entries.findIndex((item) => item.id === entry.id);
  if (idx >= 0) state.entries[idx] = entry;
  else state.entries.unshift(entry);

  state.entries.sort(sortEntriesDesc);
  saveState();
  renderAll();
  resetForm();
}

function sortEntriesDesc(a, b) {
  return (`${b.date} ${b.time}`).localeCompare(`${a.date} ${a.time}`);
}

function resetForm() {
  document.getElementById("entryForm").reset();
  document.getElementById("entryId").value = "";
  document.getElementById("entryState").value = "";
  document.querySelectorAll(".segment").forEach((b) => b.classList.remove("active"));
  seedDefaultDateTime();
  updateSignal("");
}

function seedDefaultDateTime() {
  document.getElementById("entryDate").value = todayString();
  document.getElementById("entryTime").value = currentTime24();
}

function updateSignal(value) {
  const status = document.getElementById("signalStatus");
  const copy = document.getElementById("signalCopy");
  const scriptBox = document.getElementById("scriptBox");
  document.getElementById("responseType").textContent = responseTypeForState(value);
  if (value === "red") {
    status.className = "signal-status danger";
    status.textContent = "Red = deflect";
    copy.textContent = "Not now. Buy time. Do not get pulled into complexity while strained.";
    scriptBox.textContent = "Script: I'm pretty wiped right now — can we talk tomorrow?";
    return;
  }
  if (value === "yellow") {
    status.className = "signal-status warn";
    status.textContent = "Yellow = contain";
    copy.textContent = "Engage, but narrowly. Keep it brief, one lane, no sprawl.";
    scriptBox.textContent = "Script: I've got about 10 minutes right now — what's up?";
    return;
  }
  if (value === "green") {
    status.className = "signal-status success";
    status.textContent = "Green = respond";
    copy.textContent = "You likely have enough capacity to answer normally without overcompensating.";
    scriptBox.textContent = "Script: Proceed normally.";
    return;
  }
  status.className = "signal-status neutral";
  status.textContent = "Choose red, yellow, or green.";
  copy.textContent = "Red = deflect. Yellow = contain. Green = respond.";
  scriptBox.textContent = "Script: —";
}

function renderAll() {
  renderSummary();
  renderHistory();
}

function renderSummary() {
  const today = todayString();
  const todayEntries = state.entries.filter((e) => e.date === today);
  const red = todayEntries.filter((e) => e.state === "red").length;
  const yellow = todayEntries.filter((e) => e.state === "yellow").length;
  const green = todayEntries.filter((e) => e.state === "green").length;
  document.getElementById("countRed").textContent = String(red);
  document.getElementById("countYellow").textContent = String(yellow);
  document.getElementById("countGreen").textContent = String(green);
  document.getElementById("lastAction").textContent = state.entries[0]?.action || "—";
  document.getElementById("patternCue").textContent = red >= 3 ? "Red cluster forming" : (yellow >= 3 ? "Yellow cluster forming" : "No cluster yet");
}

function renderHistory() {
  const container = document.getElementById("historyList");
  const today = todayString();
  const entries = state.entries.filter((e) => e.date === today).sort(sortEntriesDesc);
  if (!entries.length) {
    container.innerHTML = `<div class="empty-state">No entries logged for today yet.</div>`;
    return;
  }
  container.innerHTML = entries.map((entry) => {
    const badge = entry.state === "red" ? "🔴" : entry.state === "yellow" ? "🟡" : "🟢";
    const line = `${entry.time} — ${badge} ${escapeHtml(entry.context || "No context")} — ${escapeHtml(entry.action)}`;
    const sub = [entry.responseType, entry.feeling, entry.notes].filter(Boolean).join(" • ");
    return `
      <article class="history-entry">
        <h3>${line}</h3>
        ${sub ? `<div class="entry-body">${escapeHtml(sub)}</div>` : ""}
        <div class="entry-actions">
          <button class="mini-btn" type="button" data-edit-id="${entry.id}">Edit</button>
        </div>
      </article>
    `;
  }).join("");

  container.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => editEntry(btn.dataset.editId));
  });
}

function editEntry(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) return;
  document.getElementById("entryId").value = entry.id;
  document.getElementById("entryDate").value = entry.date;
  document.getElementById("entryTime").value = entry.time;
  document.getElementById("entryContext").value = entry.context || "";
  document.getElementById("entryFeeling").value = entry.feeling || "";
  document.getElementById("entryAction").value = entry.action || "";
  document.getElementById("entryNotes").value = entry.notes || "";
  document.getElementById("entryState").value = entry.state || "";
  document.querySelectorAll(".segment").forEach((b) => b.classList.toggle("active", b.dataset.state === entry.state));
  updateSignal(entry.state);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function exportData() {
  const payload = { app: "RYG Communication Log", exportedAt: new Date().toISOString(), data: state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ryg-communication-log-export-${todayString()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const imported = parsed.data || parsed;
      state.entries = Array.isArray(imported.entries) ? imported.entries.map((e) => ({
        ...e,
        responseType: e.responseType || responseTypeForState(e.state)
      })) : [];
      saveState();
      renderAll();
      resetForm();
    } catch (error) {
      console.error("Import failed:", error);
      alert("Import failed. Please use a valid RYG Communication Log JSON export.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

function setupInstallPrompt() {
  const installBtn = document.getElementById("installBtn");
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installBtn.classList.remove("hidden");
  });
  installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.classList.add("hidden");
  });
  window.addEventListener("appinstalled", () => {
    installBtn.classList.add("hidden");
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Service worker registration failed:", error);
    });
  });
}

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function currentTime24() {
  const now = new Date();
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function formatDateInput(value) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function normalizeDate(value) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length === 0) return "";
  if (digits.length < 8) return formatDateInput(digits);
  let year = parseInt(digits.slice(0, 4), 10);
  let month = parseInt(digits.slice(4, 6), 10);
  let day = parseInt(digits.slice(6, 8), 10);
  month = Math.max(1, Math.min(12, month || 1));
  const maxDay = new Date(year || new Date().getFullYear(), month, 0).getDate();
  day = Math.max(1, Math.min(maxDay, day || 1));
  return `${String(year || new Date().getFullYear()).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const test = new Date(year, month - 1, day);
  return test.getFullYear() === year && test.getMonth() === month - 1 && test.getDate() === day;
}

function formatTimeInput(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length === 0) return "";
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function normalizeTime(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length === 0) return "";
  if (digits.length < 4) return formatTimeInput(digits);
  let hours = parseInt(digits.slice(0, 2), 10);
  let minutes = parseInt(digits.slice(2, 4), 10);
  hours = Math.max(0, Math.min(23, hours || 0));
  minutes = Math.max(0, Math.min(59, minutes || 0));
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function isValidTime(value) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function generateId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pad(value) {
  return String(value).padStart(2, "0");
}
