# Würfelchronist

*Spielleiten mit echten Würfeln.* (englisch: Dice Chronicler)

Spielleiter-Werkzeug für **DSA5** und **D&D 2024**: Abenteuer vorbereiten, am Tisch leiten
(Proben, Kampf, spontane Szenen) und nachbereiten (Logbuch, Transkript). Läuft im Browser, auch
ohne Internet, und gleicht sich mit dem eigenen Server ab.

Die optionale **Würfelkamera** lernt die Würfel der Spieler, schlägt Werte vor und übernimmt sie
nach Bestätigung in Proben, Initiative, Angriff und Schaden. Sie unterstützt W4 bis W20 und
W100-Paare sowie Vorteil und Nachteil. Kamera und Anlernen bleiben lokal; die Kamera läuft beim
Wechsel zum Spieltisch weiter. Einrichtung und Grenzen stehen in der
[Anleitung zur Würfelkamera](docs/ANLEITUNG.md#würfelkamera).

- **Installation auf dem Server:** [docs/INSTALLATION.md](docs/INSTALLATION.md)
- **Anleitung für Spielleiter:** [docs/ANLEITUNG.md](docs/ANLEITUNG.md)

## Entwicklung

```sh
pnpm install
pnpm --filter @slz/server dev      # Server auf http://127.0.0.1:3000
pnpm --filter @slz/web dev         # Oberfläche mit Vite
pnpm test                          # Unit-Tests
pnpm typecheck
```

Ende-zu-Ende-Tests (Playwright) gegen einen frischen Server:

```sh
pnpm --filter @slz/web build
SLZ_DATA_DIR=/tmp/slz SLZ_WEB_ROOT=$PWD/apps/web/dist pnpm --filter @slz/server start &
npx playwright test -c e2e/playwright.config.ts
# gegen die Docker-Installation: SLZ_URL=https://localhost npx playwright test -c e2e/playwright.config.ts
```

Früherer Arbeitsname: SL-Zentrale. Technische Kennungen (Ordner, Paketnamen `@slz/…`, Datenbank- und
Exportformat `sl-zentrale`) bleiben aus Kompatibilitätsgründen so.

Aufbau: `packages/shared` (Datenmodell, Regeln, Parser), `apps/server` (Fastify, SQLite),
`apps/web` (React, IndexedDB), `data/` (Regeldaten: Optolith 1.5.2, SRD 5.2.1), `e2e/`.
