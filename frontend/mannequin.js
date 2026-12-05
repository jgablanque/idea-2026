'use strict';

// Realistic mannequin: MakeHuman body (frontend/assets/mannequin.glb, built by tools/build-mannequin.py)
// shaped from centimetre measurements, with underwear and garments grown from the body surface.
// The measurement solver is pure and loads in Node for tests; the 3D part needs THREE passed in.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.beYouMannequin = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const SKIN_TONES = ['#f6dccb', '#eac3a3', '#dba684', '#c78c66', '#a96f4c', '#8b5639', '#6c4029', '#4b2b1c'];
  const BODY_TYPES = { female: 0, neutral: 0.5, male: 1 };
  const HAIR_STYLES = ['bob', 'short', 'ponytail', 'none'];
  const SOLVED = ['bust', 'waist', 'hips', 'shoulders', 'torso'];
  // ponytail: shapes may be pushed to 3x their designed range; beyond that the body stops following (see `achieved`)
  const SHAPE_LIMIT = 3;
  const AVERAGE_TORSO_PER_CM_HEIGHT = 51 / 174; // the app's default torso length at its default height

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function measuresFor(model, weights) {
    const out = { ...model.base.measures };
    for (const [shape, w] of Object.entries(weights)) {
      if (!w) continue;
      for (const [key, delta] of Object.entries(model.deltas[shape].measures)) out[key] += w * delta;
    }
    return out;
  }

  function landmarksFor(model, weights) {
    const out = {};
    for (const [bone, p] of Object.entries(model.base.landmarks)) out[bone] = p.slice();
    for (const [shape, w] of Object.entries(weights)) {
      if (!w) continue;
      for (const [bone, d] of Object.entries(model.deltas[shape].landmarks)) {
        for (let i = 0; i < 3; i++) out[bone][i] += w * d[i];
      }
    }
    return out;
  }

  function solveLinear(a, b) {
    const n = b.length;
    const m = a.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let pivot = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[pivot][c])) pivot = r;
      if (Math.abs(m[pivot][c]) < 1e-9) return null;
      [m[c], m[pivot]] = [m[pivot], m[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = m[r][c] / m[c][c];
        for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
      }
    }
    return m.map((row, i) => row[n] / row[i]);
  }

  function signedWeights(x) {
    const w = {};
    for (const key of SOLVED) {
      w[`${key}_up`] = Math.max(0, x[key]);
      w[`${key}_down`] = Math.max(0, -x[key]);
    }
    return w;
  }

  /**
   * Shape amounts that make the model match the given body (cm, kg).
   * target: { height, weight, bust, waist, hips, shoulders, torsoLength, bodyType }
   * Returns { weights, scale, achieved } where achieved holds the resulting measurements in cm.
   */
  function solveShapes(model, target) {
    const fixed = {
      male: BODY_TYPES[target.bodyType] !== undefined ? BODY_TYPES[target.bodyType] : 0,
      weight_up: 0,
      weight_down: 0
    };
    const bmi = target.weight / Math.pow(target.height / 100, 2);
    const fat = clamp((bmi - 22) / 6, -1, 2);
    fixed.weight_up = Math.max(0, fat);
    fixed.weight_down = Math.max(0, -fat);

    const fixedMeasures = measuresFor(model, fixed);
    // Torso length is relative: the app's 51 cm at 174 cm tall means "average proportions".
    const torsoRatio = target.torsoLength / (AVERAGE_TORSO_PER_CM_HEIGHT * target.height);
    const realTarget = {
      bust: target.bust,
      waist: target.waist,
      hips: target.hips,
      shoulders: target.shoulders,
      torso: fixedMeasures.torso * (target.height / fixedMeasures.height) * torsoRatio
    };

    let x = { bust: 0, waist: 0, hips: 0, shoulders: 0, torso: 0 };
    for (let iteration = 0; iteration < 8; iteration++) {
      const current = measuresFor(model, { ...fixed, ...signedWeights(x) });
      const scale = target.height / current.height;
      const columns = SOLVED.map((key) => {
        const goal = realTarget[key] / scale - fixedMeasures[key];
        const up = x[key] > 1e-6 || (Math.abs(x[key]) <= 1e-6 && goal >= 0);
        const shape = model.deltas[`${key}_${up ? 'up' : 'down'}`].measures;
        return SOLVED.map((m) => (up ? shape[m] : -shape[m]));
      });
      const a = SOLVED.map((_, row) => columns.map((col) => col[row]));
      const b = SOLVED.map((key) => realTarget[key] / scale - fixedMeasures[key]);
      const solution = solveLinear(a, b);
      if (!solution) break;
      const next = {};
      SOLVED.forEach((key, i) => { next[key] = clamp(solution[i], -SHAPE_LIMIT, SHAPE_LIMIT); });
      x = next;
    }

    const weights = { ...fixed, ...signedWeights(x) };
    const final = measuresFor(model, weights);
    const scale = target.height / final.height;
    const achieved = {};
    for (const key of ['height', ...SOLVED]) achieved[key] = Math.round(final[key] * scale * 10) / 10;
    return { weights, scale, achieved, measures: final, landmarks: landmarksFor(model, weights) };
  }

  /* ---------------------------------------------------------------------------------------------
     3D part (browser only)
     --------------------------------------------------------------------------------------------- */

  const REGION = { head: 1, torso: 2, pelvis: 3, upperarm: 4, lowerarm: 5, hand: 6, thigh: 7, calf: 8, foot: 9 };
  const UNDERWEAR_HEX = '#cfc5ba';
  const MIN_ROOM_CM = 0.35;
  const isArmRegion = (reg) => reg === REGION.upperarm || reg === REGION.lowerarm || reg === REGION.hand;

  function load(THREE, GLTFLoader, glbUrl, jsonUrl, onProgress) {
    const modelPromise = fetch(jsonUrl).then((r) => {
      if (!r.ok) throw new Error(`Mannequin data failed to load (${r.status}).`);
      return r.json();
    });
    const gltfPromise = new Promise((resolve, reject) => {
      new GLTFLoader().load(glbUrl, resolve, (event) => {
        if (onProgress && event.total) onProgress(event.loaded / event.total);
      }, reject);
    });
    return Promise.all([gltfPromise, modelPromise]).then(([gltf, model]) => createMannequin(THREE, gltf.scene, model));
  }

  function createMannequin(THREE, scene, model) {
    const group = new THREE.Group();
    const meshes = {};
    scene.traverse((obj) => { if (obj.isMesh) meshes[obj.name] = obj; });
    if (!meshes.body) throw new Error('The mannequin file has no body mesh.');
    Object.values(meshes).forEach((mesh) => group.add(mesh));

    const body = meshes.body;
    const geometry = body.geometry;
    const basePos = geometry.attributes.position.array;
    const regions = geometry.attributes._region.array;
    const index = geometry.index.array;
    const vertexCount = basePos.length / 3;
    const morphs = geometry.morphAttributes.position;
    const morphIndex = body.morphTargetDictionary;

    // Vertices split at UV seams share a position; average their normals so offsets never crack.
    const weld = new Int32Array(vertexCount);
    const seen = new Map();
    for (let i = 0; i < vertexCount; i++) {
      const key = `${basePos[i * 3].toFixed(5)},${basePos[i * 3 + 1].toFixed(5)},${basePos[i * 3 + 2].toFixed(5)}`;
      if (!seen.has(key)) seen.set(key, i);
      weld[i] = seen.get(key);
    }

    for (const [name, mesh] of Object.entries(meshes)) {
      const material = mesh.material;
      if (name.startsWith('hair_') || name === 'eyebrows' || name === 'eyelashes') {
        Object.assign(material, { alphaTest: 0.45, transparent: false, side: THREE.DoubleSide, depthWrite: true });
      }
      if (name === 'body') material.roughness = 0.62;
      material.needsUpdate = true;
    }

    const garments = new THREE.Group();
    group.add(garments);
    const deformed = new Float32Array(basePos.length);
    const normals = new Float32Array(basePos.length);
    let shapeKey = null;
    let solved = null;

    function applyShapes(weights) {
      for (const mesh of Object.values(meshes)) {
        if (!mesh.morphTargetDictionary) continue;
        for (const [name, i] of Object.entries(mesh.morphTargetDictionary)) {
          mesh.morphTargetInfluences[i] = weights[name] || 0;
        }
      }
      deformed.set(basePos);
      for (const [name, w] of Object.entries(weights)) {
        if (!w || morphIndex[name] === undefined) continue;
        const delta = morphs[morphIndex[name]].array;
        for (let i = 0; i < deformed.length; i++) deformed[i] += w * delta[i];
      }
      // Vertex normals of the deformed body, welded across seams.
      normals.fill(0);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let t = 0; t < index.length; t += 3) {
        const i0 = index[t] * 3, i1 = index[t + 1] * 3, i2 = index[t + 2] * 3;
        a.set(deformed[i1] - deformed[i0], deformed[i1 + 1] - deformed[i0 + 1], deformed[i1 + 2] - deformed[i0 + 2]);
        b.set(deformed[i2] - deformed[i0], deformed[i2 + 1] - deformed[i0 + 1], deformed[i2 + 2] - deformed[i0 + 2]);
        c.crossVectors(a, b);
        for (const i of [index[t], index[t + 1], index[t + 2]]) {
          const w = weld[i] * 3;
          normals[w] += c.x; normals[w + 1] += c.y; normals[w + 2] += c.z;
        }
      }
      for (let i = 0; i < vertexCount; i++) {
        const w = weld[i] * 3;
        const len = Math.hypot(normals[w], normals[w + 1], normals[w + 2]) || 1;
        normals[i * 3] = normals[w] / len;
        normals[i * 3 + 1] = normals[w + 1] / len;
        normals[i * 3 + 2] = normals[w + 2] / len;
      }
    }

    // Lowest point of the pelvis region near the centre line ≈ crotch height.
    function crotchY() {
      let y = Infinity;
      for (let i = 0; i < vertexCount; i++) {
        if (regions[i] === REGION.pelvis && Math.abs(deformed[i * 3]) < 0.025) y = Math.min(y, deformed[i * 3 + 1]);
      }
      return y;
    }

    function convexHull(points) {
      const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (pts.length < 3) return pts;
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = [], upper = [];
      for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
      }
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
      }
      return lower.slice(0, -1).concat(upper.slice(0, -1));
    }

    // Distance from `c` along direction (dx, dz) to the edge of a convex polygon.
    function rayToHull(c, dx, dz, hull) {
      let best = 0;
      for (let k = 0; k < hull.length; k++) {
        const p = hull[k], q = hull[(k + 1) % hull.length];
        const ex = q[0] - p[0], ez = q[1] - p[1];
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den;
        const s = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den;
        if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) best = Math.max(best, t);
      }
      return best;
    }

    /**
     * Tape-measure envelope of the torso between two heights: per 1 cm slice, the convex outline of the body
     * (arms excluded), so fabric spans hollows instead of following them. Below `drapeFrom` the outline may
     * shrink by at most `drapeSlope` per unit height, so a top falls from the bust rather than tucking under it.
     */
    function torsoEnvelope(yFrom, yTo, drapeFrom, drapeSlope) {
      const BIN = 0.01, SECTORS = 72;
      if (!(yTo > yFrom)) return null;
      const bins = Math.floor((yTo - yFrom) / BIN) + 1;
      const pts = Array.from({ length: bins }, () => []);
      for (let i = 0; i < vertexCount; i++) {
        const reg = regions[i];
        if (reg !== REGION.torso && reg !== REGION.pelvis && reg !== REGION.thigh) continue;
        const yy = deformed[i * 3 + 1];
        if (yy < yFrom || yy > yTo) continue;
        pts[Math.round((yy - yFrom) / BIN)].push([deformed[i * 3], deformed[i * 3 + 2]]);
      }
      const hulls = pts.map(convexHull);
      // A sparse slice borrows the outline of the nearest slice below it (or above, at the bottom).
      for (let b = 0; b < bins; b++) {
        if (hulls[b].length >= 3) continue;
        let k = b - 1;
        while (k >= 0 && hulls[k].length < 3) k--;
        if (k < 0) { k = b + 1; while (k < bins && hulls[k].length < 3) k++; }
        if (k < 0 || k >= bins) return null;
        hulls[b] = hulls[k];
      }

      // Body axis: x = 0 (the body is symmetric), z = slice centre smoothed over ±3 cm so it never jumps.
      const rawZ = hulls.map((h) => h.reduce((s, p) => s + p[1], 0) / h.length);
      const centreZ = rawZ.map((_, b) => {
        let sum = 0, n = 0;
        for (let k = Math.max(0, b - 3); k <= Math.min(bins - 1, b + 3); k++) { sum += rawZ[k]; n++; }
        return sum / n;
      });
      let radii = hulls.map((hull, b) => {
        const r = new Float32Array(SECTORS);
        for (let s = 0; s < SECTORS; s++) {
          const a = (s / SECTORS) * Math.PI * 2;
          r[s] = rayToHull([0, centreZ[b]], Math.cos(a), Math.sin(a), hull);
        }
        return r;
      });
      if (drapeFrom !== undefined) {
        const step = drapeSlope * BIN;
        for (let b = Math.min(bins - 2, Math.floor((drapeFrom - yFrom) / BIN)); b >= 0; b--) {
          for (let s = 0; s < SECTORS; s++) radii[b][s] = Math.max(radii[b][s], radii[b + 1][s] - step);
        }
      }
      // Closing filter over ±3 slices and ±2 sectors: spread outward (max), then average over the same window.
      // Small bumps become a smooth shape, and the result is never inside the body (every window holds a max
      // taken over a window that contains the centre).
      const filter = (src, reduce) => src.map((_, b) => {
        const out = new Float32Array(SECTORS);
        for (let s = 0; s < SECTORS; s++) {
          let acc = 0, n = 0;
          for (let k = Math.max(0, b - 3); k <= Math.min(bins - 1, b + 3); k++) {
            for (let d = -2; d <= 2; d++) {
              const v = src[k][(s + d + SECTORS) % SECTORS];
              acc = reduce === 'max' ? Math.max(acc, v) : acc + v;
              n++;
            }
          }
          out[s] = reduce === 'max' ? acc : acc / n;
        }
        return out;
      });
      radii = filter(filter(radii, 'max'), 'mean');

      const radiusAt = (b, a) => {
        const s0 = Math.floor(a) % SECTORS, s1 = (s0 + 1) % SECTORS, f = a - Math.floor(a);
        return radii[b][s0] * (1 - f) + radii[b][s1] * f;
      };
      return {
        // Point (px, yy, pz) pushed out to the envelope plus `room` (model units), or null outside it.
        place(px, yy, pz, room) {
          const fb = (yy - yFrom) / BIN;
          if (fb < 0 || fb > bins - 1) return null;
          const b0 = Math.floor(fb), b1 = Math.min(bins - 1, b0 + 1), fy = fb - b0;
          const cz = centreZ[b0] * (1 - fy) + centreZ[b1] * fy;
          const dx = px, dz = pz - cz;
          const r = Math.hypot(dx, dz);
          if (r < 1e-6) return null;
          const a = ((Math.atan2(dz, dx) / (Math.PI * 2)) + 1) % 1 * SECTORS;
          const hullR = radiusAt(b0, a) * (1 - fy) + radiusAt(b1, a) * fy;
          const out = Math.max(r, hullR) + room;
          return [(dx / r) * out, yy, cz + (dz / r) * out];
        }
      };
    }

    /**
     * Garment grown from the body: keeps triangles whose three vertices pass `select` and that reach into
     * `yRange` ([low, high]); vertices past the range are clamped onto it, so hems and necklines are straight.
     * Each vertex is pushed out by `roomCm(i)` (to the tape-measure envelope where one is given, otherwise
     * along the body normal) and coloured by `colorOf(i)`.
     */
    function surfaceGarment(select, roomCm, colorOf, material, envelope, yRange) {
      const lo = yRange ? yRange[0] : -Infinity, hi = yRange ? yRange[1] : Infinity;
      // Sleeves end by arm length, not height, so arm vertices are never cut or clamped.
      const inRange = (i) => isArmRegion(regions[i]) || (deformed[i * 3 + 1] >= lo && deformed[i * 3 + 1] <= hi);
      const keep = new Int32Array(vertexCount).fill(-1);
      const positions = [], colors = [], uvs = [], indices = [], source = [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const chosen = new Uint8Array(vertexCount);
      for (let i = 0; i < vertexCount; i++) chosen[i] = select(i) ? 1 : 0;
      for (let t = 0; t < index.length; t += 3) {
        const tri = [index[t], index[t + 1], index[t + 2]];
        if (!tri.every((i) => chosen[i]) || !tri.some(inRange)) continue;
        for (const i of tri) {
          if (keep[i] === -1) {
            keep[i] = positions.length / 3;
            source.push(i);
            const room = Math.max(MIN_ROOM_CM, roomCm(i)) / 100 / solved.scale;
            const px = deformed[i * 3], pz = deformed[i * 3 + 2];
            const py = isArmRegion(regions[i]) ? deformed[i * 3 + 1] : clamp(deformed[i * 3 + 1], lo, hi);
            const placed = envelope && !isArmRegion(regions[i]) ? envelope.place(px, py, pz, room) : null;
            const x = placed ? placed[0] : px + normals[i * 3] * room;
            const y = placed ? placed[1] : py + normals[i * 3 + 1] * room;
            const z = placed ? placed[2] : pz + normals[i * 3 + 2] * room;
            positions.push(x, y, z);
            const col = colorOf(i);
            colors.push(col.r, col.g, col.b);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          }
          indices.push(keep[i]);
        }
      }
      if (!indices.length) return null;
      // Front-facing planar projection: photo on the front half of the texture, base colour behind.
      for (let v = 0; v < positions.length / 3; v++) {
        const x = positions[v * 3], y = positions[v * 3 + 1];
        const facingFront = normals[source[v] * 3 + 2] >= 0;
        const u = (x - minX) / Math.max(1e-6, maxX - minX);
        uvs.push(facingFront ? u * 0.5 : 0.5 + u * 0.5, (y - minY) / Math.max(1e-6, maxY - minY));
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      return new THREE.Mesh(geom, material);
    }

    function garmentMaterial(params, colorHex, texture, layer) {
      const material = new THREE.MeshStandardMaterial({
        color: texture && !params.fitMap ? 0xffffff : colorHex,
        map: texture && !params.fitMap ? texture : null,
        vertexColors: Boolean(params.fitMap),
        roughness: 0.7,
        metalness: 0.02,
        side: THREE.DoubleSide,
        wireframe: params.wireframe,
        polygonOffset: true,
        polygonOffsetFactor: -1 - layer,
        polygonOffsetUnits: -1 - layer
      });
      if (params.fitMap) material.color.set(0xffffff);
      return material;
    }

    function lerp(a, b, t) { return a + (b - a) * clamp(t, 0, 1); }

    function buildClothes(params) {
      garments.children.slice().forEach((child) => {
        child.geometry.dispose();
        child.material.dispose();
        garments.remove(child);
      });

      const m = solved.measures;
      const lm = solved.landmarks;
      const bustY = m.bustY, waistY = m.waistY, hipsY = m.hipsY;
      const crotch = crotchY();
      const shoulderY = (lm.upperarm_l[1] + lm.upperarm_r[1]) / 2;
      const ankleY = (lm.foot_l[1] + lm.foot_r[1]) / 2;
      const kneeY = (lm.calf_l[1] + lm.calf_r[1]) / 2;
      const y = (i) => deformed[i * 3 + 1];
      const r = (i) => regions[i];
      const isArm = (i) => r(i) === REGION.upperarm || r(i) === REGION.lowerarm || r(i) === REGION.hand;
      const neutral = new THREE.Color(UNDERWEAR_HEX);
      const plain = () => neutral;

      // Arm parameter: 0 at the shoulder, 1 at the elbow, 2 at the wrist (per side).
      const armT = (i) => {
        const side = deformed[i * 3] >= 0 ? 'l' : 'r';
        const s = lm[`upperarm_${side}`], e = lm[`lowerarm_${side}`], w = lm[`hand_${side}`];
        const p = [deformed[i * 3], deformed[i * 3 + 1], deformed[i * 3 + 2]];
        const along = (a, b) => {
          const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
          return ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / len2;
        };
        const t = along(s, e);
        return t <= 1 ? t : 1 + along(e, w);
      };

      const envelopeLow = crotch + 0.02, envelopeHigh = shoulderY - 0.04;
      const bodyEnvelope = torsoEnvelope(envelopeLow, envelopeHigh);

      // Underwear: always on, so the body is never shown uncovered.
      const briefs = surfaceGarment(
        (i) => r(i) === REGION.pelvis || r(i) === REGION.torso || r(i) === REGION.thigh,
        () => 0.15, plain, garmentMaterial({ wireframe: params.wireframe }, UNDERWEAR_HEX, null, 0),
        null, [crotch - 0.045, hipsY + 0.06]);
      if (briefs) garments.add(briefs);
      if (solved.weights.male < 0.75) {
        const braRange = [bustY - 0.085, bustY + 0.07];
        const bra = surfaceGarment(
          (i) => r(i) === REGION.torso,
          () => 0.2, plain, garmentMaterial({ wireframe: params.wireframe }, UNDERWEAR_HEX, null, 0),
          bodyEnvelope, braRange);
        if (bra) garments.add(bra);
      }

      // Room (cm) around the body from a fit zone's ease; 1.2 cm when there is no zone.
      const roomOf = (zone) => (zone ? zone.ease / (2 * Math.PI) : 1.2);

      const top = params.outfit.top;
      const bottom = params.outfit.bottom;
      const skirtFlare = bottom ? ({ slim: 1, tailored: 3, relaxed: 6, oversized: 10 }[bottom.cut] || 4) : 0;
      const legRoom = bottom ? ({ slim: 0.5, tailored: 0.9, relaxed: 1.6, oversized: 2.6 }[bottom.cut] || 1) : 0;
      // Room the bottom garment takes at a height, so a top hanging over it always stays outside it.
      const bottomRoomAt = (yy) => {
        if (!bottom) return 0;
        const zones = params.fit.bottom;
        const flare = bottom.styleType === 'skirt' ? skirtFlare : 0;
        if (yy >= crotch) return lerp(roomOf(zones.hips), roomOf(zones.waist), (yy - hipsY) / Math.max(0.01, waistY - hipsY)) + flare;
        return legRoom + flare;
      };

      // Top
      if (top) {
        const topZones = params.fit.top;
        const sleeveEnd = top.styleType === 'tee' ? 0.5 : 1.85;
        const hemY = { blazer: crotch + 0.03, shirt: hipsY - 0.02, knit: hipsY + 0.01, tee: hipsY + 0.02 }[top.styleType] || hipsY;
        const topColor = new THREE.Color(top.hex);
        const topZoneOf = (i) => {
          if (isArm(i) || y(i) > bustY + 0.06) return topZones.shoulders;
          return y(i) >= (bustY + waistY) / 2 ? topZones.chest : topZones.waist;
        };
        const necklineY = lm.neck_01[1] - 0.012;
        const topMesh = surfaceGarment(
          (i) => r(i) !== REGION.hand && r(i) !== REGION.foot && r(i) !== REGION.calf &&
            (!isArm(i) || armT(i) < sleeveEnd),
          (i) => {
            if (isArm(i)) return Math.max(0.6, roomOf(topZones.chest) * 0.35);
            if (y(i) > shoulderY - 0.03) return Math.max(0.4, (topZones.shoulders ? topZones.shoulders.ease : 1) / 2);
            const room = lerp(roomOf(topZones.waist), roomOf(topZones.chest), (y(i) - waistY) / Math.max(0.01, bustY - waistY));
            return y(i) < waistY + 0.03 ? Math.max(room, bottomRoomAt(y(i)) + 0.4) : room;
          },
          (i) => params.colorForZone(topZoneOf(i), topColor),
          garmentMaterial(params, top.hex, params.textures.top, 2),
          torsoEnvelope(envelopeLow, envelopeHigh, bustY, 0.45),
          [hemY, necklineY]);
        if (topMesh) garments.add(topMesh);
      }

      // Bottom
      if (bottom) {
        const botZones = params.fit.bottom;
        const botColor = new THREE.Color(bottom.hex);
        const waistBandY = waistY - 0.015;
        if (bottom.styleType === 'skirt') {
          const ring = (atY, flareCm, zone) => {
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (let i = 0; i < vertexCount; i++) {
              if (isArm(i) || Math.abs(y(i) - atY) > 0.012) continue;
              minX = Math.min(minX, deformed[i * 3]); maxX = Math.max(maxX, deformed[i * 3]);
              minZ = Math.min(minZ, deformed[i * 3 + 2]); maxZ = Math.max(maxZ, deformed[i * 3 + 2]);
            }
            const room = (Math.max(MIN_ROOM_CM, roomOf(zone)) + flareCm) / 100 / solved.scale;
            return {
              y: atY, rx: (maxX - minX) / 2 + room, rz: (maxZ - minZ) / 2 + room,
              cz: (maxZ + minZ) / 2, color: params.colorForZone(zone, botColor)
            };
          };
          const rings = [ring(kneeY - 0.12, skirtFlare, botZones.hips), ring(hipsY, 0, botZones.hips), ring(waistBandY, 0, botZones.waist)];
          const skirtGeom = params.loft(rings);
          skirtGeom.translate(0, 0, rings[1].cz);
          if (!params.fitMap) skirtGeom.deleteAttribute('color');
          garments.add(new THREE.Mesh(skirtGeom, garmentMaterial(params, bottom.hex, params.textures.bottom, 2)));
        } else {
          const wide = bottom.styleType === 'wide';
          const botZoneOf = (i) => {
            if (y(i) < crotch) return botZones.inseam;
            return y(i) > (hipsY + waistY) / 2 ? botZones.waist : botZones.hips;
          };
          const botMesh = surfaceGarment(
            (i) => !isArm(i) && r(i) !== REGION.foot && r(i) !== REGION.head,
            (i) => {
              if (y(i) >= crotch) {
                return lerp(roomOf(botZones.hips), roomOf(botZones.waist), (y(i) - hipsY) / Math.max(0.01, waistY - hipsY));
              }
              const belowKnee = clamp((kneeY - y(i)) / Math.max(0.01, kneeY - ankleY), 0, 1);
              return legRoom + (wide ? belowKnee * 3.5 : 0);
            },
            (i) => params.colorForZone(botZoneOf(i), botColor),
            garmentMaterial(params, bottom.hex, params.textures.bottom, 1),
            bodyEnvelope,
            [ankleY + 0.025, waistBandY]);
          if (botMesh) garments.add(botMesh);
        }
      }

      // Shoes
      const shoes = params.outfit.shoes;
      if (shoes) {
        const bootTop = shoes.styleType === 'boot' ? ankleY + 0.13 : ankleY + 0.01;
        const shoeMesh = surfaceGarment(
          (i) => r(i) === REGION.foot || (r(i) === REGION.calf && y(i) < bootTop),
          () => 0.5,
          () => new THREE.Color(shoes.hex),
          garmentMaterial({ ...params, fitMap: false }, shoes.hex, params.textures.shoes, 3));
        if (shoeMesh) garments.add(shoeMesh);
      }
    }

    return {
      group,
      /**
       * params: { body, bodyType, skinTone, hair, outfit, fit, textures, fitMap, wireframe, colorForZone, loft, bust }
       */
      update(params) {
        const key = JSON.stringify([params.body, params.bodyType, params.bust]);
        if (key !== shapeKey) {
          solved = solveShapes(model, {
            height: params.body.height,
            weight: params.body.weight,
            bust: params.bust,
            waist: params.body.waistGirth,
            hips: params.body.hipWidth,
            shoulders: params.body.shoulderWidth,
            torsoLength: params.body.torsoLength,
            bodyType: params.bodyType
          });
          applyShapes(solved.weights);
          group.scale.setScalar(solved.scale);
          shapeKey = key;
        }
        body.material.color.set(SKIN_TONES[params.skinTone] || SKIN_TONES[2]).multiplyScalar(1.2);
        for (const [name, mesh] of Object.entries(meshes)) {
          if (name.startsWith('hair_')) mesh.visible = name === `hair_${params.hair}`;
          mesh.material.wireframe = params.wireframe;
        }
        buildClothes(params);
        return solved.achieved;
      },
      dispose() {
        group.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) obj.material.dispose();
        });
      }
    };
  }

  return { SKIN_TONES, BODY_TYPES, HAIR_STYLES, solveShapes, measuresFor, landmarksFor, load };
});
