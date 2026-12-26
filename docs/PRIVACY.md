# Privatnost i GDPR

Zdravstveni podaci su posebna kategorija (čl. 9 GDPR; srpski Zakon o zaštiti podataka o ličnosti).
Osnov obrade je izričita saglasnost, posebno za svaku svrhu. Sve je isključeno dok korisnik ne kaže da.

| Funkcija | Član GDPR | Gde u kodu | Faza |
| --- | --- | --- | --- |
| Saglasnosti po svrsi (zdravstveni podaci, AI cloud, cloud kopija, statistika), povlačenje jednim dodirom | 6, 7, 9 | `features/privacy/consent.ts`, `app/privacy.tsx` | osnova |
| Brisanje svih podataka | 17 | `data/db.ts` `deleteAllData` | osnova, sa fajlovima dokumenata (cloud: TODO) |
| Pregled svih podataka | 15 | `app/privacy.tsx` | 1 |
| Izvoz (PDF + JSON/ZIP sa originalima) | 20 | | 1 |
| Čuvanje dokumenata samo uz saglasnost za zdravstvene podatke; brisanje pojedinačnog dokumenta | 7, 9, 17 | `features/documents` | 1 |
| Stavke terapije čuvaju se u šifrovanoj bazi; brišu se zajedno sa dokumentom iz kog su pročitane i pri brisanju svih podataka | 5, 17 | `features/therapy`, `data/db.ts` | 1 |
| Pitanja za lekara i odgovori čuvaju se u šifrovanoj bazi; brišu se sa dokumentom iz kog su nastala i pri brisanju svih podataka | 5, 17 | `features/questions` | 1 |
| Termini i ispravke roka važenja uputa čuvaju se u šifrovanoj bazi. „Otvori u mapama“ šalje Google mapama samo naziv i adresu ustanove, i to tek posle dodira i obaveštenja | 5, 13 | `features/appointments` | 1 |
| Glasovni snimci odgovora lekara: mikrofon se traži tek kad korisnik pokrene snimanje, uz podsetnik da pita lekara za pristanak; snimak je samo u privatnoj fascikli aplikacije, ne šalje se i ne pretvara u tekst; briše se sa pitanjem, sa dokumentom iz kog je pitanje nastalo i pri brisanju svih podataka | 5, 6, 17 | `features/questions/recordings.ts` | 1 |
| Podsetnici za terapiju: lokalna obaveštenja zakazana na telefonu (Android alarm clock), bez push servera; tekst sadrži naziv i dozu leka, na zaključanom ekranu sakriven (PRIVATE) | 5, 25 | `features/therapy/notify.ts` | 1 |
| Tekst iz snimljenog odgovora: pravi se na telefonu (whisper.cpp, višejezički model `ggml-small-q5_1`, ~181 MB, jezik postavljen na srpski); snimak i tekst ne napuštaju telefon. Jedini mrežni zahtev je jednokratno preuzimanje modela sa zvanične stranice whisper.cpp modela (Hugging Face), tek posle potvrde korisnika, uz proveru SHA-256; zahtev ne sadrži nikakve podatke korisnika. Tekst se briše sa snimkom, pitanjem i „Obriši sve podatke“; model se briše na stranici Privatnost | 5, 9, 25 | `features/questions/whisper.ts` | 1 |
| Glasovni unos (poruka u razgovoru, uput): mikrofon radi samo dok korisnik drži snimanje uključenim (vidljiv brojač); snimak je privremeni WAV u kešu aplikacije, pretvara se u tekst na telefonu istim modelom i briše odmah posle toga; tekst ide samo u polje za unos, koje korisnik proverava pre slanja ili čuvanja | 5, 9, 25 | `components/useDictation.ts` | 1 |
| Uputi upisani ručno ili glasom: čuvaju se kao tekstualni dokument i potvrđena polja (`referral_fields`) u šifrovanoj bazi na telefonu; brišu se sa dokumentom i pri „Obriši sve podatke“ | 5, 17 | `features/appointments/store.ts` | 1 |
| Ispravka pogrešno pročitanih podataka | 16 | | 1 |
| Rok čuvanja i automatsko brisanje | 5(1)(e) | | 2 |
| Dnevnik slanja van telefona | 5(2), 15 | tabela `disclosure_log` | 3 |
| Pauza AI obrade bez brisanja | 18, 21 | | 3 |

Pre objave, van koda: DPIA, evidencija obrade, ugovor o obradi sa AI provajderom (nulto čuvanje podataka;
Claude API trenutno nema EU obradu, pa treba standardne ugovorne klauzule ili EU provajder), politika privatnosti SR/EN,
procedura za povredu podataka (72 sata), pravni subjekt kao rukovalac.

## Šifrovanje: trenutno stanje

- Šifrovana je baza (SQLCipher, ključ u Keystore/Keychain): terapija, termini, uputi, pitanja, prepoznat tekst dokumenata.
- Fajlovi dokumenata (slike, PDF) i glasovni snimci za sada nisu šifrovani. Štiti ih izolacija aplikacije (druge aplikacije ne mogu da ih čitaju) i `allowBackup: false`. Šifrovanje fajlova (AES-256-GCM, ključ u secure-store) je sledeći korak.
- Tekst na stranici Privatnost to tačno kaže i biće promenjen tek kad i fajlovi budu šifrovani.
