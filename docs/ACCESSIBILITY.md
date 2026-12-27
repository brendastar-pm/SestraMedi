# Pristupačnost aplikacije Amiva / Accessibility of the Amiva app

Cilj: **WCAG 2.2 nivo AA**, kako ga preuzima **EN 301 549 (V4.1.1)**, poglavlje 11 (softver, mobilne
aplikacije), i dodatno AAA kriterijumi **1.4.6** (pojačan kontrast), **2.5.5** (veličina cilja),
**2.2.3 / 2.2.4** (bez vremenskih ograničenja, prekidi) i **3.1.5** (nivo čitanja).

### Propisi EU i SAD

| Propis | Šta traži | Kako ga pokriva ova procena |
| --- | --- | --- |
| EU: European Accessibility Act (Direktiva 2019/882), primena od 28.6.2025. | Usklađene norme: EN 301 549 | EN 301 549 poglavlje 11 = WCAG 2.2 AA za mobilne aplikacije |
| EU: Direktiva 2016/2102 (javni sektor) | EN 301 549 i izjava o pristupačnosti | Isto; nacrt izjave je na kraju ovog dokumenta |
| SAD: Section 508 (Rehabilitation Act) | WCAG 2.0 AA | WCAG 2.2 AA sadrži sve kriterijume 2.0 AA |
| SAD: ADA Title II, pravilo DOJ iz 2024. | WCAG 2.1 AA za veb i mobilne aplikacije | WCAG 2.2 AA sadrži sve kriterijume 2.1 AA |
| SAD: ADA Title III (privatne usluge) | Nema tehničke norme; sudovi i DOJ uzimaju WCAG 2.1/2.2 AA | Isto |

Zbog korisnika (stariji i bolesni) uzeti su i AAA kriterijumi gde je moguće: 1.4.6, 2.5.5, 2.2.3, 2.2.4,
2.3.3 (bez animacija kad ih telefon isključi), 3.1.5.

Procena: samoprocena, 27.12.2026, grana `feature/pristupacnost`. Android emulator 360 dp (720 × 1520),
srpski i engleski, veličina slova telefona 100 %, 130 % i 200 %, TalkBack 15.

## Kako je provereno

| Šta | Kako |
| --- | --- |
| Kontrast | `tests/accessibility.test.ts` računa odnos po WCAG formuli za sve parove boja iz `src/theme.ts` |
| Uloge i nazivi dugmadi | isti test čita sve `.tsx` fajlove: svaki `Pressable` mora imati `accessibilityRole` i tekst ili `accessibilityLabel` |
| Šta TalkBack čita | `uiautomator dump` na 10 ekrana: svaki dodirljiv element ima tekst ili opis (jedini izuzetak je razvojni LogBox, kog nema u izdanju) |
| Veličina slova | `adb shell settings put system font_scale 1.0 / 1.3 / 2.0`, snimci ekrana Razgovor, Danas, Lekovi, Termini |
| TalkBack | uključen preko podešavanja; fokus i čitanje zaglavlja provereni na emulatoru |
| Rotacija, skaliranje | test da `app.json` ne zaključava uspravni položaj; test da nijedan tekst ne isključuje rast slova |

## Nalazi i ispravke

| # | Kriterijum | Nivo | Nalaz | Stanje |
| --- | --- | --- | --- | --- |
| 1 | 1.4.11 Kontrast ne-tekstualnih elemenata | AA | Ivica polja za unos `#E6DED5` imala je 1,33 : 1 prema beloj | **Ispravljeno**: novi token `inputBorder #71878B` (3,8 : 1 na beloj, 3,2 : 1 na bež), primenjuje ga `TextInput` sam |
| 2 | 1.4.6 Pojačan kontrast | AAA | Beli tekst na glavnom dugmetu `#2F7A7C` 5,0 : 1; opisni tekst na plavom balonu 6,9 : 1; tekst statusa (uspeh, pažnja, info, greška) 5,7–6,2 : 1 | **Ispravljeno**: `primary #215657`, `textMuted #3C5156`, `successText #095B4A`, `attentionText #7B3D00`, `infoText #025288`, `danger #9B1E15`; sve ≥ 7 : 1 |
| 3 | 1.4.3 Kontrast | AA | Ranija terapija prikazana sa providnošću 0,6, tekst ispod 4,5 : 1 | **Ispravljeno**: tiša pozadina kartice umesto bledog teksta |
| 4 | 1.3.1 Informacije i odnosi, 2.4.6 Naslovi | A / AA | Naslovi odeljaka („Predstojeći termini“, „Ranija terapija“, „Moji podaci“…) nisu bili označeni kao naslovi, pa TalkBack nije mogao da skače po njima | **Ispravljeno** na 9 ekrana (`accessibilityRole="header"`); zaglavlje razgovora čita se kao „Mila, Amiva pomoćnica“ |
| 5 | 4.1.3 Poruke o statusu | AA | Odgovor Mile u razgovoru nije bio izgovoren dok je fokus u polju za poruku | **Ispravljeno**: `announceForAccessibility` za svaku novu poruku Mile; kartice sa potvrdom najavljuju „Mila pita pre izmene…“ |
| 6 | 4.1.2 Naziv, uloga, vrednost | A | Pozadina donjeg prozora (Priloži, izbor datuma) bez uloge | **Ispravljeno**: uloga dugmeta, naziv „Otkaži“; kvadratići u potvrdi lekova imaju ulogu `checkbox` i stanje |
| 7 | 1.4.4 Promena veličine teksta, 1.4.10 Preraspoređivanje | AA | Na 200 % se u zaglavlju razgovora podnaslov preklapao sa znakom Amiva; nazivi dokumenata sečeni na 1 red | **Ispravljeno**: sa velikim slovima zaglavlje prikazuje samo „Mila“, znak se sklanja; nazivi do 3 reda, opis do 4 (pun tekst na strani dokumenta) |
| 8 | 1.3.4 Orijentacija | AA | `app.json` je zaključavao uspravni položaj | **Ispravljeno** (`"orientation": "default"`); radi tek u novom izdanju za telefon (menja se Android manifest) |
| 9 | 2.2.1 Podesivo vreme / 2.2.3 Bez vremena | A / AAA | „Poništi“ posle izmene traje 60 s; brisanje dokumenta čeka 30 s | Brojač koji se menjao svake sekunde je uklonjen (TalkBack ga je stalno čitao). Rok za „Poništi“ nije ograničenje korisnikovog posla, ali **AAA 2.2.3 nije potpuno ispunjen** dok se poništavanje ne može produžiti ili uraditi iz istorije |
| 10 | 3.1.1 / 3.1.2 Jezik | A / AA | React Native na Androidu ne može da označi jezik pojedinačnog teksta; TalkBack čita glasom jezika telefona | **Ograničenje**: preporuka korisniku da jezik telefona bude isti kao jezik aplikacije; nazivi lekova se čitaju kako piše |
| 11 | 2.5.5 Veličina cilja | AAA | Glavna dugmad 56 dp, ostala bar 48 dp | Ispunjeno (izuzetak: linkovi unutar rečenice, dozvoljeni) |
| 12 | 3.1.5 Nivo čitanja | AAA | Tekstovi aplikacije su kratke rečenice, obraćanje sa „Vi“ | Ispunjeno za tekst aplikacije; medicinski dokumenti se prikazuju kako ih je lekar napisao (ne smeju se menjati) |
| 13 | 2.2.4 Prekidi | AAA | Podsetnici za lek su jedini prekidi | Ispunjeno: uključuju se i isključuju u Podešavanjima („Podsetnici za terapiju“) |
| 14 | 1.2.1 Snimljen zvuk | A | Glasovne poruke i odgovori lekara | Ispunjeno: prepis na telefonu, može da se ispravi |
| 15 | 3.3.1 / 3.3.3 Greške | A / AA | Polja za datum i vreme | Ispunjeno: greška je napisana rečima ispod polja, ne samo crvenom ivicom |
| 16 | 3.3.7 Ponovni unos, 3.2.6 Dosledna pomoć | A | | Ispunjeno: Mila popunjava forme iz razgovora; Mila je uvek na prvom ekranu i u meniju |
| 17 | 2.5.7 Prevlačenje, 3.3.8 Prijava | AA | | Ispunjeno: nema prevlačenja ni lozinke |
| 18 | 2.3.3 Animacije iz interakcije | AAA | Donji prozori klize i blede i kad je u telefonu uključeno „Ukloni animacije“ | **Ispravljeno**: tada se pojavljuju bez animacije |
| 19 | 1.4.12 Razmak teksta | AA | Visina reda je zadata u temi | Android ne dozvoljava korisniku da menja razmak; visine reda rastu sa slovima telefona i na 200 % se tekst nije sekao na 4 proverena ekrana |

### Izgled i čitanje (Podešavanja › Izgled i čitanje)

Dodato posle revizije, za korisnike kojima veličina slova telefona, kontrast ili TalkBack nisu dovoljni:

| Šta | Kako radi | Kriterijumi |
|---|---|---|
| **Veličina slova** | Normalna, Veća, Velika, Najveća (×1; 1,15; 1,3; 1,5), *preko* veličine slova telefona. Zajedno najviše ×2, da se redovi i dalje lome i ekrani staju (`combinedScale`, test u `tests/display.test.ts`). Primer teksta na istom ekranu | 1.4.4, 1.4.10 |
| **Izgled** | Standardni, **Jak kontrast** (bela pozadina, crna slova, ivice kartica i polja 2 dp i crne, bez obojenih pozadina iza reči: status ostaje reč + ikona + ivica, linkovi podvučeni), **Tamni**, **Kao na telefonu** (tamni kad je telefon u tamnom režimu). Svi parovi boja svakog izgleda prolaze iste testove: tekst 7 : 1, ivice i ikone 3 : 1 | 1.4.3, 1.4.6, 1.4.11 |
| **Mila čita naglas** | Bez TalkBack-a: uključeno „Čitaj Miline odgovore naglas“ izgovara svaki novi odgovor; ispod svakog odgovora je dugme „Čitaj naglas“ (48 dp, sa natpisom), dok čita „Zaustavi čitanje“. Brzina Sporije/Normalno. Čita **glas sa telefona** (Android TextToSpeech); glas koji traži internet se ne bira, tekst ne izlazi iz telefona. Linkovi se čitaju kao reči, adrese i simboli se preskaču, „mg“ kao „miligrama“, „1.25“ kao „1,25“. Kad je TalkBack uključen, Mila ne čita sama (da se ne čuju dva glasa). Čitanje staje kad počne snimanje glasa, poziv ili kad aplikacija ode u pozadinu. Ako na telefonu nema srpskog glasa, piše to rečima i nudi dugme „Otvori podešavanja govora“; ako postoji hrvatski, čita njim i to kaže | 1.1.1 (pomoć), 1.4.2, 2.2.2, 3.3.5 |
| **Naredbe Mili** | „Povećaj slova“, „Smanji slova“, „Najveća slova“, „Uključi jak kontrast“, „Tamni režim“, „Čitaj mi naglas“, „Nemoj da čitaš naglas“; svaka sa potvrdom i „Poništi“ | 3.3.5 |

Promena izgleda ili veličine slova crta sve ekrane ponovo; razgovor sa Milom i odgovori na kartice ostaju (čuvaju se u memoriji telefona dok je aplikacija otvorena).

## Šta nije provereno

- **TalkBack gestovima na pravom telefonu.** Na emulatoru dodir iz `adb` ne pomera fokus, nego aktivira
  element, pa je redosled fokusa (2.4.3) proveren samo kroz stablo pristupačnosti, ne prevlačenjem.
- **Spoljna tastatura i Switch Access** (2.1.1, 2.4.7, 2.4.11): nije probano.
- **Rotacija** (stavka 8) traži novo izdanje za telefon; razvojna verzija na emulatoru je i dalje uspravna.
- iOS (VoiceOver) — aplikacija se još ne pravi za iOS.

## Kako da se održi

- `npm test` pada ako nova boja teksta ima manje od 7 : 1, ako ivica polja ima manje od 3 : 1, ako novo
  dugme nema ulogu ili naziv, ako se isključi rast slova ili zaključa orijentacija.
- Pre izdanja: proći Razgovor, Danas, Lekovi i Termine sa TalkBack-om na telefonu i sa slovima 200 %.

---

## Izjava o pristupačnosti (nacrt)

**Amiva** želi da je mogu koristiti svi, i osobe koje slabije vide, koriste čitač ekrana ili veća slova.

**Stanje usklađenosti:** aplikacija je **delimično usklađena** sa standardom WCAG 2.2, nivo AA, i
EN 301 549. „Delimično“ znači da neki delovi još nisu potpuno usklađeni (vidi dole).

**Šta još nije potpuno pristupačno**
- Čitač ekrana (TalkBack) izgovara tekst jezikom telefona. Ako je telefon na engleskom, a aplikacija na
  srpskom, izgovor može biti nejasan. Preporučujemo isti jezik telefona i aplikacije.
- Dugme „Poništi“ posle izmene vidi se jedan minut i to vreme se ne može produžiti.
- Okretanje ekrana na položeno radi od sledećeg izdanja aplikacije.
- Rad sa spoljnom tastaturom još nije proveren.

**Kako je procenjeno:** samoprocena, 27. decembra 2026. Provereni su kontrast boja, nazivi dugmadi za
čitač ekrana, rad sa slovima do 200 % i TalkBack.

**Javite nam:** ako nešto ne možete da pročitate ili uradite, pišite na [adresa za pristupačnost]. Odgovaramo
u roku od [N] radnih dana. Ako niste zadovoljni odgovorom, možete se obratiti [nadležno telo].

---

## Accessibility statement (draft)

**Amiva** aims to be usable by everyone, including people with low vision, people who use a screen
reader and people who use larger text.

**Conformance status:** the app is **partially conformant** with WCAG 2.2 level AA and EN 301 549.
"Partially" means some parts do not yet fully conform (see below).

**What is not yet fully accessible**
- The screen reader (TalkBack) speaks in the phone's language. If the phone is in English and the app in
  Serbian, pronunciation may be unclear. We recommend using the same language for both.
- The "Undo" button after a change is shown for one minute, and this time cannot be extended.
- Turning the screen to landscape works from the next app release.
- Use with an external keyboard has not been tested yet.

**How this was assessed:** self-assessment, 27 December 2026. We checked colour contrast, button names for
screen readers, text up to 200 % and TalkBack.

**Tell us:** if you cannot read or do something, write to [accessibility contact]. We reply within [N]
working days. If you are not satisfied with the reply, you can contact [enforcement body].
