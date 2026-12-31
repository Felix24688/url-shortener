import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  Timestamp,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore-lite.js";
import {
  loadFirebaseConfig,
  SHORT_DOMAIN,
  RESERVED_SLUGS,
  SELF_HOSTS,
} from "./firebase-config.js";
import { buildQrSvg, buildQrPngBlob } from "./qr.js";

let dbPromise = null;
function getDb() {
  if (!dbPromise) {
    dbPromise = loadFirebaseConfig()
      .then((config) => getFirestore(initializeApp(config)))
      .catch((err) => {
        dbPromise = null;
        throw err;
      });
  }
  return dbPromise;
}

const HISTORY_KEY = "wb_url_shortener_history_v1";
const SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const RANDOM_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

// DOM references
const form = document.getElementById("shorten-form");
const inputUrl = document.getElementById("input-url");
const inputSlug = document.getElementById("input-slug");
const btnRandomSlug = document.getElementById("btn-random-slug");
const slugStatus = document.getElementById("slug-status");
const expiryPills = document.getElementById("expiry-pills");
const customExpiryWrap = document.getElementById("custom-expiry-wrap");
const inputExpiryCustom = document.getElementById("input-expiry-custom");
const formError = document.getElementById("form-error");
const btnShorten = document.getElementById("btn-shorten");
const btnShortenLabel = document.getElementById("btn-shorten-label");

const resultEmpty = document.getElementById("result-empty");
const placeholderQr = document.getElementById("placeholder-qr");
const resultActive = document.getElementById("result-active");
const resultCreatedLabel = document.getElementById("result-created-label");
const resultShortLink = document.getElementById("result-short-link");
const btnCopyUrl = document.getElementById("btn-copy-url");
const btnOpenUrl = document.getElementById("btn-open-url");
const btnShareUrl = document.getElementById("btn-share-url");
const btnRefreshResult = document.getElementById("btn-refresh-result");
const resultClicksChip = document.getElementById("result-clicks-chip");
const resultExpiryChip = document.getElementById("result-expiry-chip");
const resultTargetChip = document.getElementById("result-target-chip");

const qrPreviewFrame = document.getElementById("qr-preview-frame");
const qrSwatches = document.getElementById("qr-swatches");
const btnQrRounded = document.getElementById("btn-qr-rounded");
const btnQrLabel = document.getElementById("btn-qr-label");
const btnDownloadPng = document.getElementById("btn-download-png");
const btnDownloadSvg = document.getElementById("btn-download-svg");

const tabHistory = document.getElementById("tab-history");
const tabLookup = document.getElementById("tab-lookup");
const panelHistory = document.getElementById("panel-history");
const panelLookup = document.getElementById("panel-lookup");
const historyCount = document.getElementById("history-count");
const historyList = document.getElementById("history-list");
const btnRefreshHistory = document.getElementById("btn-refresh-history");

const lookupForm = document.getElementById("lookup-form");
const inputLookup = document.getElementById("input-lookup");
const lookupError = document.getElementById("lookup-error");
const lookupStatsGrid = document.getElementById("lookup-stats-grid");
const lookupDetailBar = document.getElementById("lookup-detail-bar");
const statClicks = document.getElementById("stat-clicks");
const statStatus = document.getElementById("stat-status");
const statCreated = document.getElementById("stat-created");
const statExpiry = document.getElementById("stat-expiry");
const statTargetLink = document.getElementById("stat-target-link");
const btnLookupLoadQr = document.getElementById("btn-lookup-load-qr");
const btnLookupCopy = document.getElementById("btn-lookup-copy");

const toastEl = document.getElementById("toast");

// App state
const state = {
  expiryMode: "never",
  activeLink: null, // { slug, url, clicks, createdAtMs, expiresAtMs }
  lookupLink: null,
  qrOptions: {
    themeId: "classic",
    rounded: false,
    includeLabel: true,
  },
  history: loadHistory(),
  slugCheckTimer: null,
  toastTimer: null,
};

// --- Utilities ---

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("is-visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, 2600);
}

function formatShortUrl(slug) {
  return `${SHORT_DOMAIN}/${slug}`;
}

function formatDateTime(ms) {
  if (!ms) return "–";
  return new Date(ms).toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatClicks(count) {
  const n = Number.isFinite(count) ? count : 0;
  return n === 1 ? "1 Klick" : `${n.toLocaleString("de-DE")} Klicks`;
}

function isExpired(expiresAtMs) {
  return Boolean(expiresAtMs && expiresAtMs <= Date.now());
}

function generateRandomSlug(length = 6) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += RANDOM_ALPHABET[bytes[i] % RANDOM_ALPHABET.length];
  }
  return out;
}

function normalizeTargetUrl(raw) {
  let candidate = String(raw || "").trim();
  if (!candidate) {
    return { error: "Bitte gib eine Ziel-URL ein." };
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { error: "Bitte gib eine gültige Web-Adresse ein (z. B. https://beispiel.de)." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "Es werden nur http:// und https:// Links unterstützt." };
  }
  if (parsed.username || parsed.password) {
    return { error: "URLs mit eingebetteten Zugangsdaten (@) sind nicht erlaubt." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host.endsWith(".") || (!host.includes(".") && !/^\d+\.\d+\.\d+\.\d+$/.test(host))) {
    return { error: "Bitte gib eine vollständige Domain ein (z. B. https://beispiel.de)." };
  }
  if (SELF_HOSTS.has(host) || host.endsWith(".url.worldbereiser.de")) {
    return { error: "Links auf url.worldbereiser.de selbst können nicht erneut gekürzt werden." };
  }

  const normalized = parsed.href;
  if (normalized.length < 8 || normalized.length > 2048) {
    return { error: "Die URL darf maximal 2.048 Zeichen lang sein." };
  }
  return { url: normalized };
}

function normalizeSlugInput(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function validateSlug(slug) {
  if (!SLUG_REGEX.test(slug)) {
    return "2–48 Zeichen: Kleinbuchstaben (a–z), Ziffern (0–9), Bindestrich oder Unterstrich.";
  }
  if (RESERVED_SLUGS.has(slug)) {
    return `Der Slug „${slug}“ ist für das System reserviert.`;
  }
  return null;
}

function computeExpiryDate() {
  const now = Date.now();
  switch (state.expiryMode) {
    case "never":
      return { date: null };
    case "24h":
      return { date: new Date(now + 24 * 60 * 60 * 1000) };
    case "7d":
      return { date: new Date(now + 7 * 24 * 60 * 60 * 1000) };
    case "30d":
      return { date: new Date(now + 30 * 24 * 60 * 60 * 1000) };
    case "custom": {
      const val = inputExpiryCustom.value;
      if (!val) {
        return { error: "Bitte wähle ein Ablaufdatum aus." };
      }
      const date = new Date(val);
      if (Number.isNaN(date.getTime()) || date.getTime() <= now + 60 * 1000) {
        return { error: "Das Ablaufdatum muss mindestens 1 Minute in der Zukunft liegen." };
      }
      return { date };
    }
    default:
      return { date: null };
  }
}

function docToLinkObj(slug, data) {
  const createdAtMs = data.createdAt && typeof data.createdAt.toMillis === "function"
    ? data.createdAt.toMillis()
    : Date.now();
  const expiresAtMs = data.expiresAt && typeof data.expiresAt.toMillis === "function"
    ? data.expiresAt.toMillis()
    : null;
  const lastClickedAtMs = data.lastClickedAt && typeof data.lastClickedAt.toMillis === "function"
    ? data.lastClickedAt.toMillis()
    : null;

  return {
    slug,
    url: data.url,
    clicks: typeof data.clicks === "number" ? data.clicks : 0,
    createdAtMs,
    expiresAtMs,
    lastClickedAtMs,
  };
}

async function copyText(text, successMsg = "In die Zwischenablage kopiert") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
      return true;
    } catch {
      showToast("Kopieren fehlgeschlagen – bitte manuell kopieren.");
      return false;
    } finally {
      area.remove();
    }
  }
}

// --- Local History ---

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertHistory(linkObj) {
  const existingIdx = state.history.findIndex((item) => item.slug === linkObj.slug);
  if (existingIdx >= 0) {
    state.history[existingIdx] = { ...state.history[existingIdx], ...linkObj };
  } else {
    state.history.unshift(linkObj);
  }
  saveHistory();
  renderHistory();
}

function removeFromHistory(slug) {
  state.history = state.history.filter((item) => item.slug !== slug);
  saveHistory();
  renderHistory();
}

// --- Rendering ---

function renderPlaceholderQr() {
  try {
    placeholderQr.innerHTML = buildQrSvg(SHORT_DOMAIN, {
      themeId: "classic",
      rounded: true,
    });
  } catch {
    // Ignore if QR lib not ready
  }
}

function renderActiveQr() {
  if (!state.activeLink) return;
  const shortUrl = formatShortUrl(state.activeLink.slug);
  qrPreviewFrame.innerHTML = buildQrSvg(shortUrl, state.qrOptions);
}

function renderActiveResult(linkObj) {
  state.activeLink = linkObj;
  const shortUrl = formatShortUrl(linkObj.slug);

  resultEmpty.hidden = true;
  resultActive.hidden = false;

  resultShortLink.href = shortUrl;
  resultShortLink.textContent = shortUrl;
  btnOpenUrl.href = shortUrl;
  btnShareUrl.hidden = typeof navigator.share !== "function";

  resultCreatedLabel.textContent = `Erstellt am ${formatDateTime(linkObj.createdAtMs)}`;
  resultClicksChip.textContent = formatClicks(linkObj.clicks);

  if (linkObj.expiresAtMs) {
    const expired = isExpired(linkObj.expiresAtMs);
    resultExpiryChip.textContent = expired
      ? `Abgelaufen (${formatDateTime(linkObj.expiresAtMs)})`
      : `Gültig bis ${formatDateTime(linkObj.expiresAtMs)}`;
    resultExpiryChip.classList.toggle("meta-chip-expired", expired);
  } else {
    resultExpiryChip.textContent = "Läuft nie ab";
    resultExpiryChip.classList.remove("meta-chip-expired");
  }

  resultTargetChip.textContent = `Ziel: ${linkObj.url.replace(/^https?:\/\//i, "")}`;
  resultTargetChip.title = linkObj.url;

  renderActiveQr();
}

function renderHistory() {
  historyCount.textContent = String(state.history.length);

  if (!state.history.length) {
    historyList.innerHTML = `
      <div class="history-empty">
        Noch keine Links in diesem Browser erstellt. Alle deine erstellten Kurzlinks erscheinen automatisch hier inklusive Live-Klick-Zähler.
      </div>
    `;
    return;
  }

  historyList.innerHTML = "";
  for (const item of state.history) {
    const shortUrl = formatShortUrl(item.slug);
    const expired = isExpired(item.expiresAtMs);

    const row = document.createElement("article");
    row.className = "history-item";

    const main = document.createElement("div");
    main.className = "history-main";

    const slugRow = document.createElement("div");
    slugRow.className = "history-slug-row";

    const linkEl = document.createElement("a");
    linkEl.className = "history-short";
    linkEl.href = shortUrl;
    linkEl.target = "_blank";
    linkEl.rel = "noopener noreferrer";
    linkEl.textContent = `url.worldbereiser.de/${item.slug}`;

    const clicksBadge = document.createElement("span");
    clicksBadge.className = "status-badge is-live";
    clicksBadge.textContent = formatClicks(item.clicks);

    const expiryBadge = document.createElement("span");
    expiryBadge.className = `status-badge${expired ? " is-expired" : ""}`;
    expiryBadge.textContent = item.expiresAtMs
      ? expired
        ? "Abgelaufen"
        : `Bis ${formatDateTime(item.expiresAtMs)}`
      : "Dauerhaft";

    slugRow.append(linkEl, clicksBadge, expiryBadge);

    const targetEl = document.createElement("div");
    targetEl.className = "history-target";
    targetEl.textContent = item.url;
    targetEl.title = item.url;

    main.append(slugRow, targetEl);

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-secondary btn-sm";
    copyBtn.textContent = "Kopieren";
    copyBtn.addEventListener("click", () => copyText(shortUrl, "Kurzlink kopiert"));

    const qrBtn = document.createElement("button");
    qrBtn.type = "button";
    qrBtn.className = "btn btn-ghost btn-sm";
    qrBtn.textContent = "QR";
    qrBtn.addEventListener("click", () => {
      renderActiveResult(item);
      document.getElementById("result-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    const statsBtn = document.createElement("button");
    statsBtn.type = "button";
    statsBtn.className = "btn btn-ghost btn-sm";
    statsBtn.textContent = "Stats";
    statsBtn.addEventListener("click", () => {
      switchTab("lookup");
      inputLookup.value = item.slug;
      performLookup(item.slug);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-ghost btn-sm";
    delBtn.title = "Aus lokalem Verlauf entfernen";
    delBtn.setAttribute("aria-label", `${item.slug} aus lokalem Verlauf entfernen`);
    delBtn.textContent = "×";
    delBtn.addEventListener("click", () => removeFromHistory(item.slug));

    actions.append(copyBtn, qrBtn, statsBtn, delBtn);
    row.append(main, actions);
    historyList.append(row);
  }
}

// --- Firestore Operations ---

async function fetchLinkBySlug(slug) {
  const db = await getDb();
  const ref = doc(db, "links", slug);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return docToLinkObj(slug, snap.data());
}

async function syncHistoryFromFirestore(showFeedback = false) {
  if (!state.history.length) return;
  btnRefreshHistory.disabled = true;
  try {
    const updated = await Promise.all(
      state.history.map(async (item) => {
        try {
          const fresh = await fetchLinkBySlug(item.slug);
          return fresh || item;
        } catch {
          return item;
        }
      })
    );
    state.history = updated;
    saveHistory();
    renderHistory();

    if (state.activeLink) {
      const freshActive = updated.find((i) => i.slug === state.activeLink.slug);
      if (freshActive) renderActiveResult(freshActive);
    }
    if (showFeedback) showToast("Klick-Zähler aktualisiert");
  } finally {
    btnRefreshHistory.disabled = false;
  }
}

async function checkSlugAvailability(rawSlug) {
  const slug = normalizeSlugInput(rawSlug);
  if (!slug) {
    slugStatus.textContent = "";
    delete slugStatus.dataset.state;
    return;
  }

  const validationError = validateSlug(slug);
  if (validationError) {
    slugStatus.textContent = validationError;
    slugStatus.dataset.state = "invalid";
    return;
  }

  slugStatus.textContent = "Verfügbarkeit wird geprüft…";
  delete slugStatus.dataset.state;

  try {
    const existing = await fetchLinkBySlug(slug);
    // Ensure input hasn't changed while awaiting
    if (normalizeSlugInput(inputSlug.value) !== slug) return;
    if (existing) {
      slugStatus.textContent = `„${slug}“ ist bereits vergeben – bitte anderen Slug wählen.`;
      slugStatus.dataset.state = "taken";
    } else {
      slugStatus.textContent = `url.worldbereiser.de/${slug} ist verfügbar ✓`;
      slugStatus.dataset.state = "available";
    }
  } catch {
    slugStatus.textContent = "";
    delete slugStatus.dataset.state;
  }
}

// --- Form Submission ---

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  formError.hidden = true;

  const { url, error: urlError } = normalizeTargetUrl(inputUrl.value);
  if (urlError) {
    formError.textContent = urlError;
    formError.hidden = false;
    inputUrl.focus();
    return;
  }

  const { date: expiryDate, error: expiryError } = computeExpiryDate();
  if (expiryError) {
    formError.textContent = expiryError;
    formError.hidden = false;
    return;
  }

  const customSlug = normalizeSlugInput(inputSlug.value);
  if (customSlug) {
    const slugErr = validateSlug(customSlug);
    if (slugErr) {
      formError.textContent = slugErr;
      formError.hidden = false;
      inputSlug.focus();
      return;
    }
  }

  btnShorten.disabled = true;
  btnShortenLabel.textContent = "Kurzlink wird erstellt…";

  try {
    const db = await getDb();
    const expiresAtValue = expiryDate ? Timestamp.fromDate(expiryDate) : null;
    let finalSlug = customSlug;

    if (finalSlug) {
      const existing = await fetchLinkBySlug(finalSlug);
      if (existing) {
        throw new Error("SLUG_TAKEN");
      }
      await setDoc(doc(db, "links", finalSlug), {
        url,
        slug: finalSlug,
        createdAt: serverTimestamp(),
        expiresAt: expiresAtValue,
        clicks: 0,
        lastClickedAt: null,
      });
    } else {
      // Auto-generate a unique random slug with collision retries
      let created = false;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateRandomSlug(attempt < 3 ? 6 : 8);
        if (RESERVED_SLUGS.has(candidate)) continue;
        try {
          const existing = await fetchLinkBySlug(candidate);
          if (existing) continue;
          await setDoc(doc(db, "links", candidate), {
            url,
            slug: candidate,
            createdAt: serverTimestamp(),
            expiresAt: expiresAtValue,
            clicks: 0,
            lastClickedAt: null,
          });
          finalSlug = candidate;
          created = true;
          break;
        } catch (err) {
          if (err?.code === "permission-denied") continue;
          throw err;
        }
      }
      if (!created) {
        throw new Error("RANDOM_FAILED");
      }
    }

    const linkObj = {
      slug: finalSlug,
      url,
      clicks: 0,
      createdAtMs: Date.now(),
      expiresAtMs: expiryDate ? expiryDate.getTime() : null,
      lastClickedAtMs: null,
    };

    upsertHistory(linkObj);
    renderActiveResult(linkObj);
    showToast("Kurzlink & QR-Code erstellt");

    // Reset slug field for next creation, keep URL visible until cleared or overwritten
    inputSlug.value = "";
    slugStatus.textContent = "";
    delete slugStatus.dataset.state;
  } catch (err) {
    console.error(err);
    if (err?.message === "SLUG_TAKEN" || err?.code === "permission-denied") {
      formError.textContent = customSlug
        ? `Der Wunsch-Slug „${customSlug}“ ist bereits vergeben oder nicht zulässig.`
        : "Der Link konnte wegen der Sicherheitsregeln nicht gespeichert werden. Bitte prüfe die URL.";
    } else if (err?.message === "RANDOM_FAILED") {
      formError.textContent = "Kein freier Zufalls-Slug gefunden – bitte versuche es erneut.";
    } else {
      formError.textContent = "Verbindung zu Firestore fehlgeschlagen. Bitte versuche es gleich erneut.";
    }
    formError.hidden = false;
  } finally {
    btnShorten.disabled = false;
    btnShortenLabel.textContent = "Kurzlink & QR-Code erzeugen";
  }
});

// --- Input & Control Listeners ---

inputSlug.addEventListener("input", () => {
  clearTimeout(state.slugCheckTimer);
  const val = inputSlug.value;
  if (!val.trim()) {
    slugStatus.textContent = "";
    delete slugStatus.dataset.state;
    return;
  }
  state.slugCheckTimer = setTimeout(() => checkSlugAvailability(val), 350);
});

btnRandomSlug.addEventListener("click", () => {
  const generated = generateRandomSlug(6);
  inputSlug.value = generated;
  checkSlugAvailability(generated);
});

expiryPills.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-expiry]");
  if (!btn) return;

  state.expiryMode = btn.dataset.expiry;
  for (const pill of expiryPills.querySelectorAll("[data-expiry]")) {
    const active = pill === btn;
    pill.classList.toggle("is-active", active);
    pill.setAttribute("aria-checked", String(active));
  }

  if (state.expiryMode === "custom") {
    customExpiryWrap.hidden = false;
    if (!inputExpiryCustom.value) {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const localIso = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      inputExpiryCustom.value = localIso;
    }
  } else {
    customExpiryWrap.hidden = true;
  }
});

btnCopyUrl.addEventListener("click", async () => {
  if (!state.activeLink) return;
  const ok = await copyText(formatShortUrl(state.activeLink.slug), "Kurzlink kopiert");
  if (ok) {
    const original = btnCopyUrl.innerHTML;
    btnCopyUrl.textContent = "Kopiert ✓";
    setTimeout(() => {
      btnCopyUrl.innerHTML = original;
    }, 1400);
  }
});

btnShareUrl.addEventListener("click", async () => {
  if (!state.activeLink || typeof navigator.share !== "function") return;
  try {
    await navigator.share({
      title: `Kurzlink: ${state.activeLink.slug}`,
      url: formatShortUrl(state.activeLink.slug),
    });
  } catch {
    // User cancelled share sheet
  }
});

btnRefreshResult.addEventListener("click", async () => {
  if (!state.activeLink) return;
  btnRefreshResult.disabled = true;
  try {
    const fresh = await fetchLinkBySlug(state.activeLink.slug);
    if (fresh) {
      renderActiveResult(fresh);
      upsertHistory(fresh);
      showToast(`Aktuell ${formatClicks(fresh.clicks)}`);
    }
  } finally {
    btnRefreshResult.disabled = false;
  }
});

// QR Studio Controls
qrSwatches.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-theme]");
  if (!btn) return;
  state.qrOptions.themeId = btn.dataset.theme;
  for (const sw of qrSwatches.querySelectorAll("[data-theme]")) {
    sw.classList.toggle("is-active", sw === btn);
  }
  renderActiveQr();
});

btnQrRounded.addEventListener("click", () => {
  state.qrOptions.rounded = !state.qrOptions.rounded;
  btnQrRounded.classList.toggle("is-active", state.qrOptions.rounded);
  btnQrRounded.setAttribute("aria-pressed", String(state.qrOptions.rounded));
  renderActiveQr();
});

btnQrLabel.addEventListener("click", () => {
  state.qrOptions.includeLabel = !state.qrOptions.includeLabel;
  btnQrLabel.classList.toggle("is-active", state.qrOptions.includeLabel);
  btnQrLabel.setAttribute("aria-pressed", String(state.qrOptions.includeLabel));
});

btnDownloadSvg.addEventListener("click", () => {
  if (!state.activeLink) return;
  const shortUrl = formatShortUrl(state.activeLink.slug);
  const svg = buildQrSvg(shortUrl, state.qrOptions);
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  triggerDownload(blob, `qr-${state.activeLink.slug}.svg`);
  showToast("QR-Code als SVG heruntergeladen");
});

btnDownloadPng.addEventListener("click", async () => {
  if (!state.activeLink) return;
  btnDownloadPng.disabled = true;
  try {
    const shortUrl = formatShortUrl(state.activeLink.slug);
    const blob = await buildQrPngBlob(shortUrl, {
      ...state.qrOptions,
      labelText: `url.worldbereiser.de/${state.activeLink.slug}`,
    });
    triggerDownload(blob, `qr-${state.activeLink.slug}.png`);
    showToast("QR-Code als PNG (1024 px) heruntergeladen");
  } catch (err) {
    console.error(err);
    showToast("PNG-Export fehlgeschlagen");
  } finally {
    btnDownloadPng.disabled = false;
  }
});

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Tabs & Lookup ---

function switchTab(name) {
  const isHistory = name === "history";
  tabHistory.classList.toggle("is-active", isHistory);
  tabHistory.setAttribute("aria-selected", String(isHistory));
  panelHistory.hidden = !isHistory;

  tabLookup.classList.toggle("is-active", !isHistory);
  tabLookup.setAttribute("aria-selected", String(!isHistory));
  panelLookup.hidden = isHistory;
}

tabHistory.addEventListener("click", () => switchTab("history"));
tabLookup.addEventListener("click", () => switchTab("lookup"));
btnRefreshHistory.addEventListener("click", () => syncHistoryFromFirestore(true));

function extractSlugFromLookup(raw) {
  let text = String(raw || "").trim();
  if (!text) return "";
  try {
    if (/^https?:\/\//i.test(text)) {
      text = new URL(text).pathname;
    }
  } catch {
    // treat as raw slug
  }
  return text.replace(/^\/+|\/+$/g, "").replace(/\+$/, "").toLowerCase();
}

async function performLookup(rawValue) {
  lookupError.hidden = true;
  lookupStatsGrid.hidden = true;
  lookupDetailBar.hidden = true;
  state.lookupLink = null;

  const slug = extractSlugFromLookup(rawValue);
  if (!slug || !SLUG_REGEX.test(slug)) {
    lookupError.textContent = "Bitte gib einen gültigen Slug oder eine url.worldbereiser.de-Adresse ein.";
    lookupError.hidden = false;
    return;
  }

  try {
    const link = await fetchLinkBySlug(slug);
    if (!link) {
      lookupError.textContent = `Für „/${slug}“ wurde kein Kurzlink gefunden.`;
      lookupError.hidden = false;
      return;
    }

    state.lookupLink = link;
    const expired = isExpired(link.expiresAtMs);

    statClicks.textContent = link.clicks.toLocaleString("de-DE");
    statStatus.textContent = expired ? "Abgelaufen" : "Aktiv";
    statStatus.style.color = expired ? "var(--accent-danger)" : "var(--accent-emerald-text)";
    statCreated.textContent = formatDateTime(link.createdAtMs);
    statExpiry.textContent = link.expiresAtMs ? formatDateTime(link.expiresAtMs) : "Nie";
    statTargetLink.href = link.url;
    statTargetLink.textContent = link.url;

    lookupStatsGrid.hidden = false;
    lookupDetailBar.hidden = false;
  } catch (err) {
    console.error(err);
    lookupError.textContent = "Statistik konnte nicht geladen werden.";
    lookupError.hidden = false;
  }
}

lookupForm.addEventListener("submit", (e) => {
  e.preventDefault();
  performLookup(inputLookup.value);
});

btnLookupLoadQr.addEventListener("click", () => {
  if (!state.lookupLink) return;
  renderActiveResult(state.lookupLink);
  document.getElementById("result-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
});

btnLookupCopy.addEventListener("click", () => {
  if (!state.lookupLink) return;
  copyText(formatShortUrl(state.lookupLink.slug), "Kurzlink kopiert");
});

// --- Initialization ---

renderPlaceholderQr();
renderHistory();

// Handle ?stats=<slug> (also triggered via /<slug>+)
const params = new URLSearchParams(window.location.search);
const initialStatsSlug = params.get("stats");
if (initialStatsSlug) {
  switchTab("lookup");
  inputLookup.value = initialStatsSlug;
  performLookup(initialStatsSlug);
}

// Refresh local history click counts from Firestore in background
if (state.history.length) {
  syncHistoryFromFirestore(false);
}
