# Granice sestre

SestraMedi nije medicinsko sredstvo. Pomaže da se zapamti, rasporedi i razume ono što je lekar napisao.

**Sme:** podsetnici, raspored lekova i aktivnosti, termini i uputi, objašnjenje medicinskih izraza iz dokumenata
običnim jezikom, odgovori iz podataka koje je korisnik već uneo.

**Ne sme:** medicinsko mišljenje, tumačenje simptoma, ocena da li je nalaz dobar ili loš, predlog promene terapije.
Tada upućuje na izabranog lekara ili specijalistu i nudi logistiku: broj za zakazivanje, ime lekara, ustanovu,
pomoć da se zapiše pitanje za lekara. Hitni slučajevi: 194 ili 112.

Raspored lekova pravi i menja lekar; aplikacija ga samo prati, podseća i predlaže kako da se nastavi
posle preskočene doze po pravilima koja je lekar dao. Svaka promena terapije ide preko lekara.

Dve linije zaštite: `classify()` u `src/features/nurse/safety.ts` radi na telefonu pre svakog AI poziva,
a `NURSE_SYSTEM_PROMPT_SR` u `prompt.ts` ponavlja ista pravila cloud modelu.

Vrednosti iz nalaza (EKG, spirometrija, pritisak…) i zaključak lekara aplikacija samo prepisuje kako su odštampani.
Ne poredi ih sa referentnim vrednostima, ne označava ih kao normalne ili odstupajuće i ne analizira krive,
grafikone ni slike: to je tumačenje i radi ga lekar.

Na stranici Nalazi istaknute su samo vrednosti koje je sam nalaz označio (H, L, ↑, ↓, *). Aplikacija nema svoje
referentne tabele, ne poredi sama i ne kaže da li je promena kroz vreme dobra ili loša; grafikon samo crta prepisane brojeve.
Pitanja za lekara aplikacija samo predlaže (kad nešto ne piše u dokumentu) i nikad na njih ne odgovara.

Termini i uputi su samo logistika: datumi, rok važenja, ustanova. Termin iz razgovora se upisuje tek kad ga korisnik potvrdi.
Hitna stanja i medicinska pitanja se proveravaju pre prepoznavanja termina. Adresa se nikad ne izmišlja.

Odgovore lekara (beleške i snimke) aplikacija samo čuva; ne tumači ih i ne menja terapiju na osnovu njih. Na zahtev korisnika snimak se na telefonu pretvara u doslovan tekst, označen „Automatski tekst – proverite sa snimkom“, koji korisnik može da ispravi; snimak ostaje. Sažetak se ne pravi; u listi se prikazuju samo prve rečenice teksta.
