# Graph Report - valiva_gula  (2026-12-02)

## Corpus Check
- 58 files · ~61,559 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 2)

## Summary
- 671 nodes · 2353 edges · 14 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 40 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `699f6db3`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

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
1. `useStore` - 74 edges
2. `Vec3` - 50 edges
3. `exportPdf()` - 36 edges
4. `NumInput()` - 23 edges
5. `buildScene()` - 22 edges
6. `computeSection()` - 22 edges
7. `dot()` - 21 edges
8. `normalize()` - 21 edges
9. `meshPolylines()` - 21 edges
10. `SceneObject` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Objekty ako zjednotenie konvexných mnohostenov` --references--> `ConvexPart`  [INFERRED]
  README.md → src/core/geometry/parts.ts
- `Export technickej dokumentácie do PDF` --references--> `renderDrawing()`  [INFERRED]
  README.md → src/core/drawing/render.ts
- `Kapsula (tyč/vodič s polomerom d/2)` --references--> `SceneCapsule`  [INFERRED]
  README.md → src/core/geometry/scene.ts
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
Cohesion: 0.06
Nodes (91): customParts(), objectLocalParts(), objectWorldParts(), panelArray(), pos(), scaledPart(), shapeParts(), boxPart() (+83 more)

### Community 1 - "Dátový model a ukladanie projektov"
Cohesion: 0.09
Nodes (47): Triedy LPS I–IV, Ukladanie projektov (.lps.json, úložisko prehliadača), deleteStoredProject(), downloadText(), duplicateProject(), listStoredProjects(), loadGlobalLibrary(), loadStoredProject() (+39 more)

### Community 2 - "UI aplikácie a spúšťanie výpočtu"
Cohesion: 0.07
Nodes (64): react, kindLabel(), RsmProgress, normEditionText(), applyMesh(), deleteSelection(), duplicateSelection(), pruneMeshes() (+56 more)

### Community 3 - "Výpočet valivej gule (RSM)"
Cohesion: 0.06
Nodes (37): index.html – vstupná stránka aplikácie, vitest@^5.1.2, Ikona: žltý blesk v tmavom kruhu, Referenčné testy oproti analytickým vzťahom, Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC), Normová databáza, STN EN IEC 62305-3, Valivá guľa – 3D návrh a kontrola bleskozvodov (+29 more)

### Community 4 - "Závislosti balíka (package.json)"
Cohesion: 0.05
Nodes (44): author, bugs, url, dependencies, jspdf@^4.2.1, react@^19.3.1, react-dom@^19.3.1, @react-three/drei@^10.7.9 (+36 more)

### Community 5 - "Katalóg objektov a akcie editora"
Cohesion: 0.14
Nodes (29): objectAabb(), newMeshDef(), CONDUCTOR_ROLES, kindsInCategory(), LibraryCategory, MODE_CATEGORIES, add(), BAY_PRESETS (+21 more)

### Community 6 - "3D viewport a animácia gule"
Cohesion: 0.19
Nodes (19): defaultPdfInclude(), AppMode, CalcSettings, Layer, LpsConductor, LpsElement, LpsRod, LpsSupport (+11 more)

### Community 7 - "Obsah 3D scény a manipulátor"
Cohesion: 0.08
Nodes (51): @react-three/drei, @react-three/fiber, three, rad2deg(), layerLocked(), layerVisible(), useStore, projectBounds() (+43 more)

### Community 8 - "Stavba výkresov (pôdorys, rez)"
Cohesion: 0.07
Nodes (45): Obalová hierarchia (BVH), Kapsula (tyč/vodič s polomerom d/2), PlanOptions, roofPlanDrawing(), sectionDrawing(), sectionGeomSubtitle(), sectionSubtitle(), statusColor() (+37 more)

### Community 9 - "Vykreslenie výkresu do SVG"
Cohesion: 0.05
Nodes (39): Export technickej dokumentácie do PDF, Backend, drawDim(), drawingToSvg(), esc(), f(), PaperMap, paperSize() (+31 more)

### Community 10 - "Zostavenie PDF dokumentácie"
Cohesion: 0.12
Nodes (11): ShapeSpec, KIND_MAP, KindDef, KINDS, MATERIALS, ParamDef, ParamUnit, ROLE_MAP (+3 more)

### Community 11 - "Kresliace backendy (SVG/PDF)"
Cohesion: 0.23
Nodes (15): defaultParams(), newConductor(), newObject(), newRod(), newSection(), newSupport(), nextSectionLabel(), uid() (+7 more)

### Community 12 - "Konfigurácia TypeScriptu"
Cohesion: 0.12
Nodes (16): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 13 - "PDF strany, rámček a legenda"
Cohesion: 0.18
Nodes (13): ConductorRole, CustomObjectDef, Project, DialogId, draftOf(), expandGroups(), filterSel(), RightTab (+5 more)

## Knowledge Gaps
- **3 isolated node(s):** `Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC)`, `Web Worker výpočtu`, `Ikona: žltý blesk v tmavom kruhu`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 140 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `useStore` connect `Obsah 3D scény a manipulátor` to `Dátový model a ukladanie projektov`, `UI aplikácie a spúšťanie výpočtu`, `Katalóg objektov a akcie editora`, `Kresliace backendy (SVG/PDF)`, `PDF strany, rámček a legenda`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `exportPdf()` (e.g. with `.heading()` and `.para()`) actually correct?**
  _`exportPdf()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Plánované rozšírenia (ochranný uhol, dostatočná vzdialenosť, zvody, DXF/IFC)`, `Web Worker výpočtu`, `Ikona: žltý blesk v tmavom kruhu` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Geometria telies a rezy` be split into smaller, more focused modules?**
  _Cohesion score 0.06435006435006435 - nodes in this community are weakly interconnected._
- **Why does `Vec3` connect `Geometria telies a rezy` to `UI aplikácie a spúšťanie výpočtu`, `Výpočet valivej gule (RSM)`, `Katalóg objektov a akcie editora`, `3D viewport a animácia gule`, `Obsah 3D scény a manipulátor`, `Stavba výkresov (pôdorys, rez)`, `PDF strany, rámček a legenda`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Should `Dátový model a ukladanie projektov` be split into smaller, more focused modules?**
  _Cohesion score 0.09090909090909091 - nodes in this community are weakly interconnected._
- **Why does `react` connect `UI aplikácie a spúšťanie výpočtu` to `Dátový model a ukladanie projektov`, `Závislosti balíka (package.json)`, `Katalóg objektov a akcie editora`, `Obsah 3D scény a manipulátor`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._