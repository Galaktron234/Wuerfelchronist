import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Würfelkamera mit simulierter Kamera: Statt einer echten Webcam liefert ein Canvas
 * ein Bild einer Würfelschale (Filz mit Rauschen, Würfel mit Schatten und Zahl).
 * Der Test steuert, was in der Schale liegt, und prüft die echte Erkennung im Browser.
 */

const BASE = process.env.SLZ_URL ?? 'http://127.0.0.1:3000';

interface W {
  x: number;
  y: number;
  r?: number;
  farbe: string;
  drehung?: number;
  zahl?: string;
}

/** Läuft vor dem Laden der Seite: ersetzt die Kamera durch eine gezeichnete Schale. */
function falscheKamera() {
  const B = 1280, H = 720;
  const c = document.createElement('canvas');
  c.width = B;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // Filzboden einmal mit Rauschen und leichtem Lichtverlauf erzeugen.
  const boden = ctx.createImageData(B, H);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < B; x++) {
      const i = (y * B + x) * 4, f = 1.05 - 0.12 * (x / B) - 0.05 * (y / H), n = (rnd() - 0.5) * 18;
      boden.data[i] = 34 * f + n;
      boden.data[i + 1] = 92 * f + n;
      boden.data[i + 2] = 58 * f + n;
      boden.data[i + 3] = 255;
    }
  }
  const w = window as unknown as { __schale: { wuerfel: W[]; hand: boolean } };
  w.__schale = { wuerfel: [], hand: false };
  const sechseck = (x: number, y: number, r: number, d: number) => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = d + (k * Math.PI) / 3;
      ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    ctx.closePath();
  };
  const zeichnen = () => {
    ctx.putImageData(boden, 0, 0);
    for (const d of w.__schale.wuerfel) {
      const r = d.r ?? 46;
      const g = ctx.createRadialGradient(d.x + r * 0.3, d.y + r * 0.35, r * 0.4, d.x + r * 0.3, d.y + r * 0.35, r * 1.4);
      g.addColorStop(0, 'rgba(0,0,0,0.32)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(d.x - r, d.y - r, r * 3, r * 3);
    }
    for (const d of w.__schale.wuerfel) {
      const r = d.r ?? 46, dr = d.drehung ?? 0;
      sechseck(d.x, d.y, r, dr);
      ctx.fillStyle = d.farbe;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = dr + Math.PI / 6 + (k * 2 * Math.PI) / 3;
        ctx.lineTo(d.x + r * 0.62 * Math.cos(a), d.y + r * 0.62 * Math.sin(a));
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f2efe6';
      ctx.font = `bold ${Math.round(r * 0.5)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.zahl ?? '20', d.x, d.y + 2);
    }
    if (w.__schale.hand) {
      ctx.fillStyle = '#d6aa8c';
      ctx.beginPath();
      ctx.ellipse(120, 380, 260, 110, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  zeichnen();
  setInterval(zeichnen, 66);
  const stream = c.captureStream(15);
  const md = navigator.mediaDevices;
  md.getUserMedia = async () => stream;
  md.enumerateDevices = async () => [{ deviceId: 'testkamera', groupId: 'g', kind: 'videoinput', label: 'Testkamera (simuliert)', toJSON: () => ({}) } as MediaDeviceInfo];
}

async function schale(page: Page, wuerfel: W[], hand = false) {
  await page.evaluate(([w, h]) => {
    (window as unknown as { __schale: { wuerfel: W[]; hand: boolean } }).__schale = { wuerfel: w as W[], hand: h as boolean };
  }, [wuerfel, hand] as const);
}

/** Würfel rollen lassen: ein paar Bilder in Bewegung, dann liegen sie still. */
async function rollen(page: Page, ende: W[], liegen: W[] = []) {
  for (let i = 0; i < 5; i++) {
    await schale(page, [...liegen, ...ende.map((d, k) => ({ ...d, x: 200 + i * 120 + k * 90, y: 160 + i * 50, drehung: i * 0.7 }))]);
    await page.waitForTimeout(90);
  }
  await schale(page, [...liegen, ...ende]);
}

test('Würfelkamera: einrichten, Wurf erkennen, Würfel zählen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(falscheKamera);
  await page.goto(BASE);
  await page.getByLabel('Benutzername').fill('galak');
  await page.getByLabel('Passwort').fill('geheim-1234');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Helden', exact: true }).click();
  await page.getByRole('tab', { name: 'Würfelkamera' }).click();
  await expect(page.getByRole('heading', { name: 'Würfelkamera', level: 1 })).toBeVisible();

  // Vor dem Start: Hinweis zur Kamera, keine Kamera an.
  await expect(page.getByText('Die Kamera ist aus.')).toBeVisible();
  await page.getByRole('button', { name: 'Kamera starten' }).click();
  const bild = page.getByRole('img', { name: /Kamerabild/ });
  await expect(bild).toBeVisible();
  await expect(page.getByRole('combobox', { name: /^Kamera/ })).toHaveValue('testkamera');

  // Schalenbereich ziehen.
  const box = (await bild.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.06, box.y + box.height * 0.06);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.94, box.y + box.height * 0.94, { steps: 4 });
  await page.mouse.up();
  await page.getByText('Bereich genau einstellen (in %)').click();
  await expect(page.getByLabel('Links')).toHaveValue('6');
  await expect(page.getByLabel('Breite')).toHaveValue('88');

  // Leere Schale aufnehmen.
  await page.getByRole('button', { name: 'Leere Schale aufnehmen' }).click();
  await expect(page.getByText('Leere Schale aufgenommen.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Bereit. Würfle in die Schale.' })).toBeVisible();

  // Einmessen: zuerst mit zwei Würfeln (abgelehnt), dann mit einem.
  await rollen(page, [{ x: 500, y: 360, farbe: '#b8232a' }, { x: 800, y: 400, farbe: '#b8232a' }]);
  await expect(page.getByRole('status').filter({ hasText: '2 Würfel erkannt' })).toBeVisible();
  await page.getByRole('button', { name: 'Einen W20 einmessen' }).click();
  await expect(page.getByText('Bitte genau einen Würfel in die Schale legen (gefunden: 2).')).toBeVisible();
  await schale(page, []);
  await expect(page.getByRole('status').filter({ hasText: 'Schale ist leer.' })).toBeVisible();
  await rollen(page, [{ x: 640, y: 360, farbe: '#b8232a' }]);
  await expect(page.getByRole('status').filter({ hasText: '1 Würfel erkannt' })).toBeVisible();
  await page.getByRole('button', { name: 'Einen W20 einmessen' }).click();
  await expect(page.getByText('Würfelgröße eingemessen.')).toBeVisible();

  // DSA: zweiter W20 kommt dazu, der erste bleibt liegen.
  const erster: W = { x: 640, y: 360, farbe: '#b8232a' };
  await rollen(page, [{ x: 380, y: 250, farbe: '#b8232a', drehung: 0.3, zahl: '7' }], [erster]);
  await expect(page.getByRole('status').filter({ hasText: '2 Würfel erkannt, davon 1 neu' })).toBeVisible();

  // Drei W20 auf einmal, zwei davon berühren sich.
  await schale(page, []);
  await expect(page.getByRole('status').filter({ hasText: 'Schale ist leer.' })).toBeVisible();
  await rollen(page, [
    { x: 300, y: 420, farbe: '#2b47b8', zahl: '3' },
    { x: 700, y: 330, farbe: '#2b47b8', zahl: '14' },
    { x: 783, y: 352, farbe: '#2b47b8', drehung: 0.45, zahl: '9' },
  ]);
  await expect(page.getByRole('status').filter({ hasText: /^3 Würfel erkannt$/ })).toBeVisible();
  const liste = page.getByRole('listitem', { name: /Wurf um .*: 3 Würfel/ });
  await expect(liste.first()).toBeVisible();
  await expect(liste.first().locator('img')).toHaveCount(3);

  // Eine Hand greift in die Schale und bleibt liegen.
  await schale(page, [], true);
  await expect(page.getByRole('status').filter({ hasText: /Hand/ })).toBeVisible();
  await schale(page, []);
  await expect(page.getByRole('status').filter({ hasText: 'Schale ist leer.' })).toBeVisible();

  // Schwarzer und gelber Würfel.
  await rollen(page, [{ x: 400, y: 300, farbe: '#161616' }, { x: 900, y: 450, farbe: '#e0bc2c', zahl: '11' }]);
  await expect(page.getByRole('status').filter({ hasText: /^2 Würfel erkannt$/ })).toBeVisible();

  await page.screenshot({ path: 'e2e/out/wuerfelkamera.png', fullPage: true });

  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const schwer = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(schwer.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

  // Einstellungen bleiben nach dem Neuladen erhalten, die Kamera startet nicht von selbst.
  await page.reload();
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Helden', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Würfelkamera', level: 1 })).toBeVisible();
  await expect(page.getByText('Die Kamera ist aus.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Neu aufnehmen' })).toBeDisabled();
  await page.getByRole('button', { name: 'Kamera starten' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bereit. Würfle in die Schale.' })).toBeVisible();
  await page.getByRole('button', { name: 'Kamera aus' }).click();
  await expect(page.getByText('Die Kamera ist aus.')).toBeVisible();
});
