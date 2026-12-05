# 3D Room Roadmap

Improvements to the 3D Room (fitting room) feature, from the senior review of 2026-12-04.

**How to use this file**
- Tick a box only after the change is committed.
- Put the commit name next to it, e.g. `- [x] Real garment size charts (feat: garment size charts)`.
- Tags: **P1** = do first, **P3** = can wait. Effort: **S** = hours, **M** = a day or two, **L** = several days.

---

## Part 1: Fit & sizing (in priority order)

- [x] **1. Real garment size charts** · `P1 · L` (feat(fitting-room): garment size charts drive fit map and size recommendation)
  Give every garment measurements per size (chest, waist, hip, length). Work out both the fit map and the recommended size from that same data.
  - Done when: the fit map and the recommended size come from the same size chart and can never disagree on one screen.
  - Code: fit zones [app.js:167](frontend/app.js#L167), size bands [app.js:1600](frontend/app.js#L1600), wardrobe data [app.js:29](frontend/app.js#L29)

- [ ] **2. Honest style score** · `P1 · S`
  Rename "AI outfit match score" to "Style score". Let the score use the full 0–100 range and include shoes in the colour check.
  - Done when: no fitting-room label says "AI" unless the feature uses AI, and a clashing outfit can score below 50.
  - Code: scorecard [app.js:224](frontend/app.js#L224), labels [index.html:144](frontend/index.html#L144), [index.html:434](frontend/index.html#L434)

- [ ] **3. Bust/chest input, menswear and womenswear sizes, no BMI** · `P1 · M`
  Add a bust/chest measurement slider. Add a toggle between menswear and womenswear sizes. Remove the BMI tile.
  - Done when: size advice uses the bust/chest value, the size labels follow the toggle, and BMI appears nowhere in the app.
  - Code: body ranges [validation.js:3](backend/validation.js#L3), KPI tiles [index.html:142](frontend/index.html#L142), size systems [app.js:22](frontend/app.js#L22)

- [ ] **4. Simpler uploads, and paid 3D models that survive a reload** · `P2 · M`
  Make "Upload photo" the main path. Move the Tripo3D option into a collapsed "Advanced" section. Save generation jobs to SQLite so a reload or a server restart doesn't lose a model you've paid for.
  - Progress: the Tripo3D option now sits in a collapsed "Advanced" card (Part 2). Saving jobs is still to do.
  - Done when: after a reload during generation, the job resumes and the finished model still appears.
  - Code: job storage [server.js:21](backend/server.js#L21), polling [app.js:2266](frontend/app.js#L2266), panel [index.html:344](frontend/index.html#L344)

- [ ] **5. Smooth slider performance** · `P2 · S`
  Rebuild the mannequin at most once per animation frame (`requestAnimationFrame`), and work out the fit zones once per update.
  - Progress: mannequin rebuilds are now limited to one per frame (Part 2). Fit zones are still worked out several times per update.
  - Done when: dragging any body slider stays smooth on a mid-range phone.
  - Code: slider handlers [app.js:2017](frontend/app.js#L2017), mesh rebuild [app.js:556](frontend/app.js#L556)

- [ ] **6. "Find my size" flow** · `P2 · M`
  A short guided flow (about three questions) that ends with a recommended size and how confident the app is in it.
  - Done when: a first-time user gets a size and a confidence level in under a minute without touching the sliders.

- [ ] **7. Saved looks and side-by-side comparison** · `P3 · M`
  Let users save outfits and compare two looks next to each other.
  - Done when: saved looks are still there after a reload, and any two can be shown side by side.

---

## Part 2: Realistic mannequin & wardrobe (in progress)

A realistic MakeHuman body shaped from your measurements, always in underwear, dressed from a wardrobe.
Needed before Part 1 #3: menswear sizes use the male body type built here.

**Done**
- [x] Body model build script and model file: [build-mannequin.py](tools/build-mannequin.py) creates [mannequin.glb](frontend/assets/mannequin.glb) and [mannequin.json](frontend/assets/mannequin.json) (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Body shapes worked out from cm measurements; every preset and both body types hit their targets [mannequin.js](frontend/mannequin.js) (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Body type (female, neutral, male), 8 skin tones and 4 hair choices, saved with your settings (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Underwear always on, with straight edges and a smooth bra (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Clothes built on the body using a tape-measure outline: tops hang from the bust, and tops and trousers never poke through each other (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Loading progress, with the simple mannequin as a fallback (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Wardrobe card: start undressed, wear or take off any item, "Take everything off", hover preview, worn counts on the tabs, settings for the worn item (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Fit Map directly under the 3D view (no white gap); AI 3D preview moved to a collapsed "Advanced" card (feat(fitting-room): realistic mannequin, underwear and wardrobe)
- [x] Style score, fit map and recommended size work with any number of worn items (feat(fitting-room): realistic mannequin, underwear and wardrobe)

**To do**
- [ ] **Hair renders grey-white.** Tint the hair, and add a hair colour picker.
  - Done when: every hairstyle shows a natural colour, and the colour can be changed.
- [ ] **Eyes look white.** The cornea layer is probably drawn as solid.
  - Done when: the iris and pupil are visible from the front at default zoom.
- [ ] **Ragged sleeve ends, and a shirt hem that dips between the legs.**
  - Done when: sleeve ends and hems are straight at every body preset.
- [ ] **Check the remaining items on the new mannequin:** the skirt, knit and tee, and uploaded photos on the new clothes.
  - Done when: every wardrobe item looks right on all four presets, with and without a photo.
- [ ] **Check the mobile layout** of the new controls and the Wardrobe in the mobile settings panel.
  - Done when: everything is usable at 375 px wide with no sideways scrolling.
- [ ] **Tests for the shape solver** in [mannequin.js](frontend/mannequin.js).
  - Done when: a test fails if a preset stops matching its measurements.
- [ ] **Credit MakeHuman (CC0)** in the README.
- [ ] **Smaller model file** (5.1 MB today): compress the shape data, or serve it gzipped.
  - Done when: the mannequin downloads in under 2.5 MB.

**Known limits**
- The bust/chest is still estimated from shoulders and weight until Part 1 #3 adds a bust input.
- Very large bodies push the shapes to 3× their designed range; beyond that, the mannequin stops following the measurements.
- Three.js loads twice, because the AI 3D preview's viewer bundles its own copy. It works, but adds download size.

---

## Bugs found in the review

- [x] Shoes are ignored when scoring colour harmony. Fixed in Part 2: the score uses every worn item. (feat(fitting-room): realistic mannequin, underwear and wardrobe) [app.js:235](frontend/app.js#L235)
- [x] The formality warning always says "top vs shoe", even when the bottom is the item that doesn't match. Fixed in Part 2: it names the two items that clash. (feat(fitting-room): realistic mannequin, underwear and wardrobe) [app.js:297](frontend/app.js#L297)
- [ ] The torso-to-leg ratio uses the wrong formula (torso ÷ (height × 0.62)). [app.js:1599](frontend/app.js#L1599)
- [ ] After a reload, an uploaded garment keeps its name and colour but loses its image, with no explanation. [app.js:2460](frontend/app.js#L2460)
- [ ] Raw error messages from Tripo3D are shown to users. [server.js:98](backend/server.js#L98)

---

## Later

- [ ] Rotate the 3D view with the arrow keys.
- [ ] Clearer labels: "Inseam drip" → "Leg length", "Hip width (circumference)" → "Hips", "Mesh" → "Wireframe".
- [ ] A first-run tour of the 3D Room.
- [ ] Undo for outfit and measurement changes.
- [ ] Tests for the fit and scoring logic (today the tests cover the server only).
- [ ] Login and rate limiting on the 3D generation endpoint before any public deployment.
