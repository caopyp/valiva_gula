# Valivá guľa – 3D návrh a kontrola bleskozvodov

Webová aplikácia na modelovanie budov a elektrických staníc, návrh zachytávacej sústavy (LPS)
a **geometrickú kontrolu ochranného priestoru metódou valivej gule** podľa STN EN IEC 62305-3,
s rezmi cez 3D model a exportom technickej dokumentácie do PDF.

Aplikácia má dva pracovné režimy so spoločným 3D prostredím, knižnicou, rezmi a exportom PDF:

- **Režim 1 – Budovy:** budovy, strechy, komíny, technológie, bleskozvod, mrežová sústava.
- **Režim 2 – Elektrické stanice:** stavebné objekty stanice, VN/VVN zariadenia, zachytávacie
  stožiare a laná, vyhodnotenie ochrany zariadení, návrh doplnenia stožiarov (na posúdenie).

## Spustenie

```bash
npm install
npm run dev        # vývojový server (http://localhost:5173)
npm test           # automatické testy výpočtového modulu
npm run build      # produkčné zostavenie do dist/ (statické súbory, bez servera)
```

Zostavenú aplikáciu (`dist/`) stačí umiestniť na ľubovoľný statický webový server.
Projekty sa ukladajú do úložiska prehliadača a exportujú do súborov `.lps.json`.

## Funkcie

| Oblasť | Stav |
|---|---|
| 3D editor – otáčanie, posun, priblíženie, perspektívny/kolmý pohľad, pohľady zhora/zdola/spredu/zozadu/zboku, osi X/Y/Z | ✔ |
| Zadávanie v m alebo mm, presné súradnice, manipulátor (posun/otočenie/rozmery) aj číselné zadanie, kopírovanie a pole kópií, späť/opakovať | ✔ |
| Knižnica parametrických objektov: budova, kocka/kváder, valec, komín, strechy (plochá, sedlová, pultová, valbová), atika, vikier, nadstavba, klimatizácia, VZT, vetrací vývod, anténa, stožiar, solárne a FV panely, svetlík, kovová konštrukcia, technologické zariadenie, zostavy budov | ✔ |
| Vlastné objekty (z výberu) uložené v knižnici, vrstvy (zobraziť/skryť/zamknúť) | ✔ |
| Bleskozvod: tyče, zachytávacie vedenia, hrebene, mreže, vodiče na streche, zvody, podpery, uzemnenie (samostatná vrstva), náhodné zachytávacie sústavy; vodiče z bodov a spojníc, úprava bodov trasy | ✔ |
| Výpočet valivou guľou – triedy LPS I–IV, konfigurovateľná normová databáza, tolerancia, pásmo preverenia, Web Worker | ✔ |
| Farebné vyhodnotenie (zelená/červená/oranžová, modrá guľa, žlté zachytávače), zoznam nechránených miest s polohou gule, animácia valivej gule | ✔ |
| Nástroj REZ – zvislé X/Y, vodorovné Z, ľubovoľné šikmé, posúvanie roviny, orezanie 3D modelu, 2D technický pohľad s obálkou gule, kótami a výškovými kótami | ✔ |
| Export PDF – technická správa, 3D pohľady, pôdorys strechy, rezy v mierke, legenda, zoznam nechránených miest, rámček a rohová pečiatka | ✔ |
| Ukladanie, otvorenie, kópia, export/import projektu vrátane výsledkov | ✔ |
| Mrežová sústava na strechu, šikmé plochy aj **steny** (klik na plochu alebo výber plôch), posúdenie plôch mrežovou metódou | ✔ |
| Režim 2 – knižnica elektrickej stanice: základy, podstavce, betónové a oceľové konštrukcie, portály, podpery, oplotenie, budovy, káblové kanály/šachty/mosty; transformátory, PTP, PTN, vypínače, odpínače, odpojovače, uzemňovače, poistkové odpínače, zvodiče, izolátory, priechodky, koncovky, vodiče, prípojnice, káblové trasy; zachytávacie a samostatne stojace stožiare, laná, zemniace tyče, prepojovacie vodiče; zostavy rozvodných polí | ✔ |
| Vyhodnotenie ochrany po zariadeniach, najkritickejšie miesta, automatický návrh doplnenia stožiarov (označený ako návrh na posúdenie) | ✔ |
| Spoločná databáza noriem (STN EN IEC 62305, STN EN IEC 61936-1, STN EN 50522): vydanie, platnosť, zmeny a opravy, rozsah, parametre, väzba na modul; import/export | ✔ |
| PDF šablóna pre elektrické stanice (zoznam zariadení, použité normy, zoznam nedostatkov), export jednotlivých výkresov samostatne | ✔ |
| Kontrola elektrických vzdialeností (STN EN IEC 61936-1) a modul uzemnenia (STN EN 50522) | pripravuje sa – čaká na overené normové podklady |

## Princíp výpočtu

Výpočtový modul (`src/core/rsm`) je nezávislý od používateľského rozhrania a pracuje priamo
s 3D modelom:

1. **Geometria.** Každý objekt je zjednotením konvexných mnohostenov (`src/core/geometry`).
   Tyče a vodiče sú kapsuly (valce s polguľovými koncami) s polomerom d/2. Terén je rovina.
2. **Kontrolné body.** Plochy sa vzorkujú pravidelnou mriežkou (rozostup nastaviteľný),
   ostré hrany a rohy telies samostatne. Body zakryté iným telesom sa vynechajú.
3. **Podmienka zásahu.** Bod P je nechránený, ak existuje stred gule C s |C − P| = R, pre
   ktorý guľa neprenikne do žiadneho objektu, zachytávača ani terénu, t. j. vzdialenosť
   dist(C, scéna) ≥ R. Program maximalizuje vôľu f(C) = dist(C, scéna) cez všetky polohy C
   (hrubé prehľadanie smerov na sfére + lokálne spresnenie). Vzdialenosti sa počítajú presne
   k trojuholníkom a kapsulám, zrýchlené obalovou hierarchiou (BVH).
4. **Klasifikácia.** Prienik R − max f ≤ tolerancia ⇒ **nechránené** (dotyk), ≤ pásmo
   preverenia ⇒ **na preverenie**, inak **chránené**. Zachytávače sú pri hodnotení zväčšené
   o toleranciu – guľa, ktorá sa zachytávača dotkne, je ním zachytená (body na hranici ochrany
   sú tak oranžové, nie červené).
5. **Istota ochrany.** Vzdialenosť je 1-lipschitzovská funkcia polohy stredu gule, preto pre
   smery v uhlovej vzdialenosti ≤ θ od vyhodnoteného smeru platí f ≤ f(dᵢ) + R·θ. Body, pri
   ktorých ani táto horná hranica nedosiahne pásmo preverenia, sú chránené preukázateľne.
6. **Spätná dohľadateľnosť.** Výsledok obsahuje normu, vydanie, triedu, R, všetky nastavenia,
   predpoklady, verziu programu, čas a odtlačok vstupov (zmena modelu = neaktuálny výsledok).

Rez valivou guľou (`src/core/section`) počíta obálku gule so stredom v rovine rezu metódou
sledovania gule (sphere tracing) v 3D – uplatnia sa aj zachytávače mimo roviny rezu.

## Overenie

`npm test` spúšťa referenčné príklady porovnávané s analytickými vzťahmi metódy:

- samostatná tyč – polomer ochrany r(y) = √(2Rh − h²) − √(2Ry − y²),
- dve tyče a dve rovnobežné vedenia – priehyb p = R − √(R² − (d/2)²) a presná hodnota prieniku,
- jednoduchá budova s jednou tyčou, plochá strecha, sedlová strecha s hrebeňovým vedením,
- viac tyčí, technologické zariadenie na streche, fotovoltické panely,
- vysoká budova – bočné údery nad výškou R (aj presná hodnota rezervy pod ňou),
- správnosť rezov (plochy, polohy, vodiče, obálka gule okolo tyče),
- uloženie a načítanie projektu.

## Obmedzenia a ďalší rozvoj

- Plochy pokryté mrežovou sústavou s okom podľa triedy LPS sa posudzujú mrežovou metódou
  (guľa medzi vodičmi geometricky klesá o p); hrany, rohy a prvky nad mrežou valivou guľou.
- Návrh doplnenia stožiarov používa ochranný priestor samostatného stožiara (postačujúca podmienka);
  je to vždy návrh na posúdenie – elektrické vzdialenosti, prístup, základy a statiku overí projektant.
- Kontrola elektrických vzdialeností a uzemnenia nevydá záver „vyhovuje“, kým nie sú v databáze noriem
  zadané a overené príslušné normové podklady (program ich nedopĺňa odhadom).
- Terén je vodorovná rovina; objekty sú zložené z konvexných častí.
- Vydanie normy je potrebné overiť a doplniť v **Normy → Normová databáza**.
- Pripravené na rozšírenie: metóda ochranného uhla, kontrola dostatočnej vzdialenosti,
  rozstup zvodov (parametre už sú v databáze), import DXF/IFC.

## Štruktúra

```
src/core/geometry   konvexné telesá, parametrické objekty (aj bloky elektrickej stanice), scéna
src/core/rsm        výpočet valivej gule, BVH, vzorkovanie, worker, sledovanie gule, návrh stožiarov
src/core/lps        mrežová sústava (plochy objektu, generovanie vodičov)
src/core/section    rezy rovinou
src/core/drawing    nezávislý opis výkresu + vykreslenie do SVG/PDF
src/core/standards  normová databáza (triedy LPS) a spoločná databáza noriem
src/core/model      dátový model projektu, katalóg objektov
src/core/io         ukladanie a načítanie projektov
src/pdf             export dokumentácie (jsPDF)
src/ui              React rozhranie (3D: React Three Fiber)
tests               automatické testy (Vitest)
```

Písmo DejaVu Sans Condensed (podmnožina) je v `public/fonts` – licencia v `DejaVu-LICENSE.txt`.
