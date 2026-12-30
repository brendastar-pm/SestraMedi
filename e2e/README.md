# Testovi ekrana (Android emulator)

Scenariji iz plana testiranja koje izvršava [Maestro](https://docs.maestro.dev): otvaraju Amivu, dodaju
izmišljene dokumente, potvrđuju terapiju, pišu Mili. Ime svakog scenarija počinje oznakom iz tabele sa test case-evima.

- `flows/`: scenariji. `common/`: koraci koje dele.
- `alarms/`: priprema za alarme. Sam alarm proverava `run.sh`, sa ugašenim ekranom.
- `documents/`: izmišljeni primeri dokumenata. Rokovi u njima važe do početka marta 2027, posle ih treba zameniti.

## Pokretanje

Na GitHub-u: Actions › „Testovi ekrana“ › Run workflow. Traje oko 15 minuta, ili 30 kad se aplikacija pravi iznova.

Na računaru, sa uključenim **emulatorom** i instaliranom Amivom: `e2e/run.sh`, samo ekrani `e2e/run.sh flows`,
samo alarmi `e2e/run.sh alarms`. Svaki scenario briše podatke Amive, pa skripta odbija pravi telefon.

## Kad test padne

U izveštaju `rezultati-android-34` stoje slika ekrana i log za svaki neuspeli korak. Test se ne prilagođava
grešci u aplikaciji: ostaje crven dok se greška ne ispravi. Ako je promenjen tekst na ekranu, to prvo javi
`npm test` (`tests/plan-screens.test.ts`).

## Šta emulator ne može

Kamera i papir, glas, TalkBack sa pravim korisnikom, Xiaomi štednja baterije i noć mirovanja proveravaju se na telefonu.
