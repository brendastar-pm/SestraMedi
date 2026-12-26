# Amiva – dizajn sistem aplikacije (v1)

Izvor: artefakt „Amiva – dizajn sistem aplikacije“ (osnove, komponente, ekrani Razgovor, Danas, Papiri).
Mereno za Redmi 8: ekran 360 × 760 dp. Mirno kao Apple Health, jasni brojevi kao Omron,
toplo i porodično kao Caring Village. Manje stvari na ekranu, ali svaka krupna i jasna.

U kodu: tokeni u `src/theme.ts`, zajedničke komponente u `src/components/ui/`
(`Text`, `Icon`, `AmivaMark`, `Button`, `Badge`, `Label`).

## Pravila za 60+

- Tekst najmanje 15 dp (oznake 14), osnovni 18 dp.
- Dodir najmanje 48 dp, glavna dugmad 56 dp (u kartici 52 dp).
- Status uvek rečju i ikonicom, nikad samo bojom.
- Jedna glavna radnja po kartici.
- Bez senki: bele kartice na kremu, unutar kartice tanka linija `#EEE8E1`.

## Boje po ulogama

| Token | Boja | Upotreba |
|---|---|---|
| `color.text` | `#14323A` | sav tekst, ikonice |
| `color.textMuted` | `#3E5459` | opisi, vreme, oznake (7:1) |
| `color.primary` | `#2F7A7C` | dugmad, aktivna kartica |
| `color.success` | `#00A486` | znak, ikonice potvrde; nikad beli tekst na njoj |
| `color.info` | `#0372BC` | termini, ikonice podneva |
| `color.attention` | `#FF9933` | okvir podsetnika, tačke; nikad tekst |
| `color.background` | `#F8F4F0` | pozadina ekrana |
| `color.surface` | `#FFFFFF` | kartice, trake |
| `color.userBubble` | `#E3F0F8` | poruke korisnika, oznaka termina |
| `color.divider` / `color.border` | `#EEE8E1` / `#E6DED5` | linije u kartici / ivice traka i polja |
| `color.tabActiveBg` | `#E1EFEE` | podloga aktivne kartice u donjoj traci |

Oznake stanja (podloga / tekst): uspeh `#E0F5EF` / `#0B6B57` („Popijeno“), pažnja `#FFEBD6` / `#8A4500`
(„Sada“, „Ističe“), greška `#FDECEA` / `#B42318` („Propušteno“), neutralno `#F1ECE6` / `#14323A`
(„Fleksibilno“), informacija `#E3F0F8` / `#025E9C` („Ponesite uput“).

## Tipografija (Nunito, šest veličina)

| Uloga | Veličina / debljina / prored |
|---|---|
| Veliki naslov | 30 / 800 / 1.15 |
| Naslov | 22 / 800 / 1.25 |
| Tekst jak | 18 / 800 / 1.35 |
| Tekst | 18 / 400 / 1.45 |
| Pomoćni | 15 / 600 / 1.35 |
| Oznaka | 14 / 700 / 1.2 |

## Razmaci i oblici

Mreža od 4 dp: 4, 8, 12, 16, 24, 32; ivica ekrana 16 dp. Zaobljenja: oznaka 14, kartica 20, dugme 28.

## Ikonice

Linijske, 24 dp, debljina 2, zaobljeni krajevi (`components/ui/Icon.tsx`). Uvek uz natpis, osim u traci
za pisanje, gde imaju opis za čitač ekrana. Emotikoni se ne koriste kao ikonice.

Znak Amive: levi luk zelen `#00A486`, desni plav `#0372BC`, otvoreni na vrhu, narandžasta tačka
`#FF9933` (`AmivaMark`).

## Komponente

- **Dugmad**: glavno (petrolej, beli tekst 18/800, 56 dp, pilula), sporedno (belo, okvir 2 px
  `#14323A`), tekstualno (petrolej, podvučeno, 48 dp).
- **Zaglavlje**: mirna bela traka; u razgovoru krug sa „M“, „Mila“ / „Amiva pomoćnica“ i znak Amive.
- **Poruke**: Mila levo na beloj (20 20 20 6), korisnik desno na `#E3F0F8` (20 20 6 20), tekst 18,
  najviše 82 % širine.
- **Podsetnik u razgovoru**: bela kartica sa narandžastim okvirom 2 px, „8:00 · Jutro“, lek i način,
  dve radnje „Popila sam“ / „Kasnije“ (kad aplikacija bude beležila uzete doze).
- **Danas**: veliki naslov i datum, sledeći termin na vrhu, lekovi grupisani po dobu dana
  (Jutro – sunce, Podne – podne, Veče – mesec) u jednoj kartici sa linijama; aktivnosti „Fleksibilno“.
- **Termin**: levo blok 56 dp (`#E3F0F8`, „DANAS“ / vreme), desno ko, gde (ikonica pin), oznaka.
- **Dokumenta** (u nacrtu „Papiri“): pretraga, filteri, redovi sa ikonicom papira (44 × 52), naslov, „lekar · datum“,
  oznaka „Ističe za N dana“, strelica; na dnu „Slikaj novi dokument“.
- **Traka za pisanje**: kamera (48), polje (48, krem), mikrofon 56 petrolej, najveće dugme na ekranu;
  kad ima teksta, umesto mikrofona je „pošalji“.
- **Navigacija**: glavni ekran je samo razgovor sa Milom; sve ostalo je iza menija gore desno
  (ikonica sa tri crte), u redovima sa ikonicom kao lista Dokumenata. Donja traka sa 4 kartice iz nacrta
  se ne koristi (odluka 9.12.2026).
