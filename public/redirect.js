import {
  getFirestore,
  doc,
  getDoc,
  updateDoc,
  increment,
  serverTimestamp,
} from "/vendor/firebase/firebase-firestore-lite.js";
import { initProtectedFirebaseApp } from "/firebase-config.js";

const loadingEl = document.getElementById("state-loading");
const loadingSubEl = document.getElementById("loading-sub");
const errorEl = document.getElementById("state-error");
const errorBadgeEl = document.getElementById("error-badge");
const errorTitleEl = document.getElementById("error-title");
const errorDescEl = document.getElementById("error-desc");

function showError(badge, title, desc) {
  loadingEl.hidden = true;
  errorBadgeEl.textContent = badge;
  errorTitleEl.textContent = title;
  errorDescEl.textContent = desc;
  errorEl.hidden = false;
  document.title = `${title} – url.worldbereiser.de`;
}

function isSafeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function runRedirect() {
  const rawPath = window.location.pathname.replace(/^\/+|\/+$/g, "");
  if (!rawPath) {
    window.location.replace("/");
    return;
  }

  // Classic "+" preview trick: /my-slug+ opens the stats & target preview without counting a click
  if (rawPath.endsWith("+")) {
    const cleanSlug = decodeURIComponent(rawPath.slice(0, -1)).trim().toLowerCase();
    window.location.replace(`/?stats=${encodeURIComponent(cleanSlug)}`);
    return;
  }

  const slug = decodeURIComponent(rawPath).trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(slug)) {
    showError("Ungültiger Link", "Kurzlink nicht gefunden", `Der Pfad „/${rawPath}“ ist kein gültiger Kurzlink.`);
    return;
  }

  try {
    const app = await initProtectedFirebaseApp();
    const db = getFirestore(app);
    const ref = doc(db, "links", slug);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      showError("404", "Kurzlink nicht gefunden", `Für „/${slug}“ existiert aktuell keine Weiterleitung.`);
      return;
    }

    const data = snap.data();

    // Check expiration
    if (data.expiresAt) {
      const expDate = typeof data.expiresAt.toDate === "function"
        ? data.expiresAt.toDate()
        : new Date(data.expiresAt);
      if (expDate.getTime() <= Date.now()) {
        const formatted = expDate.toLocaleString("de-DE", {
          dateStyle: "medium",
          timeStyle: "short",
        });
        showError(
          "Abgelaufen",
          "Dieser Kurzlink ist abgelaufen",
          `Der Link „/${slug}“ war bis zum ${formatted} gültig und leitet nicht mehr weiter.`
        );
        return;
      }
    }

    if (!isSafeHttpUrl(data.url)) {
      showError("Ungültig", "Zieladresse nicht sicher", "Die hinterlegte Ziel-URL konnte nicht geöffnet werden.");
      return;
    }

    loadingSubEl.textContent = `Du wirst weitergeleitet zu ${new URL(data.url).hostname}…`;

    // Atomically increment click counter (with short safety timeout so slow networks never block redirect)
    try {
      await Promise.race([
        updateDoc(ref, {
          clicks: increment(1),
          lastClickedAt: serverTimestamp(),
        }),
        new Promise((resolve) => setTimeout(resolve, 650)),
      ]);
    } catch {
      // Never block user navigation if click tracking fails
    }

    window.location.replace(data.url);
  } catch (err) {
    console.error(err);
    const msg = String(err?.message || "");
    if (msg.includes("appCheck") || msg.includes("recaptcha") || err?.code === "permission-denied") {
      showError(
        "Sicherheitsprüfung",
        "Bot-Schutz konnte nicht bestätigt werden",
        "Bitte lade die Seite neu oder erlaube den Sicherheits-Check für url.worldbereiser.de."
      );
      return;
    }
    showError(
      "Verbindungsfehler",
      "Kurzlink konnte nicht geladen werden",
      "Bitte prüfe deine Internetverbindung und versuche es erneut."
    );
  }
}

runRedirect();
