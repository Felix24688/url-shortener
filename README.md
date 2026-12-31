# WOrLdBEReiser URL Shortener

URL-Shortener & QR-Code-Generator für **https://url.worldbereiser.de** – gehostet im kostenlosen **Firebase Spark Free Tier** (Firebase Hosting + Cloud Firestore).

## Features
- **Kurzlinks auf eigener Domain**: `https://url.worldbereiser.de/<slug>`
- **Wunsch-Slugs** mit Live-Verfügbarkeitsprüfung oder automatischem Zufallscode
- **Ablaufdatum**: Nie, 24 Stunden, 7 Tage, 30 Tage oder benutzerdefiniertes Datum (wird bei Weiterleitung geprüft)
- **Live-Klick-Zähler**: Atomares Hochzählen bei jeder Weiterleitung + Verlauf & Statistik-Prüfung (Tipp: `/<slug>+` zeigt Ziel & Klicks ohne Weiterleitung)
- **QR-Code-Studio**: 4 kontrastreiche Designs, eckige oder abgerundete Module, direkter Export als **PNG (1024 px)** und **SVG (Vektor)**
- **Kopier- & Teilen-Buttons** sowie lokale Link-Historie

## Architektur
- **Frontend**: Reines HTML, CSS und ES-Module (`public/`), vendored `qrcode-generator` ohne externe QR-APIs
- **Datenbank**: Cloud Firestore (`links/{slug}`) in `europe-west3` mit gehärteten `firestore.rules` (kein öffentliches `list`, kein `delete`, strikte HTTP(S)- & Self-Loop-Validierung, atomare `+1`-Klick-Updates)
- **Routing**: Firebase Hosting liefert `index.html` auf `/` und leitet alle übrigen Pfade via Rewrite auf die schlanke `redirect.html` weiter

## Deployment

```bash
npx -y firebase-tools@latest deploy --only firestore,hosting --project url-worldbereiser --non-interactive
```

## Hosting & DNS
- **Firebase-Projekt:** `url-worldbereiser`
- **Firebase Hosting URL:** https://url-worldbereiser.web.app
- **Custom Domain:** https://url.worldbereiser.de (via Cloudflare DNS)
