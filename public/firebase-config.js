// Runtime Firebase config loader via Firebase Hosting's reserved /__/firebase/init.json endpoint
// Keeps repository free of hardcoded API keys while working on custom domain, web.app, and Firebase Hosting emulator.
let cachedConfigPromise = null;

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
