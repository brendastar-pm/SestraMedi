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

## Šifrovanje

- **Baza** (SQLCipher, ključ u Keystore/Keychain): terapija, termini, uputi, pitanja, prepoznat tekst dokumenata.
- **Fajlovi** (slike i PDF dokumenata, slike stranica, snimljeni odgovori): AES-256-GCM, svaki fajl sa svojim slučajnim IV (96 bita) i oznakom autentičnosti (128 bita); format `AMV1 | IV | šifrovani tekst | oznaka` (`src/features/privacy/sealed.ts`, `vault.ts`). Izmenjen ili tuđ fajl se ne otvara.
- **Ključ za fajlove** se pravi na telefonu i čuva samo u Android Keystore / iOS Keychain (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`): ne ide u rezervnu kopiju i ne prelazi na drugi uređaj. „Obriši sve podatke“ briše i ključ.
- **Dešifrovana kopija** postoji samo u kešu aplikacije (`cache/plain`), dok se fajl prikazuje ili pušta, i briše se kad aplikacija ode u pozadinu i pri svakom pokretanju. Izuzetak: kad korisnik otvori fajl u drugoj aplikaciji na telefonu, kopija ostaje dok se Amiva ponovo ne otvori.
- **Privremeni fajlovi** (kamera, birač fajlova, čitanje teksta, PDF stranice, nedovršeno diktiranje) briše se pri pokretanju; novi dokument se čita u kešu, a u trajnu memoriju ide samo šifrovan.
- **Prelazak**: fajlovi sačuvani pre šifrovanja šifruju se sami pri prvom pokretanju nove verzije (prikazuje se napredak); postupak se može ponoviti bez štete.
- **Brzina** (emulator, Apple M-serija): dokument od 3 fotografije (4,8 MB) šifruje se za ~0,2 s i otvara za ~0,08 s; snimak od 2 minuta (3,8 MB) ~0,02 s. Na slabijem telefonu (npr. Redmi 8) očekujemo do ~1 s; proveriti na uređaju.
