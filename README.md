# SestraMedi

AI medicinska sestra za starije osobe: pamti šta je lekar rekao, pravi raspored lekova i aktivnosti,
podseća i objašnjava medicinske izraze iz nalaza, običnim jezikom, glasom i kroz chat.
Android i iOS, srpski (latinica) i engleski. Jedan pacijent, jedan korisnik, jedna instalacija.

## Pravila proizvoda

- **Lokalno prvo.** Dokumenti i zdravstveni podaci ostaju na telefonu i ne napuštaju ga bez izričite saglasnosti. Baza je šifrovana (SQLCipher); fajlovi dokumenata i snimaka su za sada zaštićeni samo izolacijom aplikacije, šifrovanje fajlova je u izradi.
- **Cloud je korisnikov.** Opciona šifrovana kopija ide u korisnikov iCloud ili Google Drive, nikad na naš server.
- **Hibridni AI.** Tekst se čita na telefonu; u cloud model ide samo tekst bez imena, JMBG i LBO broja, uz saglasnost.
- **Nije medicinsko sredstvo.** Bez medicinskog mišljenja, tumačenja simptoma i promene terapije; tada upućuje na lekara i nudi logistiku (zakazivanje, ime lekara, ustanova).
- **Chat je glavni ekran**, sve ostalo je u hamburger meniju.

Detalji: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PRIVACY.md](docs/PRIVACY.md), [docs/AI-SAFETY.md](docs/AI-SAFETY.md).

## Pokretanje

```bash
npm install
npm test            # testovi za uklanjanje identifikatora i granice sestre
npm run typecheck
npm run android        # development build u emulatoru ili na telefonu (SQLCipher ne radi u Expo Go)
npx expo start         # posle prvog builda: izmene bez novog builda, taster "a"
```

Builds za prodavnice: `npx eas-cli@latest build`.

## Struktura

```
src/app/                 ekrani (Expo Router): chat, meni, privatnost, jezik, sekcije
src/features/nurse/      granice sestre (safety.ts), odgovori, prompt za cloud model
src/features/privacy/    saglasnosti, uklanjanje identifikatora (redact.ts)
src/data/db.ts           šifrovana SQLite baza (SQLCipher), ključ u Keychain/Keystore
src/i18n/                SR/EN tekstovi
tests/                   node:test testovi za čiste module
```
