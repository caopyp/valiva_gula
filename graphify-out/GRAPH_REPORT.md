# Graph Report - valiva_gula  (2026-12-02)

## Corpus Check
- Corpus is ~44,277 words - fits in a single context window. You may not need a graph.

## Summary
- 549 nodes · 1835 edges · 14 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 40 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Geometria telies a rezy
- Dátový model a ukladanie projektov
- UI aplikácie a spúšťanie výpočtu
- Výpočet valivej gule (RSM)
- Závislosti balíka (package.json)
- Katalóg objektov a akcie editora
- 3D viewport a animácia gule
- Obsah 3D scény a manipulátor
- Stavba výkresov (pôdorys, rez)
- Vykreslenie výkresu do SVG
- Zostavenie PDF dokumentácie
- Kresliace backendy (SVG/PDF)
- Konfigurácia TypeScriptu
- PDF strany, rámček a legenda

## God Nodes (most connected - your core abstractions)
1. `useStore` - 63 edges
2. `Vec3` - 44 edges
3. `exportPdf()` - 29 edges
4. `buildScene()` - 21 edges
5. `computeSection()` - 21 edges
6. `DistanceField` - 20 edges
7. `currentRadius()` - 19 edges
8. `NumInput()` - 19 edges
9. `SceneObject` - 18 edges
10. `normalize()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `Export technickej dokumentácie do PDF` --references--> `renderDrawing()`  [INFERRED]
  README.md → src/core/drawing/render.ts
- `Triedy LPS I–IV` --references--> `LPS_CLASSES`  [INFERRED]
  README.md → src/core/standards/db.ts
- `Objekty ako zjednotenie konvexných mnohostenov` --references--> `ConvexPart`  [INFERRED]
  README.md → src/core/geometry/parts.ts
- `Kapsula (tyč/vodič s polomerom d/2)` --references--> `lpsCapsules()`  [INFERRED]
  README.md → src/core/geometry/scene.ts
- `Objekty ako zjednotenie konvexných mnohostenov` --references--> `buildScene()`  [INFERRED]
  README.md → src/core/geometry/scene.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Výpočtová pipeline valivej gule (vzorkovanie → vôľa → klasifikácia → dôkaz ochrany)** — readme_check_point_sampling, readme_clearance_maximization, readme_point_classification, readme_lipschitz_protection_bound, readme_result_traceability [EXTRACTED 1.00]

## Communities (14 total, 0 thin omitted)

### Community 0 - "Geometria telies a rezy"
Cohesion: 0.08
Nodes (69): Kapsula (tyč/vodič s polomerom d/2), customParts(), objectLocalParts(), objectWorldParts(), panelArray(), pos(), scaledPart(), shapeParts() (+61 more)

### Community 1 - "Dátový model a ukladanie projektov"
Cohesion: 0.07
Nodes (69): Ukladanie projektov (.lps.json, úložisko prehliadača), deleteStoredProject(), downloadText(), duplicateProject(), listStoredProjects(), loadGlobalLibrary(), loadStoredProject(), ls() (+61 more)

### Community 2 - "UI aplikácie a spúšťanie výpočtu"
Cohesion: 0.11
Nodes (40): react, deleteSelection(), duplicateSelection(), cancelCalculation(), runCalculation(), currentRadius(), resultIsCurrent(), App() (+32 more)

### Community 3 - "Výpočet valivej gule (RSM)"
Cohesion: 0.06
Nodes (36): index.html – vstupná stránka aplikácie, Ikona: žltý blesk v tmavom kruhu, Referenčné testy oproti analytickým vzťahom, Obalová hierarchia (BVH), Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC), Triedy LPS I–IV, Normová databáza, STN EN IEC 62305-3 (+28 more)

### Community 4 - "Závislosti balíka (package.json)"
Cohesion: 0.05
Nodes (46): author, bugs, url, dependencies, jspdf@^4.2.1, react@^19.3.1, react-dom@^19.3.1, @react-three/drei@^10.7.9 (+38 more)

### Community 5 - "Katalóg objektov a akcie editora"
Cohesion: 0.09
Nodes (37): sectionSubtitle(), objectAabb(), ShapeSpec, CONDUCTOR_ROLES, KIND_MAP, KindDef, KINDS, LibraryCategory (+29 more)

### Community 6 - "3D viewport a animácia gule"
Cohesion: 0.14
Nodes (29): @react-three/drei, @react-three/fiber, three, dropSphere(), RollingPath, rollingPath(), useStore, snapshot() (+21 more)

### Community 7 - "Obsah 3D scény a manipulátor"
Cohesion: 0.13
Nodes (27): rad2deg(), findItem(), layerLocked(), segmentMatrix(), ConductorView, DraftLine(), ELEVATED, finishConductor() (+19 more)

### Community 8 - "Stavba výkresov (pôdorys, rez)"
Cohesion: 0.14
Nodes (19): PlanOptions, roofPlanDrawing(), sectionDrawing(), statusColor(), COLORS, DItem, Drawing, fmtLen() (+11 more)

### Community 9 - "Vykreslenie výkresu do SVG"
Cohesion: 0.26
Nodes (8): drawDim(), drawingToSvg(), esc(), f(), PaperMap, paperSize(), renderDrawing(), SvgBackend

### Community 10 - "Zostavenie PDF dokumentácie"
Cohesion: 0.18
Nodes (7): exportPdf(), visibleObject(), loadFonts(), objectsSummary(), pageCtx(), Writer, layerVisible()

### Community 11 - "Kresliace backendy (SVG/PDF)"
Cohesion: 0.18
Nodes (3): Backend, Pen, PdfBackend

### Community 12 - "Konfigurácia TypeScriptu"
Cohesion: 0.12
Nodes (16): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 13 - "PDF strany, rámček a legenda"
Cohesion: 0.18
Nodes (11): Export technickej dokumentácie do PDF, fitScale(), STATUS_LABEL, APP_NAME, APP_VERSION, drawingPage(), frameAndTitle(), legend() (+3 more)

## Knowledge Gaps
- **3 isolated node(s):** `Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC)`, `Web Worker výpočtu`, `Ikona: žltý blesk v tmavom kruhu`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 116 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `useStore` connect `3D viewport a animácia gule` to `Dátový model a ukladanie projektov`, `UI aplikácie a spúšťanie výpočtu`, `Katalóg objektov a akcie editora`, `Obsah 3D scény a manipulátor`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `exportPdf()` (e.g. with `.heading()` and `.kv()`) actually correct?**
  _`exportPdf()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC)`, `Web Worker výpočtu`, `Ikona: žltý blesk v tmavom kruhu` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Geometria telies a rezy` be split into smaller, more focused modules?**
  _Cohesion score 0.08344733242134063 - nodes in this community are weakly interconnected._
- **Why does `Vec3` connect `Geometria telies a rezy` to `Dátový model a ukladanie projektov`, `UI aplikácie a spúšťanie výpočtu`, `Výpočet valivej gule (RSM)`, `Katalóg objektov a akcie editora`, `3D viewport a animácia gule`, `Obsah 3D scény a manipulátor`, `Stavba výkresov (pôdorys, rez)`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Should `Dátový model a ukladanie projektov` be split into smaller, more focused modules?**
  _Cohesion score 0.06935057302380253 - nodes in this community are weakly interconnected._
- **Why does `react` connect `UI aplikácie a spúšťanie výpočtu` to `Dátový model a ukladanie projektov`, `Závislosti balíka (package.json)`, `Katalóg objektov a akcie editora`, `3D viewport a animácia gule`, `Obsah 3D scény a manipulátor`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._