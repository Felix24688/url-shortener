import { initializeApp, getApps } from "/vendor/firebase/firebase-app.js";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "/vendor/firebase/firebase-app-check.js";

// Public reCAPTCHA Enterprise site key restricted to url.worldbereiser.de (+ Firebase hosting domains)
export const RECAPTCHA_ENTERPRISE_SITE_KEY = "6Ld4KVYuAAAAAH0bv09rtF4V8_f9sdUO-4M7msTP";

// Runtime Firebase config loader via Firebase Hosting's reserved /__/firebase/init.json endpoint
// Keeps repository free of hardcoded API keys while working on custom domain, web.app, and Firebase Hosting emulator.
let cachedConfigPromise = null;
let cachedAppPromise = null;

export function loadFirebaseConfig() {
  if (!cachedConfigPromise) {
    cachedConfigPromise = fetch("/__/firebase/init.json", { cache: "default" })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Firebase-Konfiguration konnte nicht geladen werden (HTTP ${res.status}).`);
        }
        return res.json();
      })
      .catch((err) => {
        cachedConfigPromise = null;
        throw err;
      });
  }
  return cachedConfigPromise;
}

/**
 * Initializes the Firebase app once and attaches Firebase App Check (reCAPTCHA Enterprise)
 * so every Firestore request automatically includes a valid X-Firebase-AppCheck token.
 */
export function initProtectedFirebaseApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = loadFirebaseConfig()
      .then((config) => {
        const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY),
          isTokenAutoRefreshEnabled: true,
        });
        return app;
      })
      .catch((err) => {
        cachedAppPromise = null;
        throw err;
      });
  }
  return cachedAppPromise;
}

// Public canonical shortener base URL shown in generated links and QR codes
export const SHORT_DOMAIN = "https://url.worldbereiser.de";

// Reserved slugs that must never collide with static routes or system paths
export const RESERVED_SLUGS = new Set([
  "index",
  "404",
  "assets",
  "api",
  "stats",
  "admin",
  "favicon",
  "robots",
  "sitemap",
  "manifest",
  "app",
  "login",
  "privacy",
  "impressum",
  "redirect",
  "vendor",
]);

export const SELF_HOSTS = new Set([
  "url.worldbereiser.de",
  "www.url.worldbereiser.de",
  "url-worldbereiser.web.app",
  "url-worldbereiser.firebaseapp.com",
]);
