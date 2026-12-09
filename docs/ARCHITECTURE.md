# Arhitektura

Jedan paket na telefonu: chat je ulaz u sve, moduli rade lokalno, a dva cloud servisa se koriste samo uz saglasnost.

| Deo | Gde radi | Status |
| --- | --- | --- |
| Chat sa sestrom (tekst, glas, prilozi, emoji/GIF kao signal raspoloženja, podsetnici kao kartice) | telefon | osnova |
| Granice sestre (`safety.ts`) | telefon | gotovo, sa testovima |
| Uklanjanje identifikatora (`redact.ts`) | telefon | gotovo, sa testovima |
| Šifrovana baza (SQLCipher, ključ u Keychain/Keystore) | telefon | osnova |
| Centar za privatnost (saglasnosti, brisanje) | telefon | osnova |
| Raspored lekova i aktivnosti, preračun posle preskočene doze | telefon | faza 2 |
| Kalendar telefona (expo-calendar) i alarmi (expo-notifications, `alarmClock` na Androidu) | telefon | faza 2 |
| Upload dokumenata (kamera, galerija, PDF) i OCR (ML Kit, na telefonu); čitanje vrste, datuma, lekara, ustanove i lekova (`features/documents`) | telefon | faza 1: osnova (latinica; ćirilica i šifrovanje fajlova: TODO) |
| Terapija iz dokumenata (lekovi, ishrana, aktivnost, praćenje, ostalo), svaka stavka vezana za dokument, lekara, datum i dijagnozu (doslovno); predlog dnevnog rasporeda samo po uputstvima lekara, fleksibilne stavke mogu da se pomere (`features/therapy`) | telefon | faza 1: osnova (pravila nad OCR tekstom; podsetnici/alarmi: TODO) |
| Merenja (EKG, Holter, spirometrija, gasne analize, UZ, RTG/CT): vrsta dokumenta, odštampane vrednosti sa jedinicama i zaključak lekara doslovno; grafički zapisi se čuvaju i označe, ne čitaju se i ne tumače; pitanje za lekara uz dokument (`features/documents/measurements.ts`) | telefon | faza 1: osnova |
| Nalazi: lista po vrsti i datumu uzimanja, vrednosti sa jedinicom, referentnim opsegom i oznakom kako su odštampani; ista vrednost kroz vreme (grafikon, bez mešanja jedinica) (`features/reports`) | telefon | faza 1: osnova |
| Pitanja za lekara: predlozi kad u dokumentu nešto ne piše + sopstvena pitanja, izvor, datum, tema, odgovor (`features/questions`) | telefon | faza 1: osnova |
| Termini i uputi: uputi iz dokumenata (datum, rok važenja – odštampan ili pretpostavka 6 meseci, specijalnost, lekar samo ako se ponavlja u izveštajima), termini sa uputa, ručno i iz razgovora uz potvrdu; mapa samo na dodir (`features/appointments`) | telefon | faza 1: osnova |
| Raspored za bilo koji dan ili nedelju (početak i trajanje terapije, nedeljne stavke), sa terminima (`features/therapy/day.ts`); pitanja za pregled po specijalnosti/lekaru ili ručno dodata; odgovor kao beleška i/ili glasovni snimak (`features/questions`) | telefon | faza 1: osnova |
| Podsetnici 10 min pre terapije, za narednih 7 dana, ponovo zakazani pri svakom otvaranju aplikacije i rasporeda (`features/therapy/reminders.ts`, `notify.ts`); interfejsi za kasniji transkript i kalendar (`features/integrations`) | telefon | faza 1 |
| Govor u tekst na telefonu (whisper.rn / whisper.cpp, srpski, latinica); snimci WAV 16 kHz mono; posao u pozadini, jedan po jedan (`features/questions/whisper.ts`, `transcript.ts`, `components/AnswerTranscript.tsx`) | telefon | faza 1 |
| AI objašnjenja | cloud model, samo redigovan tekst | faza 3 |
| Šifrovana kopija | korisnikov Google Drive (appDataFolder) / iCloud | faza 4 |

## Ciljni uređaj za pilot

Xiaomi Redmi 8, Android 10, 3 do 4 GB RAM. Na njemu nema Gemini Nano niti dovoljno memorije za lokalni jezički model,
pa se AI objašnjenja rade u cloudu (hibrid). OCR i raspored rade lokalno. Expo SDK 58 podržava Android 7+.

Prepoznavanje govora na Androidu podrazumevano koristi Google servis, što znači da glas može da napusti telefon.
To mora da bude posebna saglasnost ili da se koristi offline paket za srpski, ako postoji. Proveriti u fazi 3.

## Backup

`android.allowBackup` je isključen: Androidov automatski backup ima limit od 25 MB i ne kontrolišemo šta ide.
Umesto toga aplikacija pravi sopstvenu šifrovanu kopiju (ključ izveden iz lozinke korisnika) i čuva je
u korisnikovom Google Drive ili iCloud prostoru. Mi nemamo server niti kopiju podataka.
