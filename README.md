# Valivá guľa – 3D návrh a kontrola bleskozvodov

Webová aplikácia na modelovanie budov, návrh zachytávacej sústavy (LPS) a **geometrickú kontrolu
ochranného priestoru metódou valivej gule** podľa STN EN IEC 62305-3, s rezmi cez 3D model
a exportom technickej dokumentácie do PDF.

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

- Plochy chránené mrežovou sústavou uloženou priamo na povrchu sa posudzujú mrežovou metódou,
  nie valivou guľou (guľa medzi vodičmi geometricky klesá o p) – pripravené parametre v databáze.
- Terén je vodorovná rovina; objekty sú zložené z konvexných častí.
- Vydanie normy je potrebné overiť a doplniť v **Normy → Normová databáza**.
- Pripravené na rozšírenie: metóda ochranného uhla, kontrola dostatočnej vzdialenosti,
  rozstup zvodov (parametre už sú v databáze), import DXF/IFC.

## Štruktúra

```
src/core/geometry   konvexné telesá, parametrické objekty, scéna
src/core/rsm        výpočet valivej gule, BVH, vzorkovanie, worker, sledovanie gule
src/core/section    rezy rovinou
src/core/drawing    nezávislý opis výkresu + vykreslenie do SVG/PDF
src/core/standards  normová databáza
src/core/model      dátový model projektu, katalóg objektov
src/core/io         ukladanie a načítanie projektov
src/pdf             export dokumentácie (jsPDF)
src/ui              React rozhranie (3D: React Three Fiber)
tests               automatické testy (Vitest)
```

Písmo DejaVu Sans Condensed (podmnožina) je v `public/fonts` – licencia v `DejaVu-LICENSE.txt`.
