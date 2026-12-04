# 3D Room Roadmap

Improvements to the 3D Room (fitting room) feature, from the senior review of 2026-12-04.

**How to use this file**
- Tick a box only after the change is committed.
- Put the commit name next to it, e.g. `- [x] Real garment size charts (feat: garment size charts)`.
- Tags: **P1** = do first, **P3** = can wait. Effort: **S** = hours, **M** = a day or two, **L** = several days.

---

## Main items (in priority order)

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
  - Done when: after a reload during generation, the job resumes and the finished model still appears.
  - Code: job storage [server.js:21](backend/server.js#L21), polling [app.js:2266](frontend/app.js#L2266), panel [index.html:344](frontend/index.html#L344)

- [ ] **5. Smooth slider performance** · `P2 · S`
  Rebuild the mannequin at most once per animation frame (`requestAnimationFrame`), and work out the fit zones once per update.
  - Done when: dragging any body slider stays smooth on a mid-range phone.
  - Code: slider handlers [app.js:2017](frontend/app.js#L2017), mesh rebuild [app.js:556](frontend/app.js#L556)

- [ ] **6. "Find my size" flow** · `P2 · M`
  A short guided flow (about three questions) that ends with a recommended size and how confident the app is in it.
  - Done when: a first-time user gets a size and a confidence level in under a minute without touching the sliders.

- [ ] **7. Saved looks and side-by-side comparison** · `P3 · M`
  Let users save outfits and compare two looks next to each other.
  - Done when: saved looks are still there after a reload, and any two can be shown side by side.

---

## Bugs found in the review

- [ ] Shoes are ignored when scoring colour harmony. [app.js:235](frontend/app.js#L235)
- [ ] The formality warning always says "top vs shoe", even when the bottom is the item that doesn't match. [app.js:297](frontend/app.js#L297)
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
