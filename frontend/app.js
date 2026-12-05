    (function () {
      'use strict';

      /* =====================================================================
         1. STATE & CURATED STUDIO DATA
         ===================================================================== */
      const BODY_DEFAULTS = {
        height: 174,
        weight: 68,
        torsoLength: 51,
        shoulderWidth: 44,
        waistGirth: 74,
        hipWidth: 96
      };

      const BODY_PRESETS = {
        petite:   { height: 158, weight: 53, torsoLength: 45, shoulderWidth: 38, waistGirth: 65, hipWidth: 88 },
        balanced: { height: 174, weight: 68, torsoLength: 51, shoulderWidth: 44, waistGirth: 74, hipWidth: 96 },
        athletic: { height: 179, weight: 76, torsoLength: 53, shoulderWidth: 49, waistGirth: 78, hipWidth: 98 },
        tall:     { height: 190, weight: 89, torsoLength: 57, shoulderWidth: 51, waistGirth: 88, hipWidth: 106 }
      };
      const SIZE_SYSTEMS = {
        uk: [`6–8`, `10`, `12–14`, `16–18`],
        us: [`2–4`, `6`, `8–10`, `12–14`],
        eu: [`34–36`, `38`, `40–42`, `44–46`],
        international: [`S`, `M`, `L`, `XL`]
      };

      const WARDROBE = {
        top: [
          { id: `top-blazer`, name: `Structured Wool Blazer`, hex: `#2f3e4e`, cut: `tailored`, formality: `smart-casual`, styleType: `blazer` },
          { id: `top-poplin`, name: `Crisp Poplin Shirt`, hex: `#eef1f4`, cut: `tailored`, formality: `formal`, styleType: `shirt` },
          { id: `top-merino`, name: `Camel Merino Knit`, hex: `#b6895b`, cut: `relaxed`, formality: `smart-casual`, styleType: `knit` },
          { id: `top-linen`,  name: `Sage Oversized Tee`, hex: `#6f8572`, cut: `oversized`, formality: `casual`, styleType: `tee` }
        ],
        bottom: [
          { id: `bot-wide`,   name: `Wide-Leg Pleated Trousers`, hex: `#383a3f`, cut: `oversized`, formality: `smart-casual`, styleType: `wide` },
          { id: `bot-chinos`, name: `Stone Tailored Chinos`, hex: `#c7bba8`, cut: `tailored`, formality: `smart-casual`, styleType: `tapered` },
          { id: `bot-denim`,  name: `Indigo Straight Denim`, hex: `#2b4263`, cut: `slim`, formality: `casual`, styleType: `straight` },
          { id: `bot-skirt`,  name: `Espresso Midi Skirt`, hex: `#4e3629`, cut: `relaxed`, formality: `formal`, styleType: `skirt` }
        ],
        shoes: [
          { id: `shoe-loafers`,  name: `Suede Penny Loafers`, hex: `#5c4033`, cut: `tailored`, formality: `smart-casual`, styleType: `loafer` },
          { id: `shoe-trainers`, name: `Minimalist White Trainers`, hex: `#f0efe9`, cut: `relaxed`, formality: `casual`, styleType: `trainer` },
          { id: `shoe-boots`,    name: `Chelsea Leather Boots`, hex: `#232225`, cut: `tailored`, formality: `smart-casual`, styleType: `boot` },
          { id: `shoe-courts`,   name: `Burgundy Court Shoes`, hex: `#6d2633`, cut: `slim`, formality: `formal`, styleType: `court` }
        ]
      };

      const AR_PRESETS = {
        'wide-leg': {
          id: `wide-leg`,
          label: `Trousers (-15°)`,
          targetTilt: -15,
          tiltTolerance: 5,
          targetDistance: 2.1,
          advice: `A low angle helps show full trouser length.`
        },
        'blazer': {
          id: `blazer`,
          label: `Top (0°)`,
          targetTilt: 0,
          tiltTolerance: 4,
          targetDistance: 1.9,
          advice: `Level framing helps show the shoulders.`
        },
        'full-look': {
          id: `full-look`,
          label: `Full look (-8°)`,
          targetTilt: -8,
          tiltTolerance: 5,
          targetDistance: 2.3,
          advice: `Step back to include your head and shoes.`
        }
      };

      let appState = {
        theme: `light`,
        activeTab: `fitting`,
        body: Object.assign({}, BODY_DEFAULTS),
        activeCategory: `top`,
        // null = nothing worn in that slot (the mannequin keeps its underwear on)
        outfit: { top: null, bottom: null, shoes: null },
        sizeSystem: `uk`,
        sizes: { top: `auto`, bottom: `auto`, shoes: `auto` },
        mannequin: { bodyType: `female`, skinTone: 2, hair: `bob` },
        fitMapEnabled: false,
        wireframeEnabled: false,
        webcamFilters: {
          hearts: false,
          distort: false,
          glow: false,
          vintage: false,
          dog: false
        },
        distortStrength: `playful`,
        arState: {
          presetId: `wide-leg`,
          tiltAngle: -15,
          distance: 2.1,
          stanceOffset: 0
        },
        suggestions: []
      };

      // In-memory uploaded garment textures/previews are not persisted by the backend.
      const sessionUploads = {
        top: null,
        bottom: null,
        shoes: null
      };
      let isGeneratingTripoModel = false;
      let localGarmentModelUrls = [];

      function clearSessionUpload(cat) {
        const upload = sessionUploads[cat];
        if (upload) {
          [upload.texture, upload.leftLegTexture, upload.rightLegTexture].forEach(function (texture) {
            if (texture) texture.dispose();
          });
        }
        sessionUploads[cat] = null;
      }

      let persistTimer = null;
      function schedulePersist() {
        if (persistTimer) clearTimeout(persistTimer);
        persistTimer = setTimeout(async function () {
          try {
            await window.beYouApi.setAppState(appState);
          } catch (err) {
            window.reportBackendError();
          }
        }, 180);
      }

      /* =====================================================================
         2. COLOUR & FIT SCIENCE HELPERS
         ===================================================================== */
      function hexToRgb(hex) {
        const clean = (hex || `#888888`).replace(`#`, ``);
        const full = clean.length === 3 ? clean.split(``).map(function (c) { return c + c; }).join(``) : clean;
        const num = parseInt(full, 16) || 0;
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
      }

      function rgbToHsl(r, g, b) {
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
          const d = max - min;
          s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
          if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
          else if (max === gn) h = ((bn - rn) / d + 2) / 6;
          else h = ((rn - gn) / d + 4) / 6;
        }
        return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
      }

      function getTokenColor(name) {
        const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return val || `#171717`;
      }

      const sizing = window.beYouSizing;
      const CATEGORY_TITLES = { top: `Top`, bottom: `Bottom`, shoes: `Shoes` };
      const CATEGORY_PLURALS = { top: `tops`, bottom: `bottoms`, shoes: `shoes` };

      const OUTFIT_CATEGORIES = [`top`, `bottom`, `shoes`];
      const UNDERWEAR_HEX = `#cfc5ba`;

      function wornItems() {
        return OUTFIT_CATEGORIES.map(function (cat) { return appState.outfit[cat]; }).filter(Boolean);
      }

      // Colour a 2D drawing uses for a slot: the garment, or underwear when nothing is worn.
      function slotHex(cat) {
        return appState.outfit[cat] ? appState.outfit[cat].hex : UNDERWEAR_HEX;
      }

      // Fit of one garment at its selected size ('auto' = recommended).
      // Null when nothing is worn there, and for shoes (no foot input yet).
      function currentFit(cat, garment) {
        if (garment === undefined) garment = appState.outfit[cat];
        if (!garment) return null;
        const recommendation = sizing.recommendSize(appState.body, cat, garment);
        if (!recommendation) return null;
        const choice = appState.sizes[cat];
        const size = sizing.SIZES.includes(choice) ? choice : recommendation.size;
        return {
          recommendation: recommendation,
          size: size,
          zones: sizing.fitGarment(appState.body, cat, garment, size)
        };
      }

      function zoneIndex(fit) {
        const map = {};
        if (fit) fit.zones.forEach(function (z) { map[z.key] = z; });
        return map;
      }

      // Size label in the selected sizing system, e.g. "10" (UK) or "M" (Intl).
      function sizeShort(size) {
        const system = SIZE_SYSTEMS[appState.sizeSystem] ? appState.sizeSystem : `uk`;
        return SIZE_SYSTEMS[system][sizing.SIZES.indexOf(size)];
      }

      // Scores the worn items; null when fewer than two are worn.
      function computeStyleScorecard() {
        const items = wornItems();
        if (items.length < 2) return null;
        const top = appState.outfit.top;
        const bot = appState.outfit.bottom;

        const colours = items.map(function (item) { return rgbToHsl.apply(null, Object.values(hexToRgb(item.hex))); });

        // Colour harmony: neutrals (s < 22) harmonize effortlessly; saturated hues check hue distance
        const saturated = colours.filter(function (c) { return c.s > 22; });
        const satCount = saturated.length;
        const hueDiff = satCount >= 2
          ? Math.min(Math.abs(saturated[0].h - saturated[1].h), 360 - Math.abs(saturated[0].h - saturated[1].h))
          : 0;
        let colourScore = 92;
        let colourNote = `Balanced neutral anchor with cohesive tonal contrast.`;

        if (satCount === 0) {
          const lightness = colours.map(function (c) { return c.l; });
          const lumSpread = Math.max.apply(null, lightness) - Math.min.apply(null, lightness);
          colourScore = lumSpread >= 20 ? 95 : 86;
          colourNote = lumSpread >= 20
            ? `Clean tonal contrast across monochrome and earth neutrals.`
            : `Low tonal contrast — adding a lighter or darker accent piece will sharpen depth.`;
        } else if (satCount === 1) {
          colourScore = 94;
          colourNote = `Single focal hue grounded cleanly by neutral supporting pieces.`;
        } else if (hueDiff <= 40) {
          colourScore = 90;
          colourNote = `Analogous colour pairing creates a calm, intentional palette.`;
        } else if (hueDiff >= 145) {
          colourScore = 88;
          colourNote = `Complementary contrast delivers bold editorial energy.`;
        } else {
          colourScore = 76;
          colourNote = `Competing mid-saturation hues — swap one garment to a neutral anchor to raise harmony.`;
        }

        // Silhouette proportion score (needs a top and a bottom)
        const b = appState.body;
        const legRatio = 1 - (b.torsoLength / b.height);
        const shoulderHipRatio = b.shoulderWidth / (b.hipWidth * 0.38);
        let silScore = 88;
        let silNote = `Balanced upper-to-lower garment volume.`;

        if (!top || !bot) {
          silScore = null;
          silNote = `Wear a top and a bottom to judge the silhouette.`;
        } else if ((top.cut === `tailored` || top.cut === `slim`) && (bot.cut === `oversized` || bot.cut === `relaxed`)) {
          silScore = 94;
          silNote = `Fitted or tailored upper cut balances wide lower drip, elongating the leg line.`;
        } else if (top.cut === `oversized` && bot.cut === `slim`) {
          silScore = 91;
          silNote = `Relaxed upper volume paired with slim trousers keeps your silhouette sharp.`;
        } else if (top.cut === `oversized` && bot.cut === `oversized`) {
          silScore = 79;
          silNote = `Double-oversized volume softens waist definition; a French tuck or belt adds structure.`;
        } else {
          silScore = shoulderHipRatio > 1.05 ? 89 : 86;
          silNote = legRatio > 0.70
            ? `Tailored vertical line works harmoniously with your elongated leg proportion.`
            : `Clean tailored proportions maintain balanced shoulder-to-hip symmetry.`;
        }

        // Formality matching
        const formRank = { active: 1, casual: 2, 'smart-casual': 3, formal: 4 };
        const ranked = items.map(function (item) { return { item: item, rank: formRank[item.formality] || 3 }; })
          .sort(function (x, y) { return x.rank - y.rank; });
        const spread = ranked[ranked.length - 1].rank - ranked[0].rank;
        let formScore = 94;
        let formNote = `All pieces align cleanly within a unified dress register.`;

        if (spread === 0) {
          formScore = 96;
          formNote = `Cohesive ${items[0].formality.replace(`-`, ` `)} dress code across every piece.`;
        } else if (spread === 1) {
          formScore = 89;
          formNote = `High-low crossover works well — relaxed contrast adds modern polish.`;
        } else {
          formScore = 72;
          formNote = `Formality gap detected (${ranked[0].item.name}: ${ranked[0].item.formality} vs ${ranked[ranked.length - 1].item.name}: ${ranked[ranked.length - 1].item.formality}) — swap one of them to unify.`;
        }

        const overall = silScore === null
          ? Math.round(colourScore * 0.5 + formScore * 0.5)
          : Math.round(colourScore * 0.35 + silScore * 0.35 + formScore * 0.30);
        return {
          overall: overall,
          colour: { score: colourScore, note: colourNote },
          silhouette: { score: silScore, note: silNote },
          formality: { score: formScore, note: formNote }
        };
      }

      /* =====================================================================
         3. PARAMETRIC 3D MANNEQUIN ENGINE (THREE.JS + 2D FALLBACK)
         ===================================================================== */
      const camCtrl = {
        azimuth: 0.42,
        polar: 1.44,
        radius: 3.15,
        targetAzimuth: 0.42,
        targetPolar: 1.44,
        targetRadius: 3.15,
        dragging: false,
        lastX: 0,
        lastY: 0,
        pinchDist: 0
      };

      let threeCtx = null;
      let fallback2dCtx = null;
      let mannequinAnimId = null;

      const TIER_TOKENS = { tight: `--error`, snug: `--warning`, relaxed: `--primary`, ideal: `--positive` };
      function tierColor(zone, fallback) {
        return zone ? new THREE.Color(getTokenColor(TIER_TOKENS[zone.tier])) : fallback;
      }

      // Radial room (m) a girth zone adds around the body; tight garments hug the body.
      function girthSpread(zone) {
        return zone ? Math.max(0.002, zone.ease / (2 * Math.PI * 100)) : 0.016;
      }

      function buildLoftedGeometry(rings, radialSegs) {
        // rings: array of { y, rx, rz, color }
        const positions = [];
        const colors = [];
        const uvs = [];
        const indices = [];
        const numRings = rings.length;
        const minY = rings[0].y;
        const maxY = rings[numRings - 1].y;

        for (let i = 0; i < numRings; i++) {
          const ring = rings[i];
          const v = (ring.y - minY) / (maxY - minY);
          for (let j = 0; j <= radialSegs; j++) {
            const u = j / radialSegs;
            const theta = u * Math.PI * 2;
            const x = Math.cos(theta) * ring.rx;
            const z = Math.sin(theta) * ring.rz;
            positions.push(x, ring.y, z);
            uvs.push(u, v);
            colors.push(ring.color.r, ring.color.g, ring.color.b);
          }
        }

        const stride = radialSegs + 1;
        for (let i = 0; i < numRings - 1; i++) {
          for (let j = 0; j < radialSegs; j++) {
            const a = i * stride + j;
            const b = (i + 1) * stride + j;
            const c = (i + 1) * stride + (j + 1);
            const d = i * stride + (j + 1);
            indices.push(a, b, d);
            indices.push(b, c, d);
          }
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute(`position`, new THREE.Float32BufferAttribute(positions, 3));
        geom.setAttribute(`color`, new THREE.Float32BufferAttribute(colors, 3));
        geom.setAttribute(`uv`, new THREE.Float32BufferAttribute(uvs, 2));
        geom.setIndex(indices);
        geom.computeVertexNormals();
        return geom;
      }

      function createGarmentTexture(image, baseColor, sourceSegment, alignment) {
        const canvas = document.createElement(`canvas`);
        const canvasSize = 1024;
        const frontPanelWidth = canvasSize / 2;
        canvas.width = canvasSize;
        canvas.height = canvasSize;
        const ctx = canvas.getContext(`2d`);
        if (!ctx) throw new Error(`Could not create a garment texture canvas.`);

        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, canvasSize, canvasSize);

        let sourceX = 0;
        let sourceWidth = image.width;
        if (sourceSegment === `left`) {
          sourceWidth = Math.max(1, Math.floor(image.width / 2));
        } else if (sourceSegment === `right`) {
          sourceX = Math.floor(image.width / 2);
          sourceWidth = Math.max(1, image.width - sourceX);
        }

        const fitScale = Math.min(frontPanelWidth / sourceWidth, canvasSize / image.height);
        const scale = fitScale * (alignment ? alignment.scale : 1);
        const drawWidth = sourceWidth * scale;
        const drawHeight = image.height * scale;
        const centerX = frontPanelWidth * (0.5 + (alignment ? alignment.offsetX : 0));
        const centerY = canvasSize * (0.5 + (alignment ? alignment.offsetY : 0));
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, frontPanelWidth, canvasSize);
        ctx.clip();
        ctx.drawImage(
          image,
          sourceX,
          0,
          sourceWidth,
          image.height,
          centerX - drawWidth / 2,
          centerY - drawHeight / 2,
          drawWidth,
          drawHeight
        );
        ctx.restore();

        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      }

      function createUploadTextureSet(upload, category) {
        const textures = { texture: null, leftLegTexture: null, rightLegTexture: null };
        if (typeof THREE === `undefined`) return textures;

        try {
          textures.texture = createGarmentTexture(upload.image, upload.baseColor, null, upload);
          if (category === `bottom`) {
            textures.leftLegTexture = createGarmentTexture(upload.image, upload.baseColor, `left`, upload);
            textures.rightLegTexture = createGarmentTexture(upload.image, upload.baseColor, `right`, upload);
          }
          return textures;
        } catch (error) {
          [textures.texture, textures.leftLegTexture, textures.rightLegTexture].forEach(function (texture) {
            if (texture) texture.dispose();
          });
          throw error;
        }
      }

      function smoothRings(rings, stepsPerSpan) {
        const steps = stepsPerSpan || 5;
        const smoothValue = function (p0, p1, p2, p3, t) {
          const t2 = t * t;
          const t3 = t2 * t;
          return 0.5 * (
            2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3
          );
        };
        const result = [];

        for (let i = 0; i < rings.length - 1; i++) {
          const previous = rings[Math.max(0, i - 1)];
          const current = rings[i];
          const next = rings[i + 1];
          const following = rings[Math.min(rings.length - 1, i + 2)];

          for (let step = 0; step < steps; step++) {
            const t = step / steps;
            result.push({
              y: current.y + (next.y - current.y) * t,
              rx: Math.max(0.001, smoothValue(previous.rx, current.rx, next.rx, following.rx, t)),
              rz: Math.max(0.001, smoothValue(previous.rz, current.rz, next.rz, following.rz, t)),
              color: current.color.clone().lerp(next.color, t)
            });
          }
        }

        result.push(rings[rings.length - 1]);
        return result;
      }

      function init3DViewport() {
        const container = document.getElementById(`viewport-3d`);
        if (!container) return;

        // Check WebGL availability cleanly
        if (typeof THREE !== `undefined`) {
          try {
            const width = container.clientWidth || 640;
            const height = container.clientHeight || 540;
            const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
            renderer.setSize(width, height);
            container.appendChild(renderer.domElement);

            const scene = new THREE.Scene();
            scene.background = new THREE.Color(getTokenColor(`--viewport-bg`));

            const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 30);

            const hemi = new THREE.HemisphereLight(0xffffff, 0x888892, 0.95);
            scene.add(hemi);

            const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.05);
            keyLight.position.set(2.5, 4.2, 3.2);
            scene.add(keyLight);

            const rimLight = new THREE.DirectionalLight(0xd8e8ff, 0.55);
            rimLight.position.set(-2.8, 2.4, -2.6);
            scene.add(rimLight);

            const grid = new THREE.GridHelper(3.2, 16, new THREE.Color(getTokenColor(`--grid-line`)), new THREE.Color(getTokenColor(`--grid-line`)));
            grid.position.y = 0;
            scene.add(grid);

            const rootGroup = new THREE.Group();
            scene.add(rootGroup);

            threeCtx = { container: container, renderer: renderer, scene: scene, camera: camera, grid: grid, rootGroup: rootGroup };
            rebuild3DMannequin();
            loadRealMannequin();

          } catch (e) {
            threeCtx = null;
          }
        }

        // Fallback 2D projected studio viewport if WebGL is unavailable
        if (!threeCtx) {
          const canvas = document.createElement(`canvas`);
          canvas.width = container.clientWidth || 640;
          canvas.height = container.clientHeight || 540;
          container.appendChild(canvas);
          fallback2dCtx = canvas.getContext(`2d`);
        }

        window.addEventListener(`resize`, function () {
          const w = container.clientWidth || 640;
          const h = container.clientHeight || 540;
          if (threeCtx) {
            threeCtx.camera.aspect = w / h;
            threeCtx.camera.updateProjectionMatrix();
            threeCtx.renderer.setSize(w, h);
          } else if (fallback2dCtx) {
            fallback2dCtx.canvas.width = w;
            fallback2dCtx.canvas.height = h;
          }
        });

        bindViewportInteractions(container);
        bindWardrobePreview();
        start3DLoop();
      }

      let realMannequin = null;
      let wardrobePreview = null; // { cat, item } shown on hover/focus, not worn
      let mannequinDirty = false;

      // Rebuilds are coalesced to at most one per animation frame (see start3DLoop).
      function rebuild3DMannequin() {
        mannequinDirty = true;
      }

      function loadRealMannequin() {
        if (!window.beYouMannequin || !window.GLTFLoader || !threeCtx) return;
        const status = document.getElementById(`mannequin-loading`);
        if (status) status.hidden = false;
        window.beYouMannequin.load(THREE, window.GLTFLoader, `/assets/mannequin.glb`, `/assets/mannequin.json`, function (fraction) {
          if (status) status.textContent = `Loading mannequin… ${Math.round(fraction * 100)}%`;
        }).then(function (mannequin) {
          realMannequin = mannequin;
          threeCtx.scene.add(mannequin.group);
          rebuild3DMannequin();
          if (status) status.hidden = true;
        }).catch(function (error) {
          console.error(`The realistic mannequin could not load; showing the simple one.`, error);
          if (status) {
            status.textContent = `Showing the simple mannequin: the realistic one could not load.`;
            setTimeout(function () { status.hidden = true; }, 5000);
          }
        });
      }

      function mannequinParams() {
        const upload = function (cat) { return sessionUploads[cat] ? sessionUploads[cat].texture : null; };
        const previewed = function (cat) { return Boolean(wardrobePreview && wardrobePreview.cat === cat); };
        const outfit = Object.assign({}, appState.outfit);
        if (wardrobePreview) outfit[wardrobePreview.cat] = wardrobePreview.item;
        return {
          body: appState.body,
          bust: sizing.bodyMeasures(appState.body).chest,
          bodyType: appState.mannequin.bodyType,
          skinTone: appState.mannequin.skinTone,
          hair: appState.mannequin.hair,
          outfit: outfit,
          fit: { top: zoneIndex(currentFit(`top`, outfit.top)), bottom: zoneIndex(currentFit(`bottom`, outfit.bottom)) },
          textures: { top: previewed(`top`) ? null : upload(`top`), bottom: previewed(`bottom`) ? null : upload(`bottom`), shoes: previewed(`shoes`) ? null : upload(`shoes`) },
          fitMap: appState.fitMapEnabled,
          wireframe: appState.wireframeEnabled,
          colorForZone: function (zone, fallback) { return appState.fitMapEnabled ? tierColor(zone, fallback) : fallback; },
          loft: function (rings) { return buildLoftedGeometry(smoothRings(rings), 28); }
        };
      }

      function buildMannequinNow() {
        if (!threeCtx) return;
        const root = threeCtx.rootGroup;
        while (root.children.length > 0) {
          const child = root.children[0];
          if (child.geometry) child.geometry.dispose();
          if (child.material) child.material.dispose();
          root.remove(child);
        }

        if (realMannequin) {
          try {
            realMannequin.update(mannequinParams());
            return;
          } catch (error) {
            console.error(`The realistic mannequin failed to update; showing the simple one.`, error);
            threeCtx.scene.remove(realMannequin.group);
            realMannequin.dispose();
            realMannequin = null;
          }
        }

        const b = appState.body;
        const topZ = zoneIndex(currentFit(`top`));
        const botZ = zoneIndex(currentFit(`bottom`));
        // Simple mannequin: empty slots are drawn as underwear-coloured basics.
        const dressed = {
          top: appState.outfit.top || { hex: UNDERWEAR_HEX, cut: `slim`, styleType: `tee` },
          bottom: appState.outfit.bottom || { hex: UNDERWEAR_HEX, cut: `slim`, styleType: `straight` },
          shoes: appState.outfit.shoes || { hex: getTokenColor(`--mannequin-skin`), styleType: `loafer` }
        };

        const hScale = b.height / 174;
        const massFactor = Math.sqrt(b.weight / 68);
        const torsoLen = (b.torsoLength / 100) * 1.04;
        const totalH = 1.74 * hScale;

        // Vertical landmarks (feet at y = 0)
        const ankleY = 0.08 * hScale;
        const kneeY = 0.46 * hScale;
        const hipY = Math.max(0.76 * hScale, totalH - torsoLen - 0.34);
        const waistY = hipY + torsoLen * 0.34;
        const chestY = hipY + torsoLen * 0.72;
        const shoulderY = hipY + torsoLen;
        const neckY = shoulderY + 0.08;
        const headY = shoulderY + 0.21;

        const hipRx = (b.hipWidth / (2 * Math.PI * 100)) * 1.15;
        const hipRz = hipRx * 0.72;
        const waistRx = (b.waistGirth / (2 * Math.PI * 100)) * 1.12;
        const waistRz = waistRx * 0.74;
        const shoulderRx = (b.shoulderWidth / 200) * 0.96;
        const chestRx = Math.max(waistRx * 1.06, shoulderRx * 0.76);
        const chestRz = chestRx * 0.68 * massFactor;

        const skinCol = new THREE.Color(getTokenColor(`--mannequin-skin`));
        const jointCol = new THREE.Color(getTokenColor(`--mannequin-joint`));
        const topCol = new THREE.Color(dressed.top.hex);
        const botCol = new THREE.Color(dressed.bottom.hex);
        const shoeCol = new THREE.Color(dressed.shoes.hex);

        const useFitMap = appState.fitMapEnabled;
        const useWire = appState.wireframeEnabled;

        // Torso / Top garment loft: garment room follows the fit at the selected size
        const topWaistSpread = girthSpread(topZ.waist);
        const topChestSpread = girthSpread(topZ.chest);
        const shoulderSpread = topZ.shoulders ? Math.max(0.002, topZ.shoulders.ease / 200) : 0.011;
        const colShoulder = useFitMap ? tierColor(topZ.shoulders, topCol) : topCol;
        const colChest = useFitMap ? tierColor(topZ.chest, topCol) : topCol;
        const colWaist = useFitMap ? tierColor(topZ.waist, topCol) : topCol;
        const colHip = useFitMap ? tierColor(botZ.hips, botCol) : botCol;
        const colBotWaist = useFitMap ? tierColor(botZ.waist, botCol) : botCol;

        const torsoRings = [
          { y: hipY - 0.03, rx: hipRx + topWaistSpread * 0.6, rz: hipRz + topWaistSpread * 0.5, color: colWaist },
          { y: waistY,      rx: waistRx + topWaistSpread,      rz: waistRz + topWaistSpread * 0.85, color: colWaist },
          { y: chestY,      rx: chestRx + topChestSpread,      rz: chestRz + topChestSpread * 0.85, color: colChest },
          { y: shoulderY,   rx: shoulderRx + shoulderSpread, rz: 0.088 * massFactor, color: colShoulder },
          { y: neckY - 0.01, rx: 0.056 * massFactor,         rz: 0.052 * massFactor, color: skinCol }
        ];

        const torsoGeom = buildLoftedGeometry(smoothRings(torsoRings), 28);
        const hasTopTex = Boolean(sessionUploads.top && sessionUploads.top.texture && !useFitMap);
        const torsoMatOpts = {
          vertexColors: !hasTopTex,
          roughness: 0.58,
          metalness: 0.05,
          wireframe: useWire,
          side: THREE.DoubleSide,
          transparent: false
        };
        if (hasTopTex) {
          torsoMatOpts.map = sessionUploads.top.texture;
          torsoMatOpts.color = new THREE.Color(0xffffff);
        }
        const torsoMesh = new THREE.Mesh(torsoGeom, new THREE.MeshStandardMaterial(torsoMatOpts));
        root.add(torsoMesh);

        // Neck & Head
        const headMat = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.45, wireframe: useWire });
        const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.046 * massFactor, 0.055 * massFactor, 0.11, 18), headMat);
        neckMesh.position.y = shoulderY + 0.05;
        root.add(neckMesh);

        const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.102, 24, 20), headMat);
        headMesh.scale.set(0.88, 1.12, 0.96);
        headMesh.position.y = headY;
        root.add(headMesh);

        // Arms (dynamic shoulder anchor & sleeve coverage)
        const armRadiusUpper = 0.046 * massFactor + topChestSpread * 0.5;
        const armRadiusWrist = 0.030 * massFactor;
        const sleeveEndFactor = dressed.top.styleType === `tee` ? 0.42 : 0.88;
        const armLen = 0.54 * hScale;

        [-1, 1].forEach(function (side) {
          const sx = side * (shoulderRx + 0.025);
          const armMat = new THREE.MeshStandardMaterial({ color: useFitMap ? colShoulder : topCol, roughness: 0.58, wireframe: useWire });
          const sleeveLen = armLen * sleeveEndFactor;
          const sleeveMesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(armRadiusUpper, Math.max(0.02, sleeveLen - armRadiusUpper * 2), 6, 16),
            armMat
          );
          sleeveMesh.position.set(sx + side * 0.035, shoulderY - sleeveLen * 0.5 - 0.02, 0);
          sleeveMesh.rotation.z = side * 0.11;
          root.add(sleeveMesh);

          if (sleeveEndFactor < 1) {
            const foreLen = armLen * (1 - sleeveEndFactor);
            const foreMesh = new THREE.Mesh(
              new THREE.CapsuleGeometry(armRadiusWrist, Math.max(0.02, foreLen - armRadiusWrist * 2), 6, 14),
              new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.5, wireframe: useWire })
            );
            foreMesh.position.set(sx + side * 0.06, shoulderY - sleeveLen - foreLen * 0.5 - 0.02, 0.01);
            foreMesh.rotation.z = side * 0.08;
            root.add(foreMesh);
          }

          const handMesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.024 * massFactor, 0.035 * massFactor, 5, 12),
            new THREE.MeshStandardMaterial({ color: jointCol, roughness: 0.45, wireframe: useWire })
          );
          handMesh.scale.set(0.8, 1.15, 0.65);
          handMesh.position.set(sx + side * 0.068, shoulderY - armLen - 0.03, 0.02);
          root.add(handMesh);
        });

        // Bottom Garment (Skirt vs Trousers)
        // Leg shape still follows the cut (no thigh/knee measurements); waist and hips follow the fit.
        const botCutSpread = { slim: 0.008, tailored: 0.020, relaxed: 0.038, oversized: 0.062 }[dressed.bottom.cut] || 0.024;
        const hipSpread = girthSpread(botZ.hips);
        const botWaistSpread = girthSpread(botZ.waist);
        const colInseam = useFitMap ? tierColor(botZ.inseam, colHip) : botCol;
        const hasBotTex = Boolean(sessionUploads.bottom && sessionUploads.bottom.texture && !useFitMap);
        const botMatOpts = {
          vertexColors: !hasBotTex,
          roughness: 0.65,
          metalness: 0.04,
          wireframe: useWire,
          side: THREE.DoubleSide,
          transparent: false
        };
        if (hasBotTex) {
          botMatOpts.map = sessionUploads.bottom.texture;
          botMatOpts.color = new THREE.Color(0xffffff);
        }

        if (dressed.bottom.styleType === `skirt`) {
          const skirtHemY = kneeY - 0.14;
          const skirtRings = [
            { y: skirtHemY, rx: hipRx + botCutSpread * 1.6, rz: hipRz + botCutSpread * 1.4, color: colInseam },
            { y: hipY - 0.02, rx: hipRx + hipSpread, rz: hipRz + hipSpread * 0.86, color: colHip },
            { y: waistY - 0.02, rx: waistRx + botWaistSpread, rz: waistRz + botWaistSpread, color: colBotWaist }
          ];
          const skirtMesh = new THREE.Mesh(buildLoftedGeometry(smoothRings(skirtRings), 28), new THREE.MeshStandardMaterial(botMatOpts));
          root.add(skirtMesh);

          // Lower legs visible beneath midi skirt
          [-1, 1].forEach(function (side) {
            const calf = new THREE.Mesh(
              new THREE.CylinderGeometry(0.058 * massFactor, 0.038 * massFactor, skirtHemY - ankleY + 0.05, 16),
              new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.5, wireframe: useWire })
            );
            calf.position.set(side * (hipRx * 0.52), (skirtHemY + ankleY) * 0.5, 0);
            root.add(calf);
          });
        } else {
          // Pelvic bridge + Two parametric trouser legs
          const pelvisRings = [
            { y: hipY - 0.10, rx: hipRx + hipSpread * 0.8, rz: hipRz + hipSpread * 0.7, color: colHip },
            { y: hipY,        rx: hipRx + hipSpread, rz: hipRz + hipSpread * 0.9, color: colHip },
            { y: waistY - 0.02, rx: waistRx + botWaistSpread, rz: waistRz + botWaistSpread * 0.85, color: colBotWaist }
          ];
          const pelvisMesh = new THREE.Mesh(buildLoftedGeometry(smoothRings(pelvisRings), 24), new THREE.MeshStandardMaterial(botMatOpts));
          root.add(pelvisMesh);

          const thighRx = 0.078 * massFactor + botCutSpread * 0.7;
          const kneeRx = 0.062 * massFactor + botCutSpread * 0.85;
          const ankleRx = dressed.bottom.styleType === `wide`
            ? 0.072 * massFactor + botCutSpread * 1.1
            : 0.046 * massFactor + botCutSpread * 0.55;

          [-1, 1].forEach(function (side) {
            const legRings = [
              { y: ankleY, rx: ankleRx, rz: ankleRx * 0.92, color: colInseam },
              { y: kneeY,  rx: kneeRx,  rz: kneeRx * 0.92,  color: colInseam },
              { y: hipY - 0.04, rx: thighRx, rz: thighRx * 0.92, color: colHip }
            ];
            let legTexture = null;
            if (hasBotTex) {
              legTexture = side < 0
                ? sessionUploads.bottom.leftLegTexture
                : sessionUploads.bottom.rightLegTexture;
            }
            const legMaterialOptions = legTexture
              ? Object.assign({}, botMatOpts, { map: legTexture, color: new THREE.Color(0xffffff), vertexColors: false })
              : botMatOpts;
            const legMesh = new THREE.Mesh(buildLoftedGeometry(smoothRings(legRings), 20), new THREE.MeshStandardMaterial(legMaterialOptions));
            legMesh.position.x = side * (hipRx * 0.53);
            root.add(legMesh);
          });
        }

        // Shoes
        const hasShoeTex = Boolean(sessionUploads.shoes && sessionUploads.shoes.texture && !useFitMap);
        [-1, 1].forEach(function (side) {
          const shoeMat = new THREE.MeshStandardMaterial({
            color: hasShoeTex ? 0xffffff : shoeCol,
            map: hasShoeTex ? sessionUploads.shoes.texture : null,
            roughness: 0.42,
            wireframe: useWire,
            transparent: false
          });
          const shoeHeight = dressed.shoes.styleType === `boot` ? 0.14 : 0.065;
          const shoeBody = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), shoeMat);
          shoeBody.scale.set(0.052, shoeHeight * 0.58, 0.13);
          shoeBody.position.set(side * (hipRx * 0.53), shoeHeight * 0.5, 0.07);
          root.add(shoeBody);
        });
      }

      function bindViewportInteractions(el) {
        el.addEventListener(`pointerdown`, function (e) {
          if (e.target.closest(`button`)) return; // let overlay buttons receive their clicks
          camCtrl.dragging = true;
          camCtrl.lastX = e.clientX;
          camCtrl.lastY = e.clientY;
          if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
        });

        el.addEventListener(`pointermove`, function (e) {
          if (!camCtrl.dragging) return;
          const dx = e.clientX - camCtrl.lastX;
          const dy = e.clientY - camCtrl.lastY;
          camCtrl.lastX = e.clientX;
          camCtrl.lastY = e.clientY;
          camCtrl.targetAzimuth -= dx * 0.01;
          camCtrl.targetPolar = Math.max(0.65, Math.min(2.15, camCtrl.targetPolar - dy * 0.008));
        });

        el.addEventListener(`pointerup`, function () {
          camCtrl.dragging = false;
        });

        el.addEventListener(`pointercancel`, function () {
          camCtrl.dragging = false;
        });

        el.addEventListener(`wheel`, function (e) {
          e.preventDefault();
          camCtrl.targetRadius = Math.max(1.5, Math.min(5.0, camCtrl.targetRadius + e.deltaY * 0.0022));
        }, { passive: false });

        el.addEventListener(`touchstart`, function (e) {
          if (e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            camCtrl.pinchDist = Math.hypot(dx, dy);
          }
        }, { passive: true });

        el.addEventListener(`touchmove`, function (e) {
          if (e.touches.length === 2) {
            e.preventDefault();
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            if (camCtrl.pinchDist > 0) {
              const delta = camCtrl.pinchDist - dist;
              camCtrl.targetRadius = Math.max(1.5, Math.min(5.0, camCtrl.targetRadius + delta * 0.008));
            }
            camCtrl.pinchDist = dist;
          }
        }, { passive: false });
      }

      function start3DLoop() {
        if (mannequinAnimId || document.hidden || appState.activeTab !== `fitting`) return;

        function tick() {
          mannequinAnimId = null;
          if (document.hidden || appState.activeTab !== `fitting`) return;
          camCtrl.azimuth += (camCtrl.targetAzimuth - camCtrl.azimuth) * 0.14;
          camCtrl.polar += (camCtrl.targetPolar - camCtrl.polar) * 0.14;
          camCtrl.radius += (camCtrl.targetRadius - camCtrl.radius) * 0.14;

          const deg = Math.round(((camCtrl.azimuth * 180 / Math.PI) % 360 + 360) % 360);
          const zoomX = (3.15 / camCtrl.radius).toFixed(2);
          const telemetry = document.getElementById(`camera-telemetry`);
          if (telemetry) telemetry.textContent = `Azimuth ${deg}° · Zoom ${zoomX}×`;

          if (threeCtx) {
            if (mannequinDirty) {
              mannequinDirty = false;
              buildMannequinNow();
            }
            const lookY = 0.84 * (appState.body.height / 174);
            const sinP = Math.sin(camCtrl.polar);
            threeCtx.camera.position.set(
              camCtrl.radius * sinP * Math.sin(camCtrl.azimuth),
              lookY + camCtrl.radius * Math.cos(camCtrl.polar),
              camCtrl.radius * sinP * Math.cos(camCtrl.azimuth)
            );
            threeCtx.camera.lookAt(0, lookY, 0);
            threeCtx.renderer.render(threeCtx.scene, threeCtx.camera);
          } else if (fallback2dCtx) {
            draw2DMannequinFallback(fallback2dCtx);
          }

          mannequinAnimId = requestAnimationFrame(tick);
        }
        tick();
      }

      function stop3DLoop() {
        if (mannequinAnimId) cancelAnimationFrame(mannequinAnimId);
        mannequinAnimId = null;
      }

      function draw2DMannequinFallback(ctx) {
        const w = ctx.canvas.width;
        const h = ctx.canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = getTokenColor(`--viewport-bg`);
        ctx.fillRect(0, 0, w, h);

        const zoom = 3.15 / camCtrl.radius;
        const cosA = Math.cos(camCtrl.azimuth);
        const cx = w * 0.5;
        const baseY = h * 0.88;
        const b = appState.body;
        const scale = (h * 0.68 / 174) * zoom;

        ctx.save();
        ctx.translate(cx, baseY);

        // Floor ellipse
        ctx.strokeStyle = getTokenColor(`--grid-line`);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 95 * zoom, 22 * zoom, 0, 0, Math.PI * 2);
        ctx.stroke();

        const totalPx = b.height * scale;
        const torsoPx = (b.torsoLength * 1.15) * scale;
        const hipPx = totalPx - torsoPx - 36 * zoom;
        const shW = Math.max(18, (b.shoulderWidth * 0.55) * scale * (0.45 + 0.55 * Math.abs(cosA)));
        const waW = Math.max(14, (b.waistGirth * 0.18) * scale * (0.55 + 0.45 * Math.abs(cosA)));
        const hiW = Math.max(16, (b.hipWidth * 0.19) * scale * (0.55 + 0.45 * Math.abs(cosA)));

        // Bottom
        ctx.fillStyle = slotHex(`bottom`);
        ctx.beginPath();
        ctx.moveTo(-hiW, -hipPx);
        ctx.lineTo(hiW, -hipPx);
        ctx.lineTo(hiW * 1.05, -18 * zoom);
        ctx.lineTo(4 * zoom, -18 * zoom);
        ctx.lineTo(0, -hipPx + 24 * zoom);
        ctx.lineTo(-4 * zoom, -18 * zoom);
        ctx.lineTo(-hiW * 1.05, -18 * zoom);
        ctx.closePath();
        ctx.fill();

        // Top
        ctx.fillStyle = slotHex(`top`);
        ctx.beginPath();
        ctx.moveTo(-shW, -hipPx - torsoPx);
        ctx.lineTo(shW, -hipPx - torsoPx);
        ctx.lineTo(waW, -hipPx - torsoPx * 0.35);
        ctx.lineTo(hiW, -hipPx);
        ctx.lineTo(-hiW, -hipPx);
        ctx.lineTo(-waW, -hipPx - torsoPx * 0.35);
        ctx.closePath();
        ctx.fill();

        // Head
        ctx.fillStyle = getTokenColor(`--mannequin-skin`);
        ctx.beginPath();
        ctx.ellipse(0, -totalPx + 18 * zoom, 15 * zoom, 19 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      /* =====================================================================
         4. WEBCAM FILTER STUDIO
         ===================================================================== */
      let webcamAnimId = null;
      let webcamStream = null;
      let usingLiveCam = false;
      let cameraRequestToken = 0;
      let webcamCaptureQuality = `hd`;
      let activeWebcamLook = `clear`;
      let showWebcamLookLabel = false;
      let webcamLookLabelTimer = null;
      let arCameraStream = null;
      let arCameraRequestToken = 0;
      let arCameraStarting = false;
      const WEBCAM_LOOKS = {
        clear: `brightness(1.04) contrast(1.06) saturate(1.08)`,
        normal: `none`,
        soft: `brightness(1.05) contrast(0.92) saturate(0.82)`,
        warm: `sepia(0.14) saturate(1.12)`,
        cool: `hue-rotate(10deg) saturate(0.96)`,
        vivid: `contrast(1.12) saturate(1.28)`,
        bw: `grayscale(1)`
      };
      const WEBCAM_LOOK_ORDER = Object.keys(WEBCAM_LOOKS);
      const WEBCAM_LOOK_LABELS = {
        clear: `Clear`,
        normal: `Normal`,
        soft: `Soft`,
        warm: `Warm`,
        cool: `Cool`,
        vivid: `Vivid`,
        bw: `B&W`
      };
      let faceLandmarker = null;
      let faceLandmarkerPromise = null;
      let dogFaceLandmarks = null;
      let dogFaceSourceWidth = 0;
      let dogFaceSourceHeight = 0;
      let dogTongueVisible = false;
      let dogDetectionFailed = false;
      let lastDogDetectionTime = 0;
      let lastDogVideoTime = -1;
      const DOG_PREVIEW_LANDMARKS = [];
      DOG_PREVIEW_LANDMARKS[10] = { x: 0.5, y: 0.18 };
      DOG_PREVIEW_LANDMARKS[234] = { x: 0.31, y: 0.39 };
      DOG_PREVIEW_LANDMARKS[454] = { x: 0.69, y: 0.39 };
      DOG_PREVIEW_LANDMARKS[1] = { x: 0.5, y: 0.45 };
      DOG_PREVIEW_LANDMARKS[13] = { x: 0.48, y: 0.56 };
      DOG_PREVIEW_LANDMARKS[14] = { x: 0.52, y: 0.56 };
      DOG_PREVIEW_LANDMARKS[61] = { x: 0.45, y: 0.55 };
      DOG_PREVIEW_LANDMARKS[291] = { x: 0.55, y: 0.55 };
      const webcamParticles = [];
      for (let i = 0; i < 24; i++) {
        webcamParticles.push({
          x: Math.random(),
          y: Math.random(),
          speed: 0.004 + Math.random() * 0.004,
          size: 14 + Math.random() * 18,
          phase: Math.random() * Math.PI * 2
        });
      }
      const webcamPreviewParticles = webcamParticles.map(function (particle) {
        return { ...particle };
      });

      const sourceBufferCanvas = document.createElement(`canvas`);
      sourceBufferCanvas.width = 480;
      sourceBufferCanvas.height = 270;
      const sourceBufferCtx = sourceBufferCanvas.getContext(`2d`, { willReadFrequently: true });
      const dogAnalysisCanvas = document.createElement(`canvas`);
      const dogAnalysisCtx = dogAnalysisCanvas.getContext(`2d`);
      const distortionCanvas = document.createElement(`canvas`);
      const distortionCtx = distortionCanvas.getContext(`2d`);

      function resizeWebcamCanvas() {
        const canvas = document.getElementById(`webcam-canvas`);
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(rect.width * pixelRatio));
        const height = Math.max(1, Math.round(rect.height * pixelRatio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
      }

      window.addEventListener(`resize`, resizeWebcamCanvas);

      function drawImageCover(ctx, image, sourceWidth, sourceHeight, targetWidth, targetHeight) {
        if (!sourceWidth || !sourceHeight || !targetWidth || !targetHeight) return;
        const sourceRatio = sourceWidth / sourceHeight;
        const targetRatio = targetWidth / targetHeight;
        let sx = 0, sy = 0, sw = sourceWidth, sh = sourceHeight;
        if (sourceRatio > targetRatio) {
          sw = sourceHeight * targetRatio;
          sx = (sourceWidth - sw) * 0.5;
        } else {
          sh = sourceWidth / targetRatio;
          sy = (sourceHeight - sh) * 0.5;
        }
        ctx.drawImage(image, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
      }

      function renderWebcamEffects(ctx, w, h, sourceCtx, sourceCanvas, t, updateParticles) {
        const bw = sourceCanvas.width;
        const bh = sourceCanvas.height;
        const pixelScale = Math.max(1, w / 960);
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.filter = WEBCAM_LOOKS[activeWebcamLook] || WEBCAM_LOOKS.clear;
        if (appState.webcamFilters.distort) {
          applyFaceDistortion(sourceCtx, ctx, bw, bh, w, h, t);
        } else {
          drawImageCover(ctx, sourceCanvas, bw, bh, w, h);
        }
        ctx.restore();

        if (appState.webcamFilters.glow) {
          ctx.save();
          ctx.globalCompositeOperation = `screen`;
          const glowGrad = ctx.createRadialGradient(w * 0.5, h * 0.38, 20 * pixelScale, w * 0.5, h * 0.42, w * 0.52);
          glowGrad.addColorStop(0, `rgba(255, 232, 198, 0.38)`);
          glowGrad.addColorStop(0.6, `rgba(255, 210, 165, 0.14)`);
          glowGrad.addColorStop(1, `rgba(0, 0, 0, 0)`);
          ctx.fillStyle = glowGrad;
          ctx.fillRect(0, 0, w, h);
          ctx.restore();
        }

        if (appState.webcamFilters.vintage) {
          ctx.save();
          ctx.fillStyle = `rgba(212, 163, 89, 0.22)`;
          ctx.fillRect(0, 0, w, h);
          const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.65);
          vig.addColorStop(0, `rgba(0, 0, 0, 0)`);
          vig.addColorStop(1, `rgba(24, 16, 8, 0.52)`);
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = `rgba(255, 245, 225, 0.08)`;
          for (let g = 0; g < 90; g++) {
            const gx = Math.random() * w;
            const gy = Math.random() * h;
            ctx.fillRect(gx, gy, 2 * pixelScale, 2 * pixelScale);
          }
          ctx.fillStyle = `rgba(255, 166, 68, 0.85)`;
          ctx.font = `600 ${16 * pixelScale}px Inter, sans-serif`;
          ctx.fillText(`03 DEC '26  35MM`, w - 165 * pixelScale, h - 22 * pixelScale);
          ctx.restore();
        }

        if (appState.webcamFilters.hearts) {
          ctx.save();
          webcamParticles.forEach(function (p) {
            if (updateParticles) {
              p.y -= p.speed;
              if (p.y < -0.1) {
                p.y = 1.08;
                p.x = 0.08 + Math.random() * 0.84;
              }
            }
            const px = p.x * w + Math.sin(t + p.phase) * 18 * pixelScale;
            drawHeart(ctx, px, p.y * h, p.size * pixelScale, `rgba(255, 55, 95, 0.72)`);
          });
          ctx.restore();
        }

        if (appState.webcamFilters.dog && dogFaceLandmarks) {
          drawDogFaceOverlay(
            ctx,
            w,
            h,
            dogFaceLandmarks,
            dogFaceSourceWidth,
            dogFaceSourceHeight,
            dogTongueVisible
          );
        }
      }

      function getWebcamCaptureDimensions() {
        const canvas = document.getElementById(`webcam-canvas`);
        const video = document.getElementById(`webcam-video`);
        const maxWidth = webcamCaptureQuality === `max` ? 3840 : 1920;
        const maxHeight = webcamCaptureQuality === `max` ? 2160 : 1080;
        const isLiveFrame = Boolean(usingLiveCam && video && video.readyState >= 2 && video.videoWidth && video.videoHeight);
        const sourceWidth = isLiveFrame ? video.videoWidth : canvas.width;
        const sourceHeight = isLiveFrame ? video.videoHeight : canvas.height;
        const targetRatio = canvas.width / canvas.height;

        if (!isLiveFrame) {
          const height = Math.min(maxHeight, Math.round(maxWidth / targetRatio));
          return { width: Math.round(height * targetRatio), height: height, isLiveFrame: false };
        }

        const cropWidth = sourceWidth / sourceHeight > targetRatio ? sourceHeight * targetRatio : sourceWidth;
        const cropHeight = sourceWidth / sourceHeight > targetRatio ? sourceHeight : sourceWidth / targetRatio;
        const scale = Math.min(1, maxWidth / cropWidth, maxHeight / cropHeight);
        return {
          width: Math.max(1, Math.round(cropWidth * scale)),
          height: Math.max(1, Math.round(cropHeight * scale)),
          isLiveFrame: true
        };
      }

      function setWebcamError(message) {
        const feedback = document.getElementById(`webcam-feedback`);
        if (!feedback) return;
        feedback.textContent = message;
        feedback.className = `form-feedback error webcam-feedback`;
      }

      function clearWebcamFeedback() {
        const feedback = document.getElementById(`webcam-feedback`);
        if (!feedback) return;
        feedback.textContent = ``;
        feedback.className = `form-feedback webcam-feedback`;
      }

      function loadDogFaceLandmarker() {
        if (faceLandmarker) return Promise.resolve(faceLandmarker);
        if (faceLandmarkerPromise) return faceLandmarkerPromise;

        const visionVersion = `1.3.0`;
        const visionBaseUrl = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${visionVersion}`;
        const modelUrl = `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`;
        faceLandmarkerPromise = import(`${visionBaseUrl}/vision_bundle.mjs`).then(async function (visionTasks) {
          const vision = await visionTasks.FilesetResolver.forVisionTasks(`${visionBaseUrl}/wasm`);
          const options = {
            baseOptions: { modelAssetPath: modelUrl, delegate: `GPU` },
            runningMode: `VIDEO`,
            numFaces: 1
          };
          try {
            return await visionTasks.FaceLandmarker.createFromOptions(vision, options);
          } catch (gpuError) {
            console.warn(`GPU face tracking is unavailable; trying CPU inference.`, gpuError);
            options.baseOptions.delegate = `CPU`;
            return visionTasks.FaceLandmarker.createFromOptions(vision, options);
          }
        }).then(function (landmarker) {
          faceLandmarker = landmarker;
          dogDetectionFailed = false;
          return landmarker;
        }).catch(function (error) {
          faceLandmarkerPromise = null;
          throw error;
        });
        return faceLandmarkerPromise;
      }

      function requestDogFaceLandmarker() {
        if (!appState.webcamFilters.dog || !usingLiveCam) return;
        dogDetectionFailed = false;
        loadDogFaceLandmarker().catch(function (error) {
          if (!appState.webcamFilters.dog) return;
          dogDetectionFailed = true;
          setWebcamError(`Dog effect could not load. Check your internet connection and try again.`);
          console.error(`The Dog effect face tracker failed to load.`, error);
        });
      }

      function measureLandmarkDistance(first, second) {
        return Math.hypot(first.x - second.x, first.y - second.y);
      }

      function updateDogFaceLandmarks(video, timestamp) {
        if (!appState.webcamFilters.dog || !usingLiveCam || !faceLandmarker || dogDetectionFailed) {
          if (!appState.webcamFilters.dog || !usingLiveCam) {
            dogFaceLandmarks = null;
            dogTongueVisible = false;
          }
          return;
        }
        if (video.readyState < 2 || !video.videoWidth || !video.videoHeight ||
          timestamp - lastDogDetectionTime < 100 || video.currentTime === lastDogVideoTime) return;

        lastDogDetectionTime = timestamp;
        lastDogVideoTime = video.currentTime;
        try {
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
          const analysisWidth = Math.max(1, Math.round(video.videoWidth * scale));
          const analysisHeight = Math.max(1, Math.round(video.videoHeight * scale));
          if (dogAnalysisCanvas.width !== analysisWidth || dogAnalysisCanvas.height !== analysisHeight) {
            dogAnalysisCanvas.width = analysisWidth;
            dogAnalysisCanvas.height = analysisHeight;
          }
          dogAnalysisCtx.drawImage(video, 0, 0, analysisWidth, analysisHeight);
          const result = faceLandmarker.detectForVideo(dogAnalysisCanvas, timestamp);
          dogFaceLandmarks = result.faceLandmarks && result.faceLandmarks[0] || null;
          if (!dogFaceLandmarks) {
            dogTongueVisible = false;
            return;
          }
          dogFaceSourceWidth = video.videoWidth;
          dogFaceSourceHeight = video.videoHeight;
          if (!dogFaceLandmarks[13] || !dogFaceLandmarks[14] || !dogFaceLandmarks[61] || !dogFaceLandmarks[291]) {
            dogTongueVisible = false;
            return;
          }
          const mouthWidth = measureLandmarkDistance(dogFaceLandmarks[61], dogFaceLandmarks[291]);
          const mouthGap = measureLandmarkDistance(dogFaceLandmarks[13], dogFaceLandmarks[14]);
          const openRatio = mouthGap / Math.max(mouthWidth, 0.001);
          // Hysteresis prevents the tongue from flickering near the mouth-open threshold.
          dogTongueVisible = dogTongueVisible ? openRatio > 0.1 : openRatio > 0.16;
        } catch (error) {
          dogFaceLandmarks = null;
          dogTongueVisible = false;
          dogDetectionFailed = true;
          setWebcamError(`Dog face tracking stopped. Try turning the Dog effect off and on again.`);
          console.error(`The Dog effect could not track the camera frame.`, error);
        }
      }

      function mapDogLandmark(point, width, height, sourceWidth, sourceHeight) {
        const scale = Math.max(width / sourceWidth, height / sourceHeight);
        const offsetX = (width - sourceWidth * scale) / 2;
        const offsetY = (height - sourceHeight * scale) / 2;
        return {
          x: (1 - point.x) * sourceWidth * scale + offsetX,
          y: point.y * sourceHeight * scale + offsetY
        };
      }

      function drawDogFaceOverlay(ctx, width, height, landmarks, sourceWidth, sourceHeight, tongueVisible) {
        if (!landmarks || !landmarks[10] || !landmarks[234] || !landmarks[454] || !landmarks[1]) return;
        const forehead = mapDogLandmark(landmarks[10], width, height, sourceWidth, sourceHeight);
        const leftFace = mapDogLandmark(landmarks[234], width, height, sourceWidth, sourceHeight);
        const rightFace = mapDogLandmark(landmarks[454], width, height, sourceWidth, sourceHeight);
        const nose = mapDogLandmark(landmarks[1], width, height, sourceWidth, sourceHeight);
        const faceWidth = measureLandmarkDistance(leftFace, rightFace);
        if (faceWidth < 12) return;

        const centerX = (leftFace.x + rightFace.x) / 2;
        const faceAngle = Math.atan2(rightFace.y - leftFace.y, rightFace.x - leftFace.x);
        ctx.save();
        ctx.translate(centerX, forehead.y + faceWidth * 0.1);
        ctx.rotate(faceAngle);
        [-1, 1].forEach(function (side) {
          ctx.save();
          ctx.translate(side * faceWidth * 0.43, 0);
          ctx.rotate(side * 0.34);
          const ear = ctx.createLinearGradient(0, -faceWidth * 0.55, 0, faceWidth * 0.22);
          ear.addColorStop(0, `#a87542`);
          ear.addColorStop(1, `#5c3821`);
          ctx.fillStyle = ear;
          ctx.beginPath();
          ctx.ellipse(0, -faceWidth * 0.18, faceWidth * 0.2, faceWidth * 0.39, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(222, 155, 151, 0.88)`;
          ctx.beginPath();
          ctx.ellipse(-side * faceWidth * 0.015, -faceWidth * 0.2, faceWidth * 0.105, faceWidth * 0.24, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
        ctx.restore();

        const muzzle = ctx.createRadialGradient(nose.x, nose.y - faceWidth * 0.035, 1, nose.x, nose.y, faceWidth * 0.18);
        muzzle.addColorStop(0, `#a87558`);
        muzzle.addColorStop(1, `#69412f`);
        ctx.fillStyle = muzzle;
        ctx.beginPath();
        ctx.ellipse(nose.x, nose.y + faceWidth * 0.025, faceWidth * 0.17, faceWidth * 0.12, faceAngle, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `#39251f`;
        ctx.beginPath();
        ctx.moveTo(nose.x - faceWidth * 0.1, nose.y - faceWidth * 0.04);
        ctx.quadraticCurveTo(nose.x, nose.y - faceWidth * 0.12, nose.x + faceWidth * 0.1, nose.y - faceWidth * 0.04);
        ctx.quadraticCurveTo(nose.x + faceWidth * 0.09, nose.y + faceWidth * 0.08, nose.x, nose.y + faceWidth * 0.08);
        ctx.quadraticCurveTo(nose.x - faceWidth * 0.09, nose.y + faceWidth * 0.08, nose.x - faceWidth * 0.1, nose.y - faceWidth * 0.04);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 255, 255, 0.38)`;
        ctx.beginPath();
        ctx.ellipse(nose.x - faceWidth * 0.035, nose.y - faceWidth * 0.04, faceWidth * 0.025, faceWidth * 0.014, -0.3, 0, Math.PI * 2);
        ctx.fill();

        if (tongueVisible && landmarks[13] && landmarks[14] && landmarks[61] && landmarks[291]) {
          const upperLip = mapDogLandmark(landmarks[13], width, height, sourceWidth, sourceHeight);
          const lowerLip = mapDogLandmark(landmarks[14], width, height, sourceWidth, sourceHeight);
          const mouthLeft = mapDogLandmark(landmarks[61], width, height, sourceWidth, sourceHeight);
          const mouthRight = mapDogLandmark(landmarks[291], width, height, sourceWidth, sourceHeight);
          const mouthCenterX = (mouthLeft.x + mouthRight.x) / 2;
          const tongueWidth = Math.max(faceWidth * 0.12, measureLandmarkDistance(mouthLeft, mouthRight) * 0.4);
          const tongueHeight = faceWidth * 0.23;
          const tongueTop = Math.max(upperLip.y, lowerLip.y);
          ctx.fillStyle = `#e46f83`;
          ctx.strokeStyle = `#a94058`;
          ctx.lineWidth = Math.max(1, faceWidth * 0.012);
          ctx.beginPath();
          ctx.moveTo(mouthCenterX - tongueWidth / 2, tongueTop);
          ctx.quadraticCurveTo(mouthCenterX, tongueTop + tongueHeight * 0.12, mouthCenterX, tongueTop + tongueHeight);
          ctx.quadraticCurveTo(mouthCenterX + tongueWidth * 0.52, tongueTop + tongueHeight * 0.86, mouthCenterX + tongueWidth / 2, tongueTop + tongueHeight * 0.28);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(mouthCenterX, tongueTop + tongueHeight * 0.3);
          ctx.lineTo(mouthCenterX, tongueTop + tongueHeight * 0.78);
          ctx.stroke();
        }
      }

      function getWebcamVideoConstraints() {
        const width = webcamCaptureQuality === `max` ? 3840 : 1920;
        const height = webcamCaptureQuality === `max` ? 2160 : 1080;
        return { width: { ideal: width, max: width }, height: { ideal: height, max: height } };
      }

      function startWebcamLoop() {
        if (webcamAnimId || document.hidden || appState.activeTab !== `webcam`) return;
        const canvas = document.getElementById(`webcam-canvas`);
        if (!canvas) return;
        resizeWebcamCanvas();
        const ctx = canvas.getContext(`2d`);
        if (!ctx) return;

        let t = 0;
        function renderFrame() {
          webcamAnimId = null;
          if (document.hidden || appState.activeTab !== `webcam`) return;
          t += 0.03;
          const w = canvas.width;
          const h = canvas.height;
          const video = document.getElementById(`webcam-video`);

          // 1. Draw base source onto offscreen sourceBufferCanvas
          const bw = sourceBufferCanvas.width;
          const bh = sourceBufferCanvas.height;
          if (usingLiveCam && video && video.readyState >= 2) {
            sourceBufferCtx.save();
            sourceBufferCtx.translate(bw, 0);
            sourceBufferCtx.scale(-1, 1);
            drawImageCover(sourceBufferCtx, video, video.videoWidth, video.videoHeight, bw, bh);
            sourceBufferCtx.restore();
          } else {
            drawVirtualStudioModel(sourceBufferCtx, bw, bh, t);
          }

          updateDogFaceLandmarks(video, performance.now());
          renderFilterPreviews(t);

          // 2. Apply the selected look and any existing camera effects.
          renderWebcamEffects(ctx, w, h, sourceBufferCtx, sourceBufferCanvas, t, true);

          const filterTogglePreview = document.getElementById(`filter-toggle-preview`);
          if (filterTogglePreview) {
            const previewCtx = filterTogglePreview.getContext(`2d`);
            if (previewCtx) {
              drawImageCover(previewCtx, canvas, w, h, filterTogglePreview.width, filterTogglePreview.height);
            }
          }

          webcamAnimId = requestAnimationFrame(renderFrame);
        }
        renderFrame();
      }

      function stopWebcamLoop() {
        if (webcamAnimId) cancelAnimationFrame(webcamAnimId);
        webcamAnimId = null;
      }

      function drawVirtualStudioModel(ctx, w, h, t) {
        // Studio backdrop
        ctx.fillStyle = `#25262b`;
        ctx.fillRect(0, 0, w, h);

        // Soft studio key halo
        const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.42, 18, w * 0.5, h * 0.45, w * 0.55);
        bgGrad.addColorStop(0, `#3b3d46`);
        bgGrad.addColorStop(1, `#1d1e22`);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        const sway = Math.sin(t * 0.7) * 3;
        const cx = w * 0.5 + sway;
        const shoulderW = 68 + (appState.body.shoulderWidth - 44) * 1.4;

        // Top garment shoulders & torso
        ctx.fillStyle = slotHex(`top`);
        ctx.beginPath();
        ctx.moveTo(cx - shoulderW, h);
        ctx.quadraticCurveTo(cx - shoulderW * 0.92, h * 0.60, cx - 22, h * 0.54);
        ctx.lineTo(cx + 22, h * 0.54);
        ctx.quadraticCurveTo(cx + shoulderW * 0.92, h * 0.60, cx + shoulderW, h);
        ctx.closePath();
        ctx.fill();

        // Collar / inner shirt detail
        ctx.fillStyle = slotHex(`bottom`);
        ctx.beginPath();
        ctx.moveTo(cx - 18, h * 0.55);
        ctx.lineTo(cx, h * 0.67);
        ctx.lineTo(cx + 18, h * 0.55);
        ctx.closePath();
        ctx.fill();

        // Neck & Face
        ctx.fillStyle = `#d8c2b0`;
        ctx.fillRect(cx - 12, h * 0.45, 24, 34);
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.36, 36, 46, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hair silhouette
        ctx.fillStyle = `#2a221d`;
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.28, 39, 32, 0, Math.PI, Math.PI * 2);
        ctx.fill();

        // Facial features (clear landmarks so Face Distort is unmistakably visible!)
        ctx.fillStyle = `#2c2420`;
        ctx.beginPath();
        ctx.arc(cx - 13, h * 0.35, 3.2, 0, Math.PI * 2);
        ctx.arc(cx + 13, h * 0.35, 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `#9e6b5b`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, h * 0.40, 10, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }

      function applyFaceDistortion(srcCtx, dstCtx, bw, bh, w, h, t) {
        const srcImg = srcCtx.getImageData(0, 0, bw, bh);
        const outImg = srcCtx.createImageData(bw, bh);
        const sData = srcImg.data;
        const dData = outImg.data;

        const cx = bw * 0.5;
        const cy = bh * 0.38;
        const radius = bh * 0.36;
        const mode = appState.distortStrength;

        for (let y = 0; y < bh; y++) {
          for (let x = 0; x < bw; x++) {
            let sx = x;
            let sy = y;

            if (mode === `mirror`) {
              sx = x + Math.sin(y * 0.08 + t * 2.2) * 14;
              sy = y + Math.cos(x * 0.06 + t * 1.8) * 6;
            } else {
              const dx = x - cx;
              const dy = y - cy;
              const dist = Math.hypot(dx, dy);
              if (dist < radius && dist > 0.001) {
                const norm = dist / radius;
                const power = mode === `gentle` ? 0.65 : 0.45;
                const factor = Math.pow(norm, power);
                sx = cx + dx * (factor / norm);
                sy = cy + dy * (factor / norm);
              }
            }

            const ix = Math.max(0, Math.min(bw - 1, Math.round(sx)));
            const iy = Math.max(0, Math.min(bh - 1, Math.round(sy)));
            const dstIdx = (y * bw + x) * 4;
            const srcIdx = (iy * bw + ix) * 4;
            dData[dstIdx] = sData[srcIdx];
            dData[dstIdx + 1] = sData[srcIdx + 1];
            dData[dstIdx + 2] = sData[srcIdx + 2];
            dData[dstIdx + 3] = 255;
          }
        }

        if (distortionCanvas.width !== bw || distortionCanvas.height !== bh) {
          distortionCanvas.width = bw;
          distortionCanvas.height = bh;
        }
        distortionCtx.putImageData(outImg, 0, 0);
        drawImageCover(dstCtx, distortionCanvas, bw, bh, w, h);
      }

      function drawHeart(ctx, x, y, size, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = color;
        ctx.beginPath();
        const topCurve = size * 0.3;
        ctx.moveTo(0, topCurve);
        ctx.bezierCurveTo(0, 0, -size / 2, 0, -size / 2, topCurve);
        ctx.bezierCurveTo(-size / 2, size * 0.65, 0, size * 0.85, 0, size);
        ctx.bezierCurveTo(0, size * 0.85, size / 2, size * 0.65, size / 2, topCurve);
        ctx.bezierCurveTo(size / 2, 0, 0, 0, 0, topCurve);
        ctx.fill();
        ctx.restore();
      }

      function renderFilterPreviews(t) {
        const gallery = document.getElementById(`filter-gallery`);
        if (!gallery || gallery.hidden) return;

        [`none`, `hearts`, `distort`, `glow`, `vintage`, `dog`].forEach(function (filter) {
          const preview = document.getElementById(`filter-preview-${filter}`);
          const ctx = preview && preview.getContext(`2d`);
          if (!preview || !ctx) return;

          const w = preview.width;
          const h = preview.height;
          ctx.clearRect(0, 0, w, h);
          if (filter === `distort`) {
            applyFaceDistortion(sourceBufferCtx, ctx, sourceBufferCanvas.width, sourceBufferCanvas.height, w, h, t);
            return;
          }

          ctx.save();
          ctx.filter = filter === `vintage` ? `sepia(0.55) contrast(1.05)` : `none`;
          drawImageCover(ctx, sourceBufferCanvas, sourceBufferCanvas.width, sourceBufferCanvas.height, w, h);
          ctx.filter = `none`;

          if (filter === `hearts`) {
            webcamPreviewParticles.forEach(function (particle) {
              const motion = t * particle.speed * 33.333;
              const yPosition = ((particle.y - motion) % 1.18 + 1.18) % 1.18;
              const x = particle.x * w + Math.sin(t + particle.phase) * w * 0.04;
              drawHeart(ctx, x, (yPosition / 1.18) * h, particle.size * (w / 480), `rgba(255, 55, 95, 0.78)`);
            });
          } else if (filter === `glow`) {
            const glow = ctx.createRadialGradient(w * 0.5, h * 0.38, 8, w * 0.5, h * 0.42, w * 0.62);
            glow.addColorStop(0, `rgba(255, 232, 198, 0.42)`);
            glow.addColorStop(0.65, `rgba(255, 210, 165, 0.16)`);
            glow.addColorStop(1, `rgba(0, 0, 0, 0)`);
            ctx.globalCompositeOperation = `screen`;
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, w, h);
          } else if (filter === `vintage`) {
            ctx.fillStyle = `rgba(212, 163, 89, 0.2)`;
            ctx.fillRect(0, 0, w, h);
            const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.7);
            vignette.addColorStop(0, `rgba(0, 0, 0, 0)`);
            vignette.addColorStop(1, `rgba(24, 16, 8, 0.5)`);
            ctx.fillStyle = vignette;
            ctx.fillRect(0, 0, w, h);
          } else if (filter === `dog`) {
            drawDogFaceOverlay(ctx, w, h, DOG_PREVIEW_LANDMARKS, sourceBufferCanvas.width, sourceBufferCanvas.height, false);
          }
          ctx.restore();
        });
      }

      /* =====================================================================
         5. POSE COACH
         ===================================================================== */
      function computeArAlignment() {
        const ar = appState.arState;
        const preset = AR_PRESETS[ar.presetId] || AR_PRESETS[`wide-leg`];
        const tiltErr = Math.abs(ar.tiltAngle - preset.targetTilt);
        const distErr = Math.abs(ar.distance - preset.targetDistance);
        const stanceErr = Math.abs(ar.stanceOffset);

        const score = Math.max(
          28,
          Math.min(99, Math.round(100 - tiltErr * 2.6 - distErr * 18 - stanceErr * 1.8))
        );

        let instruction = `Guide ready - position yourself in frame`;
        if (score < 80) {
          if (tiltErr > preset.tiltTolerance) {
            instruction = `Set guide tilt to ${preset.targetTilt}°`;
          } else if (distErr > 0.35) {
            instruction = `Set target distance to ${preset.targetDistance} m`;
          } else {
            instruction = `Adjust the guide offset`;
          }
        }
        return { score: score, locked: score >= 80, preset: preset, instruction: instruction };
      }

      function drawVideoCover(ctx, video, width, height) {
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;
        if (!sourceWidth || !sourceHeight) return;

        const sourceRatio = sourceWidth / sourceHeight;
        const targetRatio = width / height;
        let sourceX = 0;
        let sourceY = 0;
        let cropWidth = sourceWidth;
        let cropHeight = sourceHeight;
        if (sourceRatio > targetRatio) {
          cropWidth = sourceHeight * targetRatio;
          sourceX = (sourceWidth - cropWidth) / 2;
        } else {
          cropHeight = sourceWidth / targetRatio;
          sourceY = (sourceHeight - cropHeight) / 2;
        }
        ctx.drawImage(video, sourceX, sourceY, cropWidth, cropHeight, 0, 0, width, height);
      }

      function renderArViewfinder() {
        const canvas = document.getElementById(`ar-canvas`);
        if (!canvas) return;
        const ctx = canvas.getContext(`2d`);
        const w = canvas.width;
        const h = canvas.height;
        const ar = appState.arState;
        const b = appState.body;
        const baseY = h * 0.85;
        const evalRes = computeArAlignment();
        const liveCameraActive = Boolean(arCameraStream);

        ctx.clearRect(0, 0, w, h);
        if (!liveCameraActive) {
          ctx.fillStyle = getTokenColor(`--viewport-bg`);
          ctx.fillRect(0, 0, w, h);

          // Perspective grid shifts with phone pitch angle (-20° low raises horizon & elongates legs)
          const pitchShift = ar.tiltAngle * 3.5;
          const horizonY = h * 0.46 - pitchShift;
          ctx.strokeStyle = getTokenColor(`--grid-line`);
          ctx.lineWidth = 1;
          for (let i = -4; i <= 4; i++) {
            ctx.beginPath();
            ctx.moveTo(w * 0.5 + i * 24, horizonY);
            ctx.lineTo(w * 0.5 + i * 95, h);
            ctx.stroke();
          }
          for (let r = 1; r <= 5; r++) {
            const y = horizonY + Math.pow(r / 5, 1.5) * (h - horizonY);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
        }

        if (!liveCameraActive) {
          // Draw the simulated subject when the live camera is off.
          const distScale = 2.1 / ar.distance;
          const legElongation = 1 + Math.max(-0.12, Math.min(0.18, (-ar.tiltAngle) * 0.008));
          const cx = w * 0.5 + ar.stanceOffset * 3.2;

          const legH = 175 * (b.height / 174) * distScale * legElongation;
          const torsoH = (b.torsoLength / 51) * 105 * distScale;
          const shW = (b.shoulderWidth / 44) * 34 * distScale;
          const hipW = (b.hipWidth / 96) * 26 * distScale;

          ctx.fillStyle = slotHex(`bottom`);
          ctx.beginPath();
          ctx.moveTo(cx - hipW, baseY - legH);
          ctx.lineTo(cx + hipW, baseY - legH);
          ctx.lineTo(cx + hipW * 1.15, baseY - 12);
          ctx.lineTo(cx + 5, baseY - 12);
          ctx.lineTo(cx, baseY - legH + 22);
          ctx.lineTo(cx - 5, baseY - 12);
          ctx.lineTo(cx - hipW * 1.15, baseY - 12);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = slotHex(`top`);
          ctx.beginPath();
          ctx.moveTo(cx - shW, baseY - legH - torsoH);
          ctx.lineTo(cx + shW, baseY - legH - torsoH);
          ctx.lineTo(cx + hipW, baseY - legH);
          ctx.lineTo(cx - hipW, baseY - legH);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = getTokenColor(`--mannequin-skin`);
          ctx.beginPath();
          ctx.ellipse(cx, baseY - legH - torsoH - 24 * distScale, 15 * distScale, 20 * distScale, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        /*
         * The target skeleton is shared by the simulated and live-camera views.
         * The live view keeps the camera feed visible beneath this overlay.
         */

        // Target AR Pose Overlay + 12 Joint Nodes (turns emerald green at 80%+)
        const arColor = evalRes.locked ? getTokenColor(`--ar-locked`) : getTokenColor(`--ar-searching`);
        const tCx = w * 0.5;
        const tLegH = 175 * (b.height / 174) * (1 + Math.max(0, -evalRes.preset.targetTilt * 0.008));
        const tTorsoH = (b.torsoLength / 51) * 105 * (b.height / 174);
        const tShW = (b.shoulderWidth / 44) * 34;
        const tHipW = (b.hipWidth / 96) * 26;

        const joints = [
          { x: tCx - tShW, y: baseY - tLegH - tTorsoH },
          { x: tCx + tShW, y: baseY - tLegH - tTorsoH },
          { x: tCx - tShW * 1.18, y: baseY - tLegH - tTorsoH * 0.45 },
          { x: tCx + tShW * 1.18, y: baseY - tLegH - tTorsoH * 0.45 },
          { x: tCx - tShW * 1.24, y: baseY - tLegH + 10 },
          { x: tCx + tShW * 1.24, y: baseY - tLegH + 10 },
          { x: tCx - tHipW, y: baseY - tLegH },
          { x: tCx + tHipW, y: baseY - tLegH },
          { x: tCx - tHipW * 0.9, y: baseY - tLegH * 0.5 },
          { x: tCx + tHipW * 0.9, y: baseY - tLegH * 0.5 },
          { x: tCx - tHipW * 0.92, y: baseY - 12 },
          { x: tCx + tHipW * 0.92, y: baseY - 12 }
        ];

        const bones = [
          [0, 1], [0, 2], [2, 4], [1, 3], [3, 5],
          [0, 6], [1, 7], [6, 7], [6, 8], [8, 10], [7, 9], [9, 11]
        ];

        ctx.save();
        ctx.strokeStyle = arColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        bones.forEach(function (pair) {
          ctx.beginPath();
          ctx.moveTo(joints[pair[0]].x, joints[pair[0]].y);
          ctx.lineTo(joints[pair[1]].x, joints[pair[1]].y);
          ctx.stroke();
        });
        ctx.setLineDash([]);

        joints.forEach(function (j) {
          ctx.fillStyle = arColor;
          ctx.beginPath();
          ctx.arc(j.x, j.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        });

        // Camera Pitch Ring in centre
        const ringY = h * 0.46;
        ctx.strokeStyle = arColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(w * 0.5, ringY, 34, 0, Math.PI * 2);
        ctx.stroke();

        // Tilt indicator bar inside pitch ring
        const tiltOffset = (ar.tiltAngle - evalRes.preset.targetTilt) * 1.2;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 - 24, ringY + tiltOffset);
        ctx.lineTo(w * 0.5 + 24, ringY + tiltOffset);
        ctx.stroke();
        ctx.restore();

        // Update AR HUD text & gauge SVG
        const pitchBadge = document.getElementById(`ar-pitch-badge`);
        const matchBadge = document.getElementById(`ar-match-badge`);
        const guideText = document.getElementById(`ar-guidance-text`);
        if (pitchBadge) pitchBadge.textContent = `Guide: ${ar.tiltAngle}°`;
        if (matchBadge) {
          matchBadge.textContent = `Setup ${evalRes.score}%`;
          matchBadge.className = `ar-badge ${evalRes.locked ? `locked` : `adjusting`}`;
        }
        if (guideText) guideText.textContent = evalRes.instruction;

        updateTiltGaugeSvg(ar.tiltAngle, evalRes.preset.targetTilt);
      }

      function updateTiltGaugeSvg(angle, target) {
        const needle = document.getElementById(`gauge-needle`);
        const readout = document.getElementById(`ar-tilt-readout`);
        if (readout) readout.textContent = `${angle}°`;

        // Map -20..+15 onto 160deg..20deg along upper semicircle
        const norm = (angle - (-20)) / 35;
        const rad = Math.PI - (0.12 + norm * 0.76) * Math.PI;
        if (needle) {
          needle.setAttribute(`x2`, (110 + Math.cos(rad) * 76).toFixed(1));
          needle.setAttribute(`y2`, (100 - Math.sin(rad) * 76).toFixed(1));
        }

        const targetArc = document.getElementById(`gauge-target-arc`);
        if (targetArc) {
          const tMin = Math.max(-20, target - 4);
          const tMax = Math.min(15, target + 4);
          const r1 = Math.PI - (0.12 + ((tMin + 20) / 35) * 0.76) * Math.PI;
          const r2 = Math.PI - (0.12 + ((tMax + 20) / 35) * 0.76) * Math.PI;
          const x1 = (110 + Math.cos(r1) * 90).toFixed(1);
          const y1 = (100 - Math.sin(r1) * 90).toFixed(1);
          const x2 = (110 + Math.cos(r2) * 90).toFixed(1);
          const y2 = (100 - Math.sin(r2) * 90).toFixed(1);
          targetArc.setAttribute(`d`, `M ${x1} ${y1} A 90 90 0 0 1 ${x2} ${y2}`);
        }
      }

      function renderPostCaptureComparison() {
        const arCanvas = document.getElementById(`compare-ar-canvas`);
        const manCanvas = document.getElementById(`compare-3d-canvas`);
        const srcAr = document.getElementById(`ar-canvas`);
        if (arCanvas && srcAr) {
          const ctx = arCanvas.getContext(`2d`);
          ctx.clearRect(0, 0, arCanvas.width, arCanvas.height);
          const video = document.getElementById(`ar-camera-video`);
          if (arCameraStream && video && video.readyState >= 2) {
            drawVideoCover(ctx, video, arCanvas.width, arCanvas.height);
          }
          ctx.drawImage(srcAr, 0, 0, arCanvas.width, arCanvas.height);
        }

        if (manCanvas) {
          const mCtx = manCanvas.getContext(`2d`);
          mCtx.clearRect(0, 0, manCanvas.width, manCanvas.height);
          mCtx.fillStyle = getTokenColor(`--viewport-bg`);
          mCtx.fillRect(0, 0, manCanvas.width, manCanvas.height);

          // Render clean orthogonal parametric mannequin comparison
          const b = appState.body;
          const cx = manCanvas.width * 0.5;
          const baseY = manCanvas.height * 0.88;
          const unit = b.height / 174;
          const legH = 104 * unit;
          const torsoH = (b.torsoLength / 51) * 64 * unit;
          const shW = (b.shoulderWidth / 44) * 24;
          const hipW = (b.hipWidth / 96) * 19;

          mCtx.fillStyle = slotHex(`bottom`);
          mCtx.fillRect(cx - hipW, baseY - legH, hipW * 2, legH - 10);
          mCtx.fillStyle = slotHex(`top`);
          mCtx.beginPath();
          mCtx.moveTo(cx - shW, baseY - legH - torsoH);
          mCtx.lineTo(cx + shW, baseY - legH - torsoH);
          mCtx.lineTo(cx + hipW, baseY - legH);
          mCtx.lineTo(cx - hipW, baseY - legH);
          mCtx.closePath();
          mCtx.fill();

          mCtx.fillStyle = getTokenColor(`--mannequin-skin`);
          mCtx.beginPath();
          mCtx.ellipse(cx, baseY - legH - torsoH - 14, 11, 14, 0, 0, Math.PI * 2);
          mCtx.fill();
        }

        const evalRes = computeArAlignment();
        const postScore = document.getElementById(`ar-post-score`);
        const capAr = document.getElementById(`compare-ar-caption`);
        const cap3d = document.getElementById(`compare-3d-caption`);
        const adviceEl = document.getElementById(`ar-post-advice`);

        if (postScore) postScore.textContent = `Setup: ${evalRes.score}%`;
        if (capAr) capAr.textContent = `Tilt ${appState.arState.tiltAngle}° · ${appState.arState.distance} m`;
        if (cap3d) cap3d.textContent = `Height ${appState.body.height} cm`;
        if (adviceEl) adviceEl.textContent = evalRes.preset.advice;
      }

      /* =====================================================================
         6. UI RENDERING & SYNCHRONISATION
         ===================================================================== */
      function refreshAllViews() {
        refreshKpisAndScorecard();
        refreshBodyInputs();
        refreshOutfitStudio();
        refreshFitMapPanel();
        rebuild3DMannequin();
        renderArViewfinder();
        renderPostCaptureComparison();
      }

      function refreshKpisAndScorecard() {
        const b = appState.body;
        const sc = computeStyleScorecard();

        const bmi = (b.weight / Math.pow(b.height / 100, 2)).toFixed(1);
        const torsoRatio = (b.torsoLength / (b.height * 0.62)).toFixed(2);
        const sizeSystemSelect = document.getElementById(`size-system-select`);
        if (sizeSystemSelect) sizeSystemSelect.value = SIZE_SYSTEMS[appState.sizeSystem] ? appState.sizeSystem : `uk`;
        const topFit = currentFit(`top`);
        const botFit = currentFit(`bottom`);
        const sizeText = function (fit) { return fit ? sizeShort(fit.recommendation.size) : `—`; };
        const confidenceText = function (label, fit) {
          return fit ? `${label}: ${fit.recommendation.confidence.toLowerCase()}` : `${label}: nothing worn`;
        };

        setText(`kpi-match-score`, sc ? `${sc.overall}%` : `—`);
        setText(`kpi-match-note`, !sc ? `Wear at least two items` : sc.overall >= 88 ? `Strong harmony & cut balance` : `Adjustable pairing potential`);
        setText(`kpi-size-profile`, `${sizeText(topFit)} · ${sizeText(botFit)}`);
        setText(`kpi-ease-note`, topFit || botFit
          ? `${confidenceText(`Top`, topFit)} · ${confidenceText(`Bottom`, botFit)}`
          : `Wear a top or bottom to get a size`);
        setText(`kpi-torso-ratio`, torsoRatio);
        setText(`kpi-proportion-note`, Number(torsoRatio) > 0.51 ? `Longer torso proportion` : Number(torsoRatio) < 0.45 ? `Elongated leg proportion` : `Balanced vertical proportion`);
        setText(`kpi-bmi`, bmi);
        setText(`kpi-frame-note`, `${b.shoulderWidth} cm shoulders · ${b.waistGirth} cm waist`);

        const scoreText = function (part) { return part && part.score !== null ? `${part.score}%` : `—`; };
        const emptyNote = `Wear at least two items from the wardrobe for a style score.`;
        setText(`scorecard-badge`, sc ? `Overall: ${sc.overall}% Match` : `Overall: —`);
        setText(`score-colour-val`, scoreText(sc && sc.colour));
        setText(`score-silhouette-val`, scoreText(sc && sc.silhouette));
        setText(`score-formality-val`, scoreText(sc && sc.formality));
        setText(`insight-colour`, sc ? sc.colour.note : emptyNote);
        setText(`insight-silhouette`, sc ? sc.silhouette.note : emptyNote);
        setText(`insight-formality`, sc ? sc.formality.note : emptyNote);

        setMeter(`meter-colour`, sc ? sc.colour.score : null);
        setMeter(`meter-silhouette`, sc ? sc.silhouette.score : null);
        setMeter(`meter-formality`, sc ? sc.formality.score : null);

        const bottom = appState.outfit.bottom;
        setText(`verdict-text`, !sc
          ? `Pick items from the wardrobe to get a stylist verdict.`
          : bottom
            ? `Your ${torsoRatio} torso-to-leg ratio pairs with ${bottom.name.toLowerCase()} (${bottom.cut} cut). ${sc.colour.note}`
            : `${sc.colour.note} ${sc.formality.note}`);
      }

      // null = not scored yet (empty meter)
      function setMeter(id, val) {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.width = `${val === null ? 0 : val}%`;
        el.className = `meter-fill ${val !== null && val >= 85 ? `good` : `warn`}`;
      }

      function setText(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
      }

      function refreshBodyInputs() {
        Object.keys(appState.body).forEach(function (k) {
          const s = document.getElementById(`slider-${k}`);
          const n = document.getElementById(`input-${k}`);
          if (s) s.value = appState.body[k];
          if (n) n.value = appState.body[k];
        });
      }

      function refreshFitMapPanel() {
        const grid = document.getElementById(`fit-zones-grid`);
        if (!grid) return;
        const anyFit = [`top`, `bottom`].some(function (c) { return currentFit(c); });
        grid.innerHTML = !anyFit
          ? `<p class="tile-subtitle fit-map-empty">Wear a top or bottom from the wardrobe to see how it fits.</p>`
          : [`top`, `bottom`].map(function (cat) {
          const fit = currentFit(cat);
          if (!fit) return ``;
          return fit.zones.map(function (z) {
            return `
              <div class="fit-zone-pill">
                <span class="fit-zone-name">${CATEGORY_TITLES[cat]} · ${z.name} (${z.measure} cm)</span>
                <span class="fit-zone-status status-${z.tier}">${z.label}</span>
              </div>
            `;
          }).join(``);
        }).join(``);

        const cat = appState.activeCategory;
        const fit = currentFit(cat);
        if (!fit) {
          setText(`fit-size-advice`, !appState.outfit[cat]
            ? (anyFit ? `Nothing worn in ${CATEGORY_PLURALS[cat]}.` : ``)
            : `Shoes are not sized yet: that needs a foot measurement.`);
          return;
        }
        const lines = [`Showing ${CATEGORY_TITLES[cat].toLowerCase()} in size ${sizeShort(fit.size)}.`];
        if (fit.recommendation.aboveRange) {
          lines.push(`Your measurements are above this size chart, so even the largest size will be tight.`);
        }
        [[-1, `down`], [1, `up`]].forEach(function (step) {
          const change = sizing.neighbourChange(appState.body, cat, appState.outfit[cat], fit.size, step[0]);
          if (!change) return;
          const detail = change.changes.length
            ? change.changes.map(function (c) { return `${c.name.toLowerCase()} becomes ${c.label.toLowerCase()}`; }).join(`, `)
            : `the fit stays about the same`;
          lines.push(`Size ${step[1]} to ${sizeShort(change.size)}: ${detail}.`);
        });
        setText(`fit-size-advice`, lines.join(` `));
      }

      function refreshOutfitStudio() {
        const cat = appState.activeCategory;
        const worn = appState.outfit[cat];
        const catTitle = CATEGORY_TITLES[cat];
        const upload = sessionUploads[cat];

        // "Wearing now" strip: one slot per category, with a take-off button when something is worn.
        const wearing = document.getElementById(`wearing-row`);
        if (wearing) {
          wearing.innerHTML = OUTFIT_CATEGORIES.map(function (c) {
            const item = appState.outfit[c];
            const photo = sessionUploads[c] && sessionUploads[c].dataUrl;
            const name = item ? escapeHtml(item.name) : ``;
            const swatch = item
              ? `<span class="slot-swatch" style="background-color: ${item.hex};${photo ? ` background-image: url(${photo});` : ``}" aria-hidden="true"></span>`
              : `<span class="slot-swatch slot-swatch-empty" aria-hidden="true"></span>`;
            return `
              <div class="wearing-slot${c === cat ? ` active` : ``}">
                <button type="button" class="wearing-slot-main" onclick="selectGarmentCategory('${c}')"
                  aria-label="${CATEGORY_TITLES[c]}: ${item ? name : `nothing worn`}. Show ${CATEGORY_PLURALS[c]}.">
                  <span class="slot-cat">${CATEGORY_TITLES[c]}</span>
                  <span class="wearing-slot-item">${swatch}<span class="slot-name">${item ? name : `Nothing`}</span></span>
                </button>
                ${item ? `<button type="button" class="wearing-slot-remove" onclick="takeOffItem('${c}')" aria-label="Take off ${name}" title="Take off">×</button>` : ``}
              </div>`;
          }).join(``);
        }
        const undressAll = document.getElementById(`undress-all-btn`);
        if (undressAll) undressAll.disabled = wornItems().length === 0;

        OUTFIT_CATEGORIES.forEach(function (c) {
          const tab = document.getElementById(`wardrobe-tab-${c}`);
          if (tab) {
            tab.setAttribute(`aria-selected`, String(c === cat));
            tab.classList.toggle(`active`, c === cat);
            tab.tabIndex = c === cat ? 0 : -1;
          }
          setText(`wardrobe-count-${c}`, appState.outfit[c] ? `· 1 worn` : ``);
        });
        const panel = document.getElementById(`wardrobe-panel`);
        if (panel) panel.setAttribute(`aria-labelledby`, `wardrobe-tab-${cat}`);

        const wGrid = document.getElementById(`wardrobe-grid`);
        if (wGrid) {
          wGrid.innerHTML = WARDROBE[cat].map(function (wItem) {
            const isWorn = Boolean(worn && worn.id === wItem.id);
            return `
              <button type="button" class="wardrobe-card${isWorn ? ` selected` : ``}" aria-pressed="${isWorn}"
                data-category="${cat}" data-item-id="${wItem.id}" onclick="selectWardrobeItem('${cat}', '${wItem.id}')"
                title="${isWorn ? `Take off` : `Wear`} ${wItem.name}">
                <span class="slot-swatch" style="background-color: ${wItem.hex};" aria-hidden="true"></span>
                <span class="wardrobe-card-name">${wItem.name}</span>
                ${isWorn ? `<span class="wardrobe-card-badge">Wearing</span>` : ``}
              </button>
            `;
          }).join(``);
        }

        // Settings apply to the item worn in this category; with nothing worn, show a pointer to the grid.
        const settings = document.getElementById(`worn-item-settings`);
        const empty = document.getElementById(`wardrobe-empty`);
        if (settings) settings.hidden = !worn;
        if (empty) {
          empty.hidden = Boolean(worn);
          empty.textContent = `Nothing worn in ${CATEGORY_PLURALS[cat]}. Pick one above to wear it.`;
        }
        if (!worn) return;
        setText(`worn-item-heading`, `Wearing: ${worn.name}`);
        setText(`upload-slot-heading`, `Put a photo on this ${catTitle.toLowerCase()}`);

        const thumbBox = document.getElementById(`upload-thumb-box`);
        if (thumbBox) {
          if (upload && upload.dataUrl) {
            thumbBox.innerHTML = `<img src="${upload.dataUrl}" alt="Uploaded ${catTitle} garment preview">`;
            setText(`upload-status-text`, `Adjust photo size and position below. This is a visual preview, not a fit measurement.`);
          } else {
            thumbBox.innerHTML = `<span class="slot-swatch" style="background-color: ${worn.hex}; width: 28px; height: 28px;"></span>`;
            setText(`upload-status-text`, `Use a front-view transparent PNG for the cleanest preview. The photo does not measure fit.`);
          }
        }

        const alignmentControls = document.getElementById(`garment-photo-alignment`);
        if (alignmentControls) alignmentControls.hidden = !upload;
        if (upload) {
          [
            [`scale`, `garment-photo-scale`],
            [`offsetX`, `garment-photo-horizontal`],
            [`offsetY`, `garment-photo-vertical`]
          ].forEach(function (control) {
            const input = document.getElementById(control[1]);
            if (input) input.value = upload[control[0]];
            window.updateGarmentPhotoAlignmentLabel(control[0], upload[control[0]]);
          });
        }

        const cutSel = document.getElementById(`garment-cut-select`);
        const formSel = document.getElementById(`garment-formality-select`);
        if (cutSel) cutSel.value = worn.cut;
        if (formSel) formSel.value = worn.formality;

        const fit = currentFit(cat);
        const chipRow = document.getElementById(`size-chip-row`);
        if (chipRow) {
          chipRow.hidden = !fit;
          chipRow.innerHTML = fit ? [`auto`].concat(sizing.SIZES).map(function (size) {
            const isRecommended = size === fit.recommendation.size;
            const pressed = appState.sizes[cat] === size;
            const text = size === `auto` ? `Auto (${sizeShort(fit.recommendation.size)})` : sizeShort(size) + (isRecommended ? ` ★` : ``);
            const label = size === `auto`
              ? `Automatic size, currently ${sizeShort(fit.recommendation.size)}`
              : `Size ${sizeShort(size)}${isRecommended ? `, recommended` : ``}`;
            return `<button type="button" class="btn-chip${pressed ? ` active` : ``}" aria-pressed="${pressed}" aria-label="${label}" onclick="setGarmentSize('${size}')">${text}</button>`;
          }).join(``) : ``;
        }
        setText(`size-chip-note`, fit
          ? `★ = recommended (${fit.recommendation.confidence.toLowerCase()}). Choose a size to see how it fits.`
          : `Shoes are not sized yet: that needs a foot measurement.`);

        const brand = fit ? sizing.getBrandChart(cat) : null;
        setText(`brand-chart-status`, !fit
          ? `Brand size charts apply to tops and bottoms.`
          : brand
            ? `${CATEGORY_TITLES[cat]} sizes use "${brand.name}" (this session only).`
            : `${CATEGORY_TITLES[cat]} sizes use the standard chart. Import a brand chart (JSON) to use its measurements.`);
        const brandReset = document.getElementById(`brand-chart-reset`);
        if (brandReset) brandReset.hidden = !brand;
      }

      function refreshWebcamUi() {
        const keys = [`hearts`, `distort`, `glow`, `vintage`, `dog`];
        let activeFilter = null;
        let changed = false;

        keys.forEach(function (k) {
          let on = Boolean(appState.webcamFilters[k]);
          if (on && activeFilter) {
            appState.webcamFilters[k] = false;
            on = false;
            changed = true;
          }
          if (on) activeFilter = k;
          const btn = document.getElementById(`filter-btn-${k}`);
          if (btn) btn.setAttribute(`aria-pressed`, String(on));
        });

        const noneBtn = document.getElementById(`filter-btn-none`);
        if (noneBtn) noneBtn.setAttribute(`aria-pressed`, String(!activeFilter));
        const strengthControl = document.getElementById(`distort-strength-control`);
        if (strengthControl) strengthControl.hidden = !appState.webcamFilters.distort;
        const strengthSelect = document.getElementById(`distort-strength-select`);
        if (strengthSelect) strengthSelect.value = appState.distortStrength;
        const filterGallery = document.getElementById(`filter-gallery`);
        const filterToggle = document.getElementById(`filter-toggle-btn`);
        const filtersOpen = Boolean(filterGallery && !filterGallery.hidden);
        if (filterToggle) {
          filterToggle.setAttribute(`aria-expanded`, String(filtersOpen));
          filterToggle.setAttribute(`aria-label`, `${filtersOpen ? `Hide` : `Show`} filters`);
          filterToggle.title = `${filtersOpen ? `Hide` : `Show`} filters`;
        }
        if (changed) schedulePersist();
      }

      function refreshWebcamLookControl() {
        const label = document.getElementById(`webcam-look-current`);
        if (label) {
          label.textContent = WEBCAM_LOOK_LABELS[activeWebcamLook];
          label.hidden = !showWebcamLookLabel;
        }
      }

      window.setWebcamLook = function setWebcamLook(look) {
        if (!Object.prototype.hasOwnProperty.call(WEBCAM_LOOKS, look)) return;
        activeWebcamLook = look;
        showWebcamLookLabel = true;
        refreshWebcamLookControl();
        if (webcamLookLabelTimer !== null) window.clearTimeout(webcamLookLabelTimer);
        webcamLookLabelTimer = window.setTimeout(function () {
          webcamLookLabelTimer = null;
          showWebcamLookLabel = false;
          refreshWebcamLookControl();
        }, 1000);
      };

      window.advanceWebcamLook = function advanceWebcamLook() {
        const index = WEBCAM_LOOK_ORDER.indexOf(activeWebcamLook);
        window.setWebcamLook(WEBCAM_LOOK_ORDER[(index + 1) % WEBCAM_LOOK_ORDER.length]);
      };

      function bindWebcamLookSwipe() {
        const viewport = document.querySelector(`#panel-webcam .webcam-viewport`);
        if (!viewport) return;
        let startPoint = null;
        viewport.addEventListener(`pointerdown`, function (event) {
          if (event.pointerType !== `touch` || event.target.closest(`button, select, .filter-gallery`)) return;
          startPoint = { x: event.clientX, y: event.clientY };
        });
        viewport.addEventListener(`pointerup`, function (event) {
          if (event.pointerType !== `touch` || !startPoint) return;
          const dx = event.clientX - startPoint.x;
          const dy = event.clientY - startPoint.y;
          startPoint = null;
          if (dx < -44 && Math.abs(dx) > Math.abs(dy) * 1.4) window.advanceWebcamLook();
        });
        viewport.addEventListener(`pointercancel`, function () {
          startPoint = null;
        });
      }

      window.setWebcamCaptureQuality = function setWebcamCaptureQuality(quality) {
        if (quality !== `hd` && quality !== `max`) return;
        webcamCaptureQuality = quality;
        if (!usingLiveCam || !webcamStream) return;

        const track = webcamStream.getVideoTracks()[0];
        if (!track || typeof track.applyConstraints !== `function`) {
          const feedback = document.getElementById(`webcam-feedback`);
          if (feedback) {
            feedback.textContent = `This camera cannot change resolution while running.`;
            feedback.className = `form-feedback error webcam-feedback`;
          }
          return;
        }

        Promise.resolve().then(function () {
          return track.applyConstraints(getWebcamVideoConstraints());
        }).catch(function (error) {
          const feedback = document.getElementById(`webcam-feedback`);
          if (feedback) {
            feedback.textContent = `Unable to change camera resolution; using the available setting.`;
            feedback.className = `form-feedback error webcam-feedback`;
          }
          console.warn(`The camera could not switch to the selected resolution.`, error);
        });
      };

      function setFilterGalleryOpen(open) {
        const gallery = document.getElementById(`filter-gallery`);
        if (!gallery) return;
        gallery.hidden = !open;
        const button = document.getElementById(`filter-toggle-btn`);
        if (button) {
          button.setAttribute(`aria-expanded`, String(open));
          button.setAttribute(`aria-label`, `${open ? `Hide` : `Show`} filters`);
          button.title = `${open ? `Hide` : `Show`} filters`;
        }
      }

      function refreshSuggestionsList() {
        const log = document.getElementById(`suggestion-log`);
        if (!log) return;
        if (!appState.suggestions.length) {
          log.innerHTML = `<span class="tile-subtitle">No suggestions sent yet during this session.</span>`;
          return;
        }
        log.innerHTML = `<strong style="font-size: 0.8125rem;">Submitted requests (${appState.suggestions.length})</strong>` +
          appState.suggestions.slice().reverse().map(function (s) {
            return `
              <div class="suggestion-item">
                <strong>${escapeHtml(s.title)}</strong> · <span style="color: var(--on-surface-variant);">${escapeHtml(s.category)}</span>
                <div style="margin-top: 2px; color: var(--on-surface-variant);">${escapeHtml(s.details)}</div>
              </div>
            `;
          }).join(``);
      }

      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, `&amp;`)
          .replace(/</g, `&lt;`)
          .replace(/>/g, `&gt;`)
          .replace(/"/g, `&quot;`);
      }

      /* =====================================================================
         7. EXPOSED EVENT HANDLERS (HOISTED FUNCTION DECLARATIONS)
         ===================================================================== */
      window.switchTab = function switchTab(tabId, shouldPersist) {
        const leavingWebcam = appState.activeTab === `webcam` && tabId !== `webcam`;
        const leavingArCoach = appState.activeTab === `ar-coach` && tabId !== `ar-coach`;
        if (tabId !== `fitting` && document.body.classList.contains(`mobile-fitting-settings-open`)) {
          setMobileFittingSettingsOpen(false, false);
        }
        if (tabId !== `ar-coach` && document.body.classList.contains(`mobile-pose-settings-open`)) {
          setMobilePoseSettingsOpen(false, false);
        }
        if (leavingWebcam) setFilterGalleryOpen(false);
        appState.activeTab = tabId;
        document.body.classList.toggle(`webcam-mode`, tabId === `webcam`);
        const map = {
          'fitting': { btn: `tab-btn-fitting`, panel: `panel-fitting` },
          'webcam':  { btn: `tab-btn-webcam`,  panel: `panel-webcam` },
          'ar-coach':{ btn: `tab-btn-ar`,      panel: `panel-ar` }
        };
        Object.keys(map).forEach(function (k) {
          const b = document.getElementById(map[k].btn);
          const p = document.getElementById(map[k].panel);
          const active = k === tabId;
          if (b) b.setAttribute(`aria-selected`, String(active));
          if (p) p.classList.toggle(`active`, active);
        });
        window.requestAnimationFrame(function () {
          window.dispatchEvent(new Event(`resize`));
        });

        if (leavingWebcam) stopLiveCamera();
        if (leavingArCoach) {
          if (arCameraStream || arCameraStarting) stopArCamera(`Camera stopped after leaving Pose Coach.`);
          else arCameraRequestToken++;
        }
        if (tabId === `webcam`) {
          stop3DLoop();
          startWebcamLoop();
        } else {
          stopWebcamLoop();
          if (tabId === `fitting`) start3DLoop();
          else stop3DLoop();
        }

        if (tabId === `ar-coach`) {
          renderArViewfinder();
          renderPostCaptureComparison();
        }
        if (shouldPersist !== false) schedulePersist();
      };

      window.openStudio = function openStudio(tabId) {
        document.body.classList.remove(`show-home`);
        window.switchTab(tabId);
        window.scrollTo({ top: 0, behavior: `smooth` });
      };

      window.showHome = function showHome() {
        if (!window.matchMedia(`(max-width: 640px)`).matches) return;
        window.switchTab(`home`, false);
        document.body.classList.add(`show-home`);
        window.scrollTo({ top: 0, behavior: `smooth` });
      };

      function syncMobileFittingSettingsMode() {
        const panel = document.getElementById(`fitting-settings-panel`);
        const toggle = document.getElementById(`mobile-fitting-settings-toggle`);
        if (!panel || !toggle) return;
        const isMobile = window.matchMedia(`(max-width: 640px)`).matches;
        document.body.classList.remove(`mobile-fitting-settings-open`);
        panel.setAttribute(`aria-hidden`, String(isMobile));
        toggle.setAttribute(`aria-expanded`, `false`);
      }

      function setMobileFittingSettingsOpen(open, restoreFocus) {
        const panel = document.getElementById(`fitting-settings-panel`);
        const toggle = document.getElementById(`mobile-fitting-settings-toggle`);
        if (!panel || !toggle) return;
        if (!window.matchMedia(`(max-width: 640px)`).matches) {
          panel.setAttribute(`aria-hidden`, `false`);
          return;
        }

        document.body.classList.toggle(`mobile-fitting-settings-open`, open);
        panel.setAttribute(`aria-hidden`, String(!open));
        toggle.setAttribute(`aria-expanded`, String(open));
        if (open) {
          const closeButton = panel.querySelector(`.mobile-fitting-settings-header button`);
          if (closeButton) closeButton.focus();
        } else if (restoreFocus !== false) {
          toggle.focus();
        }
      }

      window.toggleMobileFittingSettings = function toggleMobileFittingSettings() {
        setMobileFittingSettingsOpen(!document.body.classList.contains(`mobile-fitting-settings-open`));
      };

      window.closeMobileFittingSettings = function closeMobileFittingSettings() {
        setMobileFittingSettingsOpen(false);
      };

      window.addEventListener(`resize`, syncMobileFittingSettingsMode);

      function syncMobilePoseSettingsMode() {
        const panel = document.getElementById(`pose-settings-panel`);
        const toggle = document.getElementById(`mobile-pose-settings-toggle`);
        if (!panel || !toggle) return;
        const isMobile = window.matchMedia(`(max-width: 640px)`).matches;
        const wasOpen = document.body.classList.contains(`mobile-pose-settings-open`);
        const isOpen = isMobile && wasOpen;
        document.body.classList.toggle(`mobile-pose-settings-open`, isOpen);
        panel.setAttribute(`role`, isOpen ? `dialog` : `region`);
        panel.setAttribute(`aria-labelledby`, isOpen ? `pose-settings-title` : `pose-guide-title`);
        panel.setAttribute(`aria-hidden`, String(isMobile && !isOpen));
        panel.setAttribute(`aria-modal`, String(isOpen));
        toggle.setAttribute(`aria-expanded`, String(isOpen));
        if (wasOpen && !isMobile) {
          const firstControl = panel.querySelector(`button:not(:disabled), input:not(:disabled), select:not(:disabled)`);
          if (firstControl) firstControl.focus();
        }
      }

      function setMobilePoseSettingsOpen(open, restoreFocus) {
        const panel = document.getElementById(`pose-settings-panel`);
        const toggle = document.getElementById(`mobile-pose-settings-toggle`);
        if (!panel || !toggle) return;
        if (!window.matchMedia(`(max-width: 640px)`).matches) {
          panel.setAttribute(`role`, `region`);
          panel.setAttribute(`aria-labelledby`, `pose-guide-title`);
          panel.setAttribute(`aria-hidden`, `false`);
          panel.setAttribute(`aria-modal`, `false`);
          return;
        }

        document.body.classList.toggle(`mobile-pose-settings-open`, open);
        panel.setAttribute(`role`, open ? `dialog` : `region`);
        panel.setAttribute(`aria-labelledby`, open ? `pose-settings-title` : `pose-guide-title`);
        panel.setAttribute(`aria-hidden`, String(!open));
        panel.setAttribute(`aria-modal`, String(open));
        toggle.setAttribute(`aria-expanded`, String(open));
        if (open) {
          const closeButton = panel.querySelector(`.mobile-pose-settings-header button`);
          if (closeButton) closeButton.focus();
        } else if (restoreFocus !== false) {
          toggle.focus();
        }
      }

      window.toggleMobilePoseSettings = function toggleMobilePoseSettings() {
        setMobilePoseSettingsOpen(!document.body.classList.contains(`mobile-pose-settings-open`));
      };

      window.closeMobilePoseSettings = function closeMobilePoseSettings() {
        setMobilePoseSettingsOpen(false);
      };

      window.addEventListener(`resize`, syncMobilePoseSettingsMode);

      window.toggleTheme = function toggleTheme() {
        appState.theme = appState.theme === `light` ? `dark` : `light`;
        applyTheme();
        schedulePersist();
      };

      window.setSizeSystem = function setSizeSystem(system) {
        if (!Object.prototype.hasOwnProperty.call(SIZE_SYSTEMS, system)) {
          console.error(`Unsupported sizing system: ${system}`);
          return;
        }
        appState.sizeSystem = system;
        refreshKpisAndScorecard();
        refreshFitMapPanel();
        refreshOutfitStudio();
        schedulePersist();
      };

      function applyTheme() {
        const isDark = appState.theme === `dark`;
        if (isDark) document.documentElement.setAttribute(`data-theme`, `dark`);
        else document.documentElement.removeAttribute(`data-theme`);

        const lbl = document.getElementById(`theme-label`);
        const iconWrap = document.getElementById(`theme-icon-wrap`);
        if (lbl) lbl.textContent = isDark ? `Light mode` : `Night mode`;
        if (iconWrap) iconWrap.innerHTML = `<i data-lucide="${isDark ? `sun` : `moon`}"></i>`;
        if (typeof lucide !== `undefined`) lucide.createIcons();

        if (threeCtx) {
          threeCtx.scene.background = new THREE.Color(getTokenColor(`--viewport-bg`));
          threeCtx.scene.remove(threeCtx.grid);
          threeCtx.grid = new THREE.GridHelper(3.2, 16, new THREE.Color(getTokenColor(`--grid-line`)), new THREE.Color(getTokenColor(`--grid-line`)));
          threeCtx.scene.add(threeCtx.grid);
          rebuild3DMannequin();
        }
        renderArViewfinder();
        renderPostCaptureComparison();
      }

      window.syncBodyFromSlider = function syncBodyFromSlider(key, val) {
        const num = Number(val);
        appState.body[key] = num;
        const inputEl = document.getElementById(`input-${key}`);
        if (inputEl) inputEl.value = num;
        refreshKpisAndScorecard();
        refreshFitMapPanel();
        rebuild3DMannequin();
        renderArViewfinder();
        renderPostCaptureComparison();
        schedulePersist();
      };

      window.syncBodyFromNumber = function syncBodyFromNumber(key, val) {
        const sliderEl = document.getElementById(`slider-${key}`);
        if (!sliderEl) return;
        const min = Number(sliderEl.min);
        const max = Number(sliderEl.max);
        const clamped = Math.round(Math.max(min, Math.min(max, Number(val) || min)));
        appState.body[key] = clamped;
        sliderEl.value = clamped;
        refreshKpisAndScorecard();
        refreshFitMapPanel();
        rebuild3DMannequin();
        renderArViewfinder();
        renderPostCaptureComparison();
        schedulePersist();
      };

      window.applyBodyPreset = function applyBodyPreset(presetKey) {
        if (!BODY_PRESETS[presetKey]) return;
        appState.body = Object.assign({}, BODY_PRESETS[presetKey]);
        refreshAllViews();
        schedulePersist();
      };

      window.resetBodyMeasurements = function resetBodyMeasurements() {
        appState.body = Object.assign({}, BODY_DEFAULTS);
        refreshAllViews();
        schedulePersist();
      };

      window.setCameraPreset = function setCameraPreset(preset) {
        const angles = { front: 0, threequarter: 0.72, side: Math.PI * 0.5, back: Math.PI };
        camCtrl.targetAzimuth = angles[preset] !== undefined ? angles[preset] : 0.42;
        camCtrl.targetPolar = 1.44;
        [`front`, `threequarter`, `side`, `back`].forEach(function (p) {
          const btn = document.getElementById(`cam-btn-${p}`);
          if (btn) btn.classList.toggle(`active`, p === preset);
        });
      };

      window.toggleFitMap = function toggleFitMap() {
        appState.fitMapEnabled = !appState.fitMapEnabled;
        const btn = document.getElementById(`fit-map-toggle`);
        if (btn) {
          btn.setAttribute(`aria-pressed`, String(appState.fitMapEnabled));
          btn.classList.toggle(`active`, appState.fitMapEnabled);
          const span = btn.querySelector(`span`);
          if (span) span.textContent = appState.fitMapEnabled ? `Fit Map: On` : `Fit Map: Off`;
        }
        rebuild3DMannequin();
        schedulePersist();
      };

      window.toggleWireframe = function toggleWireframe() {
        appState.wireframeEnabled = !appState.wireframeEnabled;
        const btn = document.getElementById(`wireframe-toggle`);
        if (btn) {
          btn.setAttribute(`aria-pressed`, String(appState.wireframeEnabled));
          btn.classList.toggle(`active`, appState.wireframeEnabled);
        }
        rebuild3DMannequin();
        schedulePersist();
      };

      window.selectGarmentCategory = function selectGarmentCategory(cat) {
        appState.activeCategory = cat;
        refreshOutfitStudio();
        refreshFitMapPanel();
      };

      const MANNEQUIN_OPTIONS = {
        bodyType: [`female`, `neutral`, `male`],
        hair: [`bob`, `short`, `ponytail`, `none`]
      };
      const SKIN_TONE_COUNT = 8;

      function refreshMannequinControls() {
        const m = appState.mannequin;
        document.querySelectorAll(`[data-body-type]`).forEach(function (btn) {
          const on = btn.dataset.bodyType === m.bodyType;
          btn.classList.toggle(`active`, on);
          btn.setAttribute(`aria-pressed`, String(on));
        });
        document.querySelectorAll(`[data-hair]`).forEach(function (btn) {
          const on = btn.dataset.hair === m.hair;
          btn.classList.toggle(`active`, on);
          btn.setAttribute(`aria-pressed`, String(on));
        });
        const row = document.getElementById(`skin-tone-row`);
        if (row) {
          const tones = window.beYouMannequin ? window.beYouMannequin.SKIN_TONES : [];
          row.innerHTML = tones.map(function (hex, i) {
            const on = i === m.skinTone;
            const label = `Skin tone ${i + 1} of ${tones.length}${i === 0 ? `, lightest` : i === tones.length - 1 ? `, deepest` : ``}`;
            return `<button type="button" class="skin-tone-swatch${on ? ` active` : ``}" style="background-color: ${hex};" aria-pressed="${on}" aria-label="${label}" title="${label}" onclick="setSkinTone(${i})"></button>`;
          }).join(``);
        }
      }

      function setMannequinOption(key, value) {
        appState.mannequin[key] = value;
        refreshMannequinControls();
        rebuild3DMannequin();
        schedulePersist();
      }

      window.setBodyType = function setBodyType(type) {
        if (MANNEQUIN_OPTIONS.bodyType.includes(type)) setMannequinOption(`bodyType`, type);
      };

      window.setHairStyle = function setHairStyle(style) {
        if (MANNEQUIN_OPTIONS.hair.includes(style)) setMannequinOption(`hair`, style);
      };

      window.setSkinTone = function setSkinTone(index) {
        if (Number.isInteger(index) && index >= 0 && index < SKIN_TONE_COUNT) setMannequinOption(`skinTone`, index);
      };

      window.setGarmentSize = function setGarmentSize(size) {
        const cat = appState.activeCategory;
        if (cat === `shoes` || (size !== `auto` && !sizing.SIZES.includes(size))) return;
        appState.sizes[cat] = size;
        refreshAllViews();
        schedulePersist();
      };

      window.handleBrandChartImport = async function handleBrandChartImport(event) {
        const input = event.target;
        const file = input.files && input.files[0];
        input.value = ``;
        if (!file) return;
        if (file.size > 100 * 1024) {
          setText(`brand-chart-status`, `Choose a size chart file smaller than 100 KB.`);
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(await file.text());
        } catch {
          setText(`brand-chart-status`, `This file is not valid JSON. Check the size chart format and try again.`);
          return;
        }
        const result = sizing.validateBrandChart(parsed);
        if (result.error) {
          setText(`brand-chart-status`, result.error);
          return;
        }
        sizing.setBrandChart(result.chart);
        appState.activeCategory = result.chart.category;
        refreshAllViews();
        schedulePersist();
      };

      window.resetBrandChart = function resetBrandChart() {
        sizing.clearBrandChart(appState.activeCategory);
        refreshAllViews();
      };

      // Wear an item, or take it off if it is already worn.
      window.selectWardrobeItem = function selectWardrobeItem(cat, id) {
        const found = WARDROBE[cat] && WARDROBE[cat].find(function (w) { return w.id === id; });
        if (!found) return;
        const alreadyWorn = appState.outfit[cat] && appState.outfit[cat].id === id;
        wardrobePreview = null;
        clearSessionUpload(cat);
        appState.outfit[cat] = alreadyWorn ? null : Object.assign({}, found);
        appState.activeCategory = cat;
        refreshAllViews();
        schedulePersist();
      };

      window.takeOffItem = function takeOffItem(cat) {
        if (!OUTFIT_CATEGORIES.includes(cat) || !appState.outfit[cat]) return;
        clearSessionUpload(cat);
        appState.outfit[cat] = null;
        refreshAllViews();
        schedulePersist();
      };

      window.takeEverythingOff = function takeEverythingOff() {
        OUTFIT_CATEGORIES.forEach(function (cat) {
          clearSessionUpload(cat);
          appState.outfit[cat] = null;
        });
        wardrobePreview = null;
        refreshAllViews();
        schedulePersist();
      };

      // Hover/focus preview: shows a wardrobe item on the mannequin without wearing it.
      function setWardrobePreview(cat, id) {
        const found = cat && WARDROBE[cat] && WARDROBE[cat].find(function (w) { return w.id === id; });
        const next = found && !(appState.outfit[cat] && appState.outfit[cat].id === id) ? { cat: cat, item: found } : null;
        if ((next && wardrobePreview && next.item.id === wardrobePreview.item.id) || (!next && !wardrobePreview)) return;
        wardrobePreview = next;
        rebuild3DMannequin();
      }

      function bindWardrobePreview() {
        const grid = document.getElementById(`wardrobe-grid`);
        if (!grid) return;
        const cardOf = function (target) { return target && target.closest ? target.closest(`.wardrobe-card`) : null; };
        grid.addEventListener(`pointerover`, function (e) {
          if (e.pointerType !== `mouse`) return; // touch: the tap itself wears the item
          const card = cardOf(e.target);
          if (card) setWardrobePreview(card.dataset.category, card.dataset.itemId);
        });
        grid.addEventListener(`pointerleave`, function () { setWardrobePreview(null); });
        grid.addEventListener(`focusin`, function (e) {
          const card = cardOf(e.target);
          if (card && card.matches(`:focus-visible`)) setWardrobePreview(card.dataset.category, card.dataset.itemId);
        });
        grid.addEventListener(`focusout`, function (e) {
          if (!grid.contains(e.relatedTarget)) setWardrobePreview(null);
        });

        // Arrow keys move between the Tops / Bottoms / Shoes tabs.
        const tablist = document.querySelector(`.wardrobe-tabs`);
        if (tablist) {
          tablist.addEventListener(`keydown`, function (e) {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = OUTFIT_CATEGORIES[(OUTFIT_CATEGORIES.indexOf(appState.activeCategory) + step + 3) % 3];
            window.selectGarmentCategory(next);
            const tab = document.getElementById(`wardrobe-tab-${next}`);
            if (tab) tab.focus();
          });
        }
      }

      window.updateActiveGarmentProp = function updateActiveGarmentProp(prop, val) {
        const worn = appState.outfit[appState.activeCategory];
        if (!worn) return;
        worn[prop] = val;
        refreshAllViews();
        schedulePersist();
      };

      window.triggerGarmentFilePicker = function triggerGarmentFilePicker() {
        if (!appState.outfit[appState.activeCategory]) return;
        const input = document.getElementById(`garment-file-input`);
        if (input) input.click();
      };

      const tripoViewInputIds = {
        front: `ai-garment-front`,
        left: `ai-garment-left`,
        back: `ai-garment-back`,
        right: `ai-garment-right`
      };

      window.updateTripoGenerateAvailability = function updateTripoGenerateAvailability(preserveStatus) {
        const button = document.getElementById(`generate-3d-garment-btn`);
        if (!button) return;
        const selectedViews = Object.entries(tripoViewInputIds).map(function (entry) {
          const input = document.getElementById(entry[1]);
          return { view: entry[0], file: input && input.files && input.files[0] };
        }).filter(function (entry) { return entry.file; });
        const frontSelected = selectedViews.some(function (entry) { return entry.view === `front`; });
        const otherViewCount = selectedViews.filter(function (entry) { return entry.view !== `front`; }).length;
        const invalidFile = selectedViews.find(function (entry) {
          return ![`image/png`, `image/jpeg`].includes(entry.file.type) || entry.file.size > 5 * 1024 * 1024;
        });
        const totalSize = selectedViews.reduce(function (sum, entry) { return sum + entry.file.size; }, 0);
        const consent = document.getElementById(`tripo-image-consent`);
        const consentGiven = Boolean(consent && consent.checked);
        const ready = frontSelected && otherViewCount > 0 && !invalidFile && totalSize <= 15 * 1024 * 1024 && consentGiven;

        button.disabled = isGeneratingTripoModel || !ready;
        if (!preserveStatus && !isGeneratingTripoModel) {
          let message = `Add a front image and at least one other view.`;
          if (invalidFile) message = `Each view must be a PNG or JPEG no larger than 5 MB.`;
          else if (totalSize > 15 * 1024 * 1024) message = `Keep the combined image size at or below 15 MB.`;
          else if (frontSelected && otherViewCount > 0 && !consentGiven) message = `Consent is required before images are sent to Tripo3D.`;
          else if (ready) message = `Ready. Images will be sent to Tripo3D for 3D generation.`;
          setText(`tripo-generation-status`, message);
        }
      };

      function readFileAsDataUrl(file) {
        return new Promise(function (resolve, reject) {
          const reader = new FileReader();
          reader.onload = function () {
            if (typeof reader.result !== `string`) {
              reject(new Error(`An image could not be read.`));
              return;
            }
            resolve(reader.result);
          };
          reader.onerror = function () {
            reject(new Error(`An image could not be read.`));
          };
          reader.readAsDataURL(file);
        });
      }

      async function readApiResponse(response) {
        let payload;
        try {
          payload = await response.json();
        } catch (error) {
          throw new Error(`The BeYou server returned an invalid response.`, { cause: error });
        }
        if (!response.ok) {
          throw new Error(payload && payload.error ? payload.error : `Request failed (${response.status}).`);
        }
        return payload;
      }

      function revokeObjectUrls(urls) {
        urls.forEach(function (url) { URL.revokeObjectURL(url); });
      }

      function setGarmentModelSource(source, objectUrls) {
        const viewer = document.getElementById(`garment-3d-viewer`);
        if (!viewer) throw new Error(`The 3D model viewer is unavailable.`);
        const previousUrls = localGarmentModelUrls;
        localGarmentModelUrls = objectUrls;
        const releasePrevious = function () {
          revokeObjectUrls(previousUrls);
        };
        viewer.addEventListener(`load`, releasePrevious, { once: true });
        viewer.addEventListener(`error`, releasePrevious, { once: true });
        viewer.src = source;
        viewer.hidden = false;
      }

      function clearGeneratedGarmentDownload() {
        const download = document.getElementById(`generated-garment-download`);
        if (!download) return;
        download.removeAttribute(`href`);
        download.hidden = true;
      }

      function isAllowedTripoAssetUrl(value) {
        try {
          const url = new URL(value);
          return url.protocol === `https:` &&
            (url.hostname === `tripo3d.ai` || url.hostname.endsWith(`.tripo3d.ai`));
        } catch {
          return false;
        }
      }

      window.generateTripoGarment = async function generateTripoGarment() {
        const viewFiles = {};
        let totalSize = 0;
        for (const [view, inputId] of Object.entries(tripoViewInputIds)) {
          const input = document.getElementById(inputId);
          const file = input && input.files && input.files[0];
          if (!file) continue;
          if (![`image/png`, `image/jpeg`].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
            setText(`tripo-generation-status`, `Each view must be a non-empty PNG or JPEG no larger than 5 MB.`);
            return;
          }
          totalSize += file.size;
          viewFiles[view] = file;
        }

        const viewNames = Object.keys(viewFiles);
        const consent = document.getElementById(`tripo-image-consent`);
        if (!viewFiles.front || viewNames.length < 2) {
          setText(`tripo-generation-status`, `Add a front image and at least one other view.`);
          return;
        }
        if (totalSize > 15 * 1024 * 1024) {
          setText(`tripo-generation-status`, `Keep the combined image size at or below 15 MB.`);
          return;
        }
        if (!consent || !consent.checked) {
          setText(`tripo-generation-status`, `Consent is required before images are sent to Tripo3D.`);
          return;
        }

        isGeneratingTripoModel = true;
        window.updateTripoGenerateAvailability(true);
        clearGeneratedGarmentDownload();
        setText(`tripo-generation-status`, `Sending selected views to Tripo3D. Standard textured generation is about $0.30.`);
        try {
          const views = {};
          for (const view of viewNames) views[view] = await readFileAsDataUrl(viewFiles[view]);
          const createResponse = await fetch(`/api/garments/3d-generation`, {
            method: `POST`,
            headers: { 'Content-Type': `application/json` },
            body: JSON.stringify({ views: views })
          });
          const created = await readApiResponse(createResponse);
          if (typeof created.taskId !== `string` || !created.taskId) {
            throw new Error(`The server did not return a generation task ID.`);
          }

          let result = null;
          for (let attempt = 0; attempt < 120; attempt++) {
            await new Promise(function (resolve) { setTimeout(resolve, 3000); });
            const taskResponse = await fetch(`/api/garments/3d-generation/${encodeURIComponent(created.taskId)}`);
            const task = await readApiResponse(taskResponse);
            if (task.status === `success`) {
              result = task;
              break;
            }
            if ([`failed`, `cancelled`, `banned`, `expired`].includes(task.status)) {
              throw new Error(task.error || `Tripo3D could not generate a 3D model from these images.`);
            }
            setText(`tripo-generation-status`, `Creating 3D model: ${Math.max(0, Math.min(100, task.progress || 0))}%`);
          }
          if (!result) throw new Error(`Generation is taking longer than expected. Try checking again later.`);
          if (!isAllowedTripoAssetUrl(result.modelUrl)) {
            throw new Error(`Tripo3D returned an unsupported model URL.`);
          }

          setGarmentModelSource(result.modelUrl, []);
          const download = document.getElementById(`generated-garment-download`);
          if (download) {
            download.href = result.modelUrl;
            download.hidden = false;
            download.textContent = result.filesExpireAt
              ? `Open generated 3D model (expires ${new Date(result.filesExpireAt).toLocaleDateString()})`
              : `Open generated 3D model`;
          }
          const cost = result.costAmount ? ` Actual charge: $${result.costAmount}.` : ``;
          setText(`tripo-generation-status`, `3D model ready. Rotate it below; it is not fitted to the mannequin.${cost}`);
        } catch (error) {
          console.error(`AI garment generation failed.`, error);
          setText(`tripo-generation-status`, error instanceof Error ? error.message : `AI garment generation failed.`);
        } finally {
          isGeneratingTripoModel = false;
          window.updateTripoGenerateAvailability(true);
        }
      };

      window.handleLocalGarmentModel = async function handleLocalGarmentModel(event) {
        const input = event.target;
        const files = Array.from(input.files || []);
        input.value = ``;
        const modelFile = files.find(function (file) { return /\.(glb|gltf)$/i.test(file.name); });
        const totalSize = files.reduce(function (sum, file) { return sum + file.size; }, 0);
        if (!modelFile || totalSize > 150 * 1024 * 1024) {
          setText(`tripo-generation-status`, `Choose a .glb or .gltf model and keep all selected files under 150 MB.`);
          return;
        }

        const createdUrls = [];
        try {
          let source;
          if (/\.glb$/i.test(modelFile.name)) {
            source = URL.createObjectURL(new Blob([modelFile], { type: `model/gltf-binary` }));
            createdUrls.push(source);
          } else {
            const gltf = JSON.parse(await modelFile.text());
            if (!gltf.asset || typeof gltf.asset.version !== `string`) {
              throw new Error(`This is not a valid glTF model.`);
            }
            const filesByName = new Map();
            const resourceUrls = new Map();
            for (const file of files) {
              if (filesByName.has(file.name)) throw new Error(`Remove duplicate companion filenames from the selection.`);
              filesByName.set(file.name, file);
            }
            for (const resource of [...(gltf.buffers || []), ...(gltf.images || [])]) {
              if (!resource.uri || resource.uri.startsWith(`data:`)) continue;
              if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(resource.uri)) {
                throw new Error(`External .gltf resources are not supported. Select local companion files instead.`);
              }
              const pathname = decodeURIComponent(resource.uri.split(/[?#]/)[0]);
              const filename = pathname.split(/[\\/]/).pop();
              const file = filesByName.get(filename);
              if (!file) throw new Error(`Select the .gltf file and its companion file "${filename}".`);
              let resourceUrl = resourceUrls.get(filename);
              if (!resourceUrl) {
                resourceUrl = URL.createObjectURL(file);
                resourceUrls.set(filename, resourceUrl);
                createdUrls.push(resourceUrl);
              }
              resource.uri = resourceUrl;
            }
            const gltfBlob = new Blob([JSON.stringify(gltf)], { type: `model/gltf+json` });
            source = URL.createObjectURL(gltfBlob);
            createdUrls.push(source);
          }

          clearGeneratedGarmentDownload();
          setGarmentModelSource(source, createdUrls);
          setText(`tripo-generation-status`, `Local 3D model loaded. Rotate it below; it is not fitted to the mannequin.`);
        } catch (error) {
          revokeObjectUrls(createdUrls);
          console.error(`Unable to load local 3D garment model.`, error);
          setText(`tripo-generation-status`, error instanceof Error ? error.message : `Unable to load this 3D model.`);
        }
      };

      window.addEventListener(`beforeunload`, function () {
        revokeObjectUrls(localGarmentModelUrls);
      });

      window.updateGarmentPhotoAlignmentLabel = function updateGarmentPhotoAlignmentLabel(prop, rawValue) {
        const outputIds = {
          scale: `garment-photo-scale-value`,
          offsetX: `garment-photo-horizontal-value`,
          offsetY: `garment-photo-vertical-value`
        };
        const value = Number(rawValue);
        if (!outputIds[prop] || !Number.isFinite(value)) return;
        const percent = Math.round(value * 100);
        setText(outputIds[prop], prop === `scale` ? `${percent}%` : `${percent > 0 ? `+` : ``}${percent}%`);
      };

      window.updateGarmentPhotoAlignment = function updateGarmentPhotoAlignment(prop, rawValue) {
        const ranges = {
          scale: { min: 0.6, max: 1.6 },
          offsetX: { min: -0.25, max: 0.25 },
          offsetY: { min: -0.25, max: 0.25 }
        };
        const range = ranges[prop];
        const value = Number(rawValue);
        const category = appState.activeCategory;
        const upload = sessionUploads[category];
        if (!range || !upload || !Number.isFinite(value) || value < range.min || value > range.max) {
          console.error(`Invalid garment photo alignment input.`, { prop: prop, value: value });
          return;
        }

        upload[prop] = value;
        try {
          const nextTextures = createUploadTextureSet(upload, category);
          [upload.texture, upload.leftLegTexture, upload.rightLegTexture].forEach(function (texture) {
            if (texture) texture.dispose();
          });
          Object.assign(upload, nextTextures);
          refreshAllViews();
        } catch (error) {
          console.error(`Unable to update garment photo alignment.`, error);
          setText(`upload-status-text`, `The photo preview could not be updated. Try another alignment.`);
        }
      };

      window.handleGarmentUpload = function handleGarmentUpload(event) {
        const input = event.target;
        const file = input && input.files && input.files[0];
        if (!file) return;
        const maxFileSize = 10 * 1024 * 1024;
        if ((file.type && !file.type.startsWith(`image/`)) || file.size === 0 || file.size > maxFileSize) {
          setText(
            `upload-status-text`,
            file.size > maxFileSize ? `Choose an image smaller than 10 MB.` : `Choose a valid, non-empty image file.`
          );
          input.value = ``;
          return;
        }
        const cat = appState.activeCategory;
        if (!appState.outfit[cat]) {
          setText(`upload-status-text`, `Wear an item first, then put a photo on it.`);
          input.value = ``;
          return;
        }
        const reader = new FileReader();
        reader.onload = function (loadEvt) {
          const dataUrl = loadEvt.target.result;
          const img = new Image();
          img.onload = function () {
            if (!appState.outfit[cat]) return; // taken off while the photo was loading
            try {
              const c = document.createElement(`canvas`);
              c.width = 24;
              c.height = 24;
              const cx = c.getContext(`2d`);
              if (!cx) throw new Error(`Could not create an image processing context.`);
              cx.drawImage(img, 0, 0, 24, 24);
              const data = cx.getImageData(0, 0, 24, 24).data;
              let rSum = 0, gSum = 0, bSum = 0, count = 0;
              for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] > 100) {
                  rSum += data[i];
                  gSum += data[i + 1];
                  bSum += data[i + 2];
                  count++;
                }
              }
              const hex = count
                ? `#` + [rSum, gSum, bSum].map(function (sum) { return Math.round(sum / count).toString(16).padStart(2, `0`); }).join(``)
                : appState.outfit[cat].hex;

              const upload = {
                dataUrl: dataUrl,
                image: img,
                baseColor: hex,
                scale: 1,
                offsetX: 0,
                offsetY: 0
              };
              Object.assign(upload, createUploadTextureSet(upload, cat));
              clearSessionUpload(cat);
              sessionUploads[cat] = upload;
              // The photo goes on the worn item; its id stays so the wardrobe still shows it as worn.
              appState.outfit[cat].name = file.name.replace(/\.[^.]+$/, ``).slice(0, 28).trim() || `Custom garment`;
              appState.outfit[cat].hex = hex;

              refreshAllViews();
              schedulePersist();
            } catch (error) {
              console.error(`Unable to process uploaded garment image.`, error);
              setText(`upload-status-text`, `This image could not be processed. Try another image.`);
            }
          };
          img.onerror = function () {
            setText(`upload-status-text`, `This image could not be decoded. Try a different image file.`);
          };
          img.src = dataUrl;
        };
        reader.onerror = function () {
          setText(`upload-status-text`, `The image could not be read. Try another file.`);
        };
        reader.readAsDataURL(file);
        input.value = ``;
      };

      /* Webcam Studio Handlers */
      window.toggleWebcamFilter = function toggleWebcamFilter(key) {
        if (!Object.prototype.hasOwnProperty.call(appState.webcamFilters, key)) return;
        const wasActive = Boolean(appState.webcamFilters[key]);
        appState.webcamFilters = { hearts: false, distort: false, glow: false, vintage: false, dog: false };
        if (!wasActive) appState.webcamFilters[key] = true;
        dogFaceLandmarks = null;
        dogTongueVisible = false;
        lastDogVideoTime = -1;
        clearWebcamFeedback();
        refreshWebcamUi();
        if (appState.webcamFilters.dog) {
          if (usingLiveCam) requestDogFaceLandmarker();
          else setWebcamError(`Start the live camera to use Dog.`);
        }
        schedulePersist();
      };

      window.setDistortStrength = function setDistortStrength(val) {
        appState.distortStrength = val;
        schedulePersist();
      };

      window.clearAllWebcamFilters = function clearAllWebcamFilters() {
        appState.webcamFilters = { hearts: false, distort: false, glow: false, vintage: false, dog: false };
        dogFaceLandmarks = null;
        dogTongueVisible = false;
        clearWebcamFeedback();
        refreshWebcamUi();
        schedulePersist();
      };

      function refreshWebcamSourceUi(isLive) {
        const label = document.getElementById(`toggle-live-cam-label`);
        const button = document.getElementById(`toggle-live-cam-btn`);
        const source = document.getElementById(`webcam-source-label`);
        const dot = document.getElementById(`webcam-status-dot`);
        const sourceText = isLive ? `Live webcam` : `Studio mirror`;
        const actionText = isLive ? `Switch to studio mirror` : `Use live webcam`;
        if (label) label.textContent = actionText;
        if (button) button.setAttribute(`aria-label`, actionText);
        if (source) source.textContent = sourceText;
        if (dot) dot.classList.toggle(`live`, isLive);
      }

      function stopLiveCamera() {
        cameraRequestToken++;
        if (webcamStream) {
          webcamStream.getTracks().forEach(function (track) { track.stop(); });
          webcamStream = null;
        }
        usingLiveCam = false;
        dogFaceLandmarks = null;
        dogTongueVisible = false;
        lastDogVideoTime = -1;
        const video = document.getElementById(`webcam-video`);
        if (video) {
          video.pause();
          video.srcObject = null;
        }
        refreshWebcamSourceUi(false);
        clearWebcamFeedback();
      }

      function setArCameraStatus(message, isError) {
        const status = document.getElementById(`ar-camera-status`);
        if (!status) return;
        status.textContent = message;
        status.classList.toggle(`error`, Boolean(isError));
      }

      function stopArCamera(message) {
        arCameraRequestToken++;
        arCameraStarting = false;
        if (arCameraStream) {
          arCameraStream.getTracks().forEach(function (track) { track.stop(); });
          arCameraStream = null;
        }
        const video = document.getElementById(`ar-camera-video`);
        if (video) {
          video.pause();
          video.srcObject = null;
        }
        const button = document.getElementById(`toggle-ar-camera-btn`);
        if (button) {
          button.disabled = false;
          button.setAttribute(`aria-pressed`, `false`);
          button.textContent = `Start camera`;
        }
        setArCameraStatus(message || `Preview mode`, false);
        renderArViewfinder();
      }

      function getArCameraErrorMessage(error) {
        const errorName = error && error.name;
        if (errorName === `NotAllowedError` || errorName === `PermissionDeniedError`) {
          return `Allow camera access in your browser settings.`;
        }
        if (errorName === `NotFoundError` || errorName === `DevicesNotFoundError`) {
          return `No camera was found on this device.`;
        }
        if (errorName === `NotReadableError` || errorName === `TrackStartError`) {
          return `Camera is busy. Close other camera apps and try again.`;
        }
        if (errorName === `SecurityError`) {
          return `Camera needs HTTPS or localhost.`;
        }
        return `Camera unavailable. Check permissions and try again.`;
      }

      window.toggleArCamera = async function toggleArCamera() {
        if (arCameraStream) {
          stopArCamera();
          return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setArCameraStatus(`Camera needs HTTPS or localhost.`, true);
          return;
        }

        const button = document.getElementById(`toggle-ar-camera-btn`);
        const requestToken = ++arCameraRequestToken;
        arCameraStarting = true;
        if (button) {
          button.disabled = true;
          button.textContent = `Requesting…`;
        }
        setArCameraStatus(`Allow camera access when prompted.`, false);

        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: `user` },
            }
          });
          if (requestToken !== arCameraRequestToken || document.hidden || appState.activeTab !== `ar-coach`) {
            stream.getTracks().forEach(function (track) { track.stop(); });
            return;
          }

          const video = document.getElementById(`ar-camera-video`);
          if (!video) throw new Error(`AR camera video element is unavailable.`);
          arCameraStream = stream;
          video.srcObject = stream;
          await video.play();

          if (requestToken !== arCameraRequestToken) return;
          arCameraStarting = false;
          if (button) {
            button.textContent = `Stop camera`;
            button.setAttribute(`aria-pressed`, `true`);
          }
          setArCameraStatus(`Camera on. Video stays on this device.`, false);
          renderArViewfinder();
        } catch (error) {
          if (requestToken !== arCameraRequestToken) return;
          stopArCamera();
          setArCameraStatus(getArCameraErrorMessage(error), true);
        } finally {
          if (requestToken === arCameraRequestToken) {
            arCameraStarting = false;
            if (button) button.disabled = false;
          }
        }
      };

      window.toggleWebcamFeed = async function toggleWebcamFeed() {
        const video = document.getElementById(`webcam-video`);

        if (usingLiveCam) {
          stopLiveCamera();
          return;
        }

        clearWebcamFeedback();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setWebcamError(`Live camera is unavailable here. Studio mirror remains active.`);
          return;
        }

        const requestToken = ++cameraRequestToken;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: getWebcamVideoConstraints(),
            audio: false
          });
          if (requestToken !== cameraRequestToken || document.hidden || appState.activeTab !== `webcam`) {
            stream.getTracks().forEach(function (track) { track.stop(); });
            return;
          }
          webcamStream = stream;
          if (video) {
            video.srcObject = webcamStream;
            await video.play();
          }
          usingLiveCam = true;
          refreshWebcamSourceUi(true);
          if (appState.webcamFilters.dog) requestDogFaceLandmarker();
        } catch (err) {
          if (requestToken !== cameraRequestToken) return;
          stopLiveCamera();
          setWebcamError(`Camera permission was declined or blocked. Studio mirror remains active.`);
        }
      };

      window.toggleSnapshotGallery = function toggleSnapshotGallery() {
        const gallery = document.getElementById(`snapshot-gallery`);
        if (!gallery) return;
        gallery.hidden = !gallery.hidden;
        refreshSnapshotControls();
      };

      window.toggleFilterGallery = function toggleFilterGallery() {
        const gallery = document.getElementById(`filter-gallery`);
        if (!gallery) return;
        setFilterGalleryOpen(gallery.hidden);
      };

      function refreshSnapshotControls() {
        const grid = document.getElementById(`snapshots-grid`);
        const gallery = document.getElementById(`snapshot-gallery`);
        const button = document.getElementById(`snapshot-toggle-btn`);
        if (!grid || !button) return;

        const cards = grid.querySelectorAll(`.snapshot-card`);
        const count = cards.length;
        const countBadge = document.getElementById(`snapshot-count`);
        const thumbnail = document.getElementById(`snapshot-gallery-thumbnail`);
        const latestPhoto = grid.querySelector(`.snapshot-card img`);
        if (countBadge) {
          countBadge.textContent = String(count);
          countBadge.hidden = count === 0;
        }
        if (latestPhoto && thumbnail) {
          thumbnail.src = latestPhoto.src;
          thumbnail.hidden = false;
        } else if (thumbnail) {
          thumbnail.removeAttribute(`src`);
          thumbnail.hidden = true;
        }

        const galleryOpen = Boolean(gallery && !gallery.hidden);
        button.setAttribute(`aria-expanded`, String(galleryOpen));
        button.setAttribute(
          `aria-label`,
          `${galleryOpen ? `Hide` : `Show`} photo gallery, ${count} ${count === 1 ? `photo` : `photos`}`
        );
      }

      const snapshotObjectUrls = [];

      window.captureWebcamSnapshot = async function captureWebcamSnapshot() {
        const canvas = document.getElementById(`webcam-canvas`);
        const grid = document.getElementById(`snapshots-grid`);
        const emptyMsg = document.getElementById(`snapshots-empty`);
        if (!canvas || !grid) return;
        const button = document.getElementById(`webcam-shutter-btn`);
        const feedback = document.getElementById(`webcam-feedback`);
        if (button) button.disabled = true;
        if (feedback) {
          feedback.textContent = ``;
          feedback.className = `form-feedback webcam-feedback`;
        }

        try {
          const dimensions = getWebcamCaptureDimensions();
          const output = document.createElement(`canvas`);
          output.width = dimensions.width;
          output.height = dimensions.height;
          const outputCtx = output.getContext(`2d`);
          if (!outputCtx) throw new Error(`The photo canvas could not be created.`);

          if (dimensions.isLiveFrame) {
            const video = document.getElementById(`webcam-video`);
            const source = document.createElement(`canvas`);
            source.width = dimensions.width;
            source.height = dimensions.height;
            const sourceCtx = source.getContext(`2d`);
            if (!sourceCtx) throw new Error(`The camera frame could not be prepared.`);
            sourceCtx.save();
            sourceCtx.translate(source.width, 0);
            sourceCtx.scale(-1, 1);
            drawImageCover(sourceCtx, video, video.videoWidth, video.videoHeight, source.width, source.height);
            sourceCtx.restore();
            renderWebcamEffects(outputCtx, output.width, output.height, sourceCtx, source, Date.now() / 1000, false);
          } else {
            drawImageCover(outputCtx, canvas, canvas.width, canvas.height, output.width, output.height);
          }

          const blob = await new Promise(function (resolve) {
            output.toBlob(resolve, `image/jpeg`, 0.95);
          });
          if (!blob) throw new Error(`The browser could not encode this photo as a JPEG.`);

          const photoUrl = URL.createObjectURL(blob);
          snapshotObjectUrls.push(photoUrl);
          const filenameTimestamp = new Date().toISOString().replace(/[:.]/g, `-`);
          const card = document.createElement(`div`);
          card.className = `snapshot-card`;
          const image = document.createElement(`img`);
          image.src = photoUrl;
          image.alt = `Captured studio photo`;
          const meta = document.createElement(`div`);
          meta.className = `snapshot-meta`;
          const download = document.createElement(`button`);
          download.type = `button`;
          download.className = `link-more`;
          download.textContent = `Download JPEG`;
          download.addEventListener(`click`, function () {
            downloadSnapshot(photoUrl, `studio-photo-${filenameTimestamp}.jpg`);
          });
          meta.append(download);
          card.append(image, meta);
          if (emptyMsg) emptyMsg.remove();
          grid.prepend(card);
          refreshSnapshotControls();
        } catch (error) {
          console.error(`The studio photo could not be saved.`, error);
          if (feedback) {
            feedback.textContent = error && error.message ? error.message : `The photo could not be saved.`;
            feedback.className = `form-feedback error webcam-feedback`;
          }
        } finally {
          if (button) button.disabled = false;
        }
      };

      window.downloadSnapshot = function downloadSnapshot(photoUrl, filename) {
        const a = document.createElement(`a`);
        a.href = photoUrl;
        a.download = filename;
        a.click();
      };

      window.clearSnapshots = function clearSnapshots() {
        const grid = document.getElementById(`snapshots-grid`);
        snapshotObjectUrls.forEach(function (url) { URL.revokeObjectURL(url); });
        snapshotObjectUrls.length = 0;
        if (grid) {
          grid.innerHTML = `<p class="tile-subtitle" id="snapshots-empty">No photos yet.</p>`;
        }
        refreshSnapshotControls();
      };

      /* Pose Coach handlers */
      window.setArPreset = function setArPreset(presetId) {
        if (!AR_PRESETS[presetId]) return;
        appState.arState.presetId = presetId;
        appState.arState.tiltAngle = AR_PRESETS[presetId].targetTilt;
        appState.arState.distance = AR_PRESETS[presetId].targetDistance;

        [`wide`, `blazer`, `full`].forEach(function (k) {
          const mapId = k === `wide` ? `wide-leg` : k === `blazer` ? `blazer` : `full-look`;
          const btn = document.getElementById(`ar-preset-${k}`);
          if (btn) btn.classList.toggle(`active`, mapId === presetId);
        });
        syncArInputs();
        renderArViewfinder();
        renderPostCaptureComparison();
        schedulePersist();
      };

      window.setArTilt = function setArTilt(val) {
        appState.arState.tiltAngle = Number(val);
        syncArInputs();
        renderArViewfinder();
        schedulePersist();
      };

      window.setArDistance = function setArDistance(val) {
        appState.arState.distance = Number(val);
        setText(`label-ar-distance`, `${Number(val).toFixed(1)} m`);
        renderArViewfinder();
        schedulePersist();
      };

      window.setArStance = function setArStance(val) {
        const num = Number(val);
        appState.arState.stanceOffset = num;
        setText(`label-ar-stance`, num === 0 ? `0° centred` : `${num > 0 ? `+` : ``}${num}° offset`);
        renderArViewfinder();
        schedulePersist();
      };

      window.captureArComparison = function captureArComparison() {
        renderPostCaptureComparison();
      };

      function syncArInputs() {
        const ar = appState.arState;
        const sTilt = document.getElementById(`slider-ar-tilt`);
        const sDist = document.getElementById(`slider-ar-distance`);
        const sStance = document.getElementById(`slider-ar-stance`);
        if (sTilt) sTilt.value = ar.tiltAngle;
        if (sDist) sDist.value = ar.distance;
        if (sStance) sStance.value = ar.stanceOffset;

        setText(`label-ar-tilt`, `${ar.tiltAngle}°`);
        setText(`label-ar-distance`, `${Number(ar.distance).toFixed(1)} m`);
        setText(`label-ar-stance`, ar.stanceOffset === 0 ? `0° centred` : `${ar.stanceOffset > 0 ? `+` : ``}${ar.stanceOffset}° offset`);

        const neg15Btn = document.getElementById(`snap-tilt-neg15`);
        const zeroBtn = document.getElementById(`snap-tilt-0`);
        if (neg15Btn) neg15Btn.classList.toggle(`active`, ar.tiltAngle === -15);
        if (zeroBtn) zeroBtn.classList.toggle(`active`, ar.tiltAngle === 0);
      }

      /* Suggestion Modal Handlers */
      let mobileSuggestionHideTimer = null;

      function revealMobileSuggestionButton() {
        if (!window.matchMedia(`(max-width: 640px)`).matches) return;
        if (document.body.classList.contains(`show-home`)) return;
        document.body.classList.add(`mobile-suggestion-visible`);
        window.clearTimeout(mobileSuggestionHideTimer);
        mobileSuggestionHideTimer = window.setTimeout(function () {
          document.body.classList.remove(`mobile-suggestion-visible`);
        }, 2200);
      }

      function setupMobileSuggestionButton() {
        let touchStartY = null;
        window.addEventListener(`scroll`, revealMobileSuggestionButton, { passive: true });
        document.addEventListener(`touchstart`, function (event) {
          if (!window.matchMedia(`(max-width: 640px)`).matches || !event.changedTouches.length) return;
          touchStartY = event.changedTouches[0].clientY;
        }, { passive: true });
        document.addEventListener(`touchend`, function (event) {
          if (touchStartY === null || !event.changedTouches.length) return;
          const touchEndY = event.changedTouches[0].clientY;
          if (Math.abs(touchStartY - touchEndY) >= 24) revealMobileSuggestionButton();
          touchStartY = null;
        }, { passive: true });
        window.addEventListener(`resize`, function () {
          if (window.matchMedia(`(max-width: 640px)`).matches) return;
          window.clearTimeout(mobileSuggestionHideTimer);
          document.body.classList.remove(`mobile-suggestion-visible`);
        });
      }

      window.openSuggestionModal = function openSuggestionModal() {
        const modal = document.getElementById(`suggestion-modal`);
        if (!modal) return;
        modal.classList.add(`open`);
        refreshSuggestionsList();
        const titleInput = document.getElementById(`suggestion-title`);
        if (titleInput) titleInput.focus();
      };

      window.closeSuggestionModal = function closeSuggestionModal() {
        const modal = document.getElementById(`suggestion-modal`);
        if (modal) modal.classList.remove(`open`);
        const fab = document.getElementById(`open-suggestion-btn`);
        if (fab) fab.focus();
      };

      window.submitSuggestion = async function submitSuggestion(event) {
        event.preventDefault();
        const cat = document.getElementById(`suggestion-category`);
        const title = document.getElementById(`suggestion-title`);
        const details = document.getElementById(`suggestion-details`);
        const feedback = document.getElementById(`suggestion-feedback`);
        if (!title || !details || !feedback) return;

        const tVal = title.value.trim();
        const dVal = details.value.trim();
        if (tVal.length < 3 || dVal.length < 8) {
          feedback.textContent = `Please enter a short summary and at least 8 characters of detail.`;
          feedback.className = `form-feedback error`;
          return;
        }

        try {
          const suggestion = await window.beYouApi.addSuggestion({
            category: cat ? cat.value : `3D Room`,
            title: tVal,
            details: dVal
          });
          appState.suggestions.push(suggestion);
          title.value = ``;
          details.value = ``;
          feedback.textContent = `Thank you — your suggestion has been saved.`;
          feedback.className = `form-feedback success`;
          refreshSuggestionsList();
        } catch (error) {
          console.error(`Unable to save suggestion:`, error);
          feedback.textContent = `Your suggestion could not be saved. Check the server connection and try again.`;
          feedback.className = `form-feedback error`;
          window.reportBackendError();
        }
      };

      /* =====================================================================
         8. BOOTSTRAP & PERSISTENCE INITIALISATION
         ===================================================================== */
      async function bootstrap() {
        try {
          const saved = await window.beYouApi.getAppState();
          if (saved && typeof saved === `object`) {
            if (saved.theme) appState.theme = saved.theme;
            if (saved.activeTab) appState.activeTab = saved.activeTab;
            if (saved.body) appState.body = Object.assign({}, BODY_DEFAULTS, saved.body);
            if (saved.outfit) appState.outfit = Object.assign({}, appState.outfit, saved.outfit);
            if (Object.prototype.hasOwnProperty.call(SIZE_SYSTEMS, saved.sizeSystem)) appState.sizeSystem = saved.sizeSystem;
            if (saved.mannequin) {
              const m = saved.mannequin;
              if (MANNEQUIN_OPTIONS.bodyType.includes(m.bodyType)) appState.mannequin.bodyType = m.bodyType;
              if (MANNEQUIN_OPTIONS.hair.includes(m.hair)) appState.mannequin.hair = m.hair;
              if (Number.isInteger(m.skinTone) && m.skinTone >= 0 && m.skinTone < SKIN_TONE_COUNT) appState.mannequin.skinTone = m.skinTone;
            }
            if (saved.sizes) {
              Object.keys(appState.sizes).forEach(function (cat) {
                const size = saved.sizes[cat];
                if (size === `auto` || sizing.SIZES.includes(size)) appState.sizes[cat] = size;
              });
            }
            if (typeof saved.fitMapEnabled === `boolean`) appState.fitMapEnabled = saved.fitMapEnabled;
            if (typeof saved.wireframeEnabled === `boolean`) appState.wireframeEnabled = saved.wireframeEnabled;
            if (saved.webcamFilters) appState.webcamFilters = Object.assign({}, appState.webcamFilters, saved.webcamFilters);
            if (saved.distortStrength) appState.distortStrength = saved.distortStrength;
            if (saved.arState) appState.arState = Object.assign({}, appState.arState, saved.arState);
            if (Array.isArray(saved.suggestions)) appState.suggestions = saved.suggestions;
          }
        } catch (e) {
          window.reportBackendError();
        }

        // Keyboard escape & backdrop click for Suggestion Modal
        const modal = document.getElementById(`suggestion-modal`);
        if (modal) {
          modal.addEventListener(`click`, function (e) {
            if (e.target === modal) window.closeSuggestionModal();
          });
        }
        document.addEventListener(`keydown`, function (e) {
          if (e.key === `Tab` && document.body.classList.contains(`mobile-pose-settings-open`)) {
            const panel = document.getElementById(`pose-settings-panel`);
            if (panel) {
              const focusable = Array.from(panel.querySelectorAll(`button:not(:disabled), input:not(:disabled), select:not(:disabled)`));
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (first && last && e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
              } else if (first && last && !e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
              }
            }
          }
          if (e.key === `Escape`) {
            window.closeSuggestionModal();
            if (document.body.classList.contains(`mobile-fitting-settings-open`)) {
              setMobileFittingSettingsOpen(false);
            }
            if (document.body.classList.contains(`mobile-pose-settings-open`)) {
              setMobilePoseSettingsOpen(false);
            }
          }
        });
        syncMobileFittingSettingsMode();
        syncMobilePoseSettingsMode();
        setupMobileSuggestionButton();
        bindWebcamLookSwipe();
        document.addEventListener(`visibilitychange`, function () {
          if (document.hidden) {
            stop3DLoop();
            stopWebcamLoop();
            if (usingLiveCam || webcamStream) stopLiveCamera();
            else cameraRequestToken++;
            if (arCameraStream || arCameraStarting) stopArCamera(`Camera stopped while the app was in the background.`);
            else arCameraRequestToken++;
            return;
          }
          if (appState.activeTab === `webcam`) startWebcamLoop();
          else if (appState.activeTab === `fitting`) start3DLoop();
        });
        window.addEventListener(`pagehide`, function () {
          stop3DLoop();
          stopWebcamLoop();
          stopLiveCamera();
          stopArCamera();
        });

        applyTheme();
        refreshMannequinControls();
        init3DViewport();
        refreshAllViews();
        refreshWebcamUi();
        refreshWebcamLookControl();
        refreshWebcamSourceUi(false);
        refreshSnapshotControls();
        syncArInputs();
        if (window.matchMedia(`(max-width: 640px)`).matches) {
          document.body.classList.add(`show-home`);
          window.switchTab(`home`, false);
        } else {
          document.body.classList.remove(`show-home`);
          window.switchTab(appState.activeTab, false);
        }

        const fitBtn = document.getElementById(`fit-map-toggle`);
        if (fitBtn && appState.fitMapEnabled) {
          fitBtn.setAttribute(`aria-pressed`, `true`);
          fitBtn.classList.add(`active`);
          const sp = fitBtn.querySelector(`span`);
          if (sp) sp.textContent = `Fit Map: On`;
        }

        const wireBtn = document.getElementById(`wireframe-toggle`);
        if (wireBtn && appState.wireframeEnabled) {
          wireBtn.setAttribute(`aria-pressed`, `true`);
          wireBtn.classList.add(`active`);
        }

        const distSel = document.getElementById(`distort-strength-select`);
        if (distSel) distSel.value = appState.distortStrength;

        if (typeof lucide !== `undefined`) lucide.createIcons();

      }

      if (document.readyState === `loading`) {
        document.addEventListener(`DOMContentLoaded`, bootstrap);
      } else {
        bootstrap();
      }
    })();