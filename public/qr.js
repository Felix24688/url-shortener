// High-contrast SVG & 1024px PNG QR code renderer powered by vendored qrcode-generator

export const QR_THEMES = {
  classic: {
    id: "classic",
    label: "Klassisch",
    fg: "#0b0d11",
    bg: "#ffffff",
  },
  nightSand: {
    id: "nightSand",
    label: "Nacht & Sand",
    fg: "#eae0d0",
    bg: "#0e131d",
  },
  ocean: {
    id: "ocean",
    label: "Ozean",
    fg: "#0c4a6e",
    bg: "#ffffff",
  },
  inverted: {
    id: "inverted",
    label: "Dark Mode",
    fg: "#f7f8fa",
    bg: "#06080c",
  },
};

/**
 * Generates the QR matrix using global `qrcode` from vendor/qrcode.js.
 * Error correction level 'M' balances density and scannability cleanly.
 */
function createQrMatrix(text) {
  if (typeof window.qrcode !== "function") {
    throw new Error("QR-Code-Bibliothek wurde nicht geladen.");
  }
  const qr = window.qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  return qr;
}

/**
 * Builds a crisp, standalone SVG string for the given URL and style options.
 */
export function buildQrSvg(text, options = {}) {
  const theme = QR_THEMES[options.themeId] || QR_THEMES.classic;
  const rounded = Boolean(options.rounded);
  const quietZone = 4;
  const moduleSize = 10;

  const qr = createQrMatrix(text);
  const count = qr.getModuleCount();
  const totalModules = count + quietZone * 2;
  const size = totalModules * moduleSize;

  const isFinderArea = (r, c) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= count - 7) ||
    (r >= count - 7 && c < 7);

  const shapes = [];
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (!qr.isDark(r, c)) continue;
      const x = (c + quietZone) * moduleSize;
      const y = (r + quietZone) * moduleSize;
      if (rounded && !isFinderArea(r, c)) {
        const cx = x + moduleSize / 2;
        const cy = y + moduleSize / 2;
        shapes.push(`<circle cx="${cx}" cy="${cy}" r="${(moduleSize * 0.45).toFixed(2)}"/>`);
      } else {
        const rx = rounded ? 2.2 : 0;
        shapes.push(
          rx > 0
            ? `<rect x="${x}" y="${y}" width="${moduleSize}" height="${moduleSize}" rx="${rx}"/>`
            : `<rect x="${x}" y="${y}" width="${moduleSize}" height="${moduleSize}"/>`
        );
      }
    }
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="QR-Code für ${escapeXml(text)}">`,
    `<rect width="100%" height="100%" fill="${theme.bg}"/>`,
    `<g fill="${theme.fg}">${shapes.join("")}</g>`,
    `</svg>`,
  ].join("");
}

/**
 * Renders a high-resolution PNG Blob (1024x1024, optionally with clean URL label).
 */
export async function buildQrPngBlob(text, options = {}) {
  const theme = QR_THEMES[options.themeId] || QR_THEMES.classic;
  const rounded = Boolean(options.rounded);
  const includeLabel = Boolean(options.includeLabel);
  const labelText = options.labelText || text.replace(/^https?:\/\//i, "");

  const width = 1024;
  const footerHeight = includeLabel ? 112 : 0;
  const height = width + footerHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  const qr = createQrMatrix(text);
  const count = qr.getModuleCount();
  const quietZone = 4;
  const totalModules = count + quietZone * 2;
  const cell = width / totalModules;

  const isFinderArea = (r, c) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= count - 7) ||
    (r >= count - 7 && c < 7);

  ctx.fillStyle = theme.fg;
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (!qr.isDark(r, c)) continue;
      const x = (c + quietZone) * cell;
      const y = (r + quietZone) * cell;

      if (rounded && !isFinderArea(r, c)) {
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (rounded) {
        drawRoundedRect(ctx, x, y, cell + 0.35, cell + 0.35, cell * 0.24);
        ctx.fill();
      } else {
        // +0.4 prevents sub-pixel hairlines between adjacent dark modules
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cell + 0.4), Math.ceil(cell + 0.4));
      }
    }
  }

  if (includeLabel) {
    ctx.fillStyle = theme.fg;
    ctx.globalAlpha = 0.88;
    ctx.font = '600 34px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const clipped = labelText.length > 36 ? `${labelText.slice(0, 35)}…` : labelText;
    ctx.fillText(clipped, width / 2, width + footerHeight * 0.42);
    ctx.globalAlpha = 1;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG konnte nicht erstellt werden."));
    }, "image/png");
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
