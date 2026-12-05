'use strict';

// Garment sizing: one source of truth for the fit map and the size recommendation.
// Loads in the browser as window.beYouSizing and in Node via require().
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.beYouSizing = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const SIZES = ['S', 'M', 'L', 'XL'];

  // Body measurements (cm) each size is made for. Starting values;
  // importing a brand chart replaces them for one category.
  const STANDARD_CHART = {
    S:  { shoulders: 41, chest: 84,  waist: 68, hips: 90,  inseam: 78 },
    M:  { shoulders: 43, chest: 88,  waist: 74, hips: 96,  inseam: 80 },
    L:  { shoulders: 46, chest: 96,  waist: 82, hips: 104, inseam: 81 },
    XL: { shoulders: 49, chest: 104, waist: 90, hips: 112, inseam: 82 }
  };

  // Ideal room (garment minus body, cm) differs per body area.
  const ZONES = {
    shoulders: { label: 'Shoulders', ideal: [0, 3] },
    chest: { label: 'Chest', ideal: [4, 14] },
    waist: { label: 'Waist', ideal: [2, 12] },
    hips: { label: 'Hips', ideal: [3, 12] },
    inseam: { label: 'Leg length', ideal: [-2, 3], isLength: true }
  };

  const CATEGORY_ZONES = {
    top: ['shoulders', 'chest', 'waist'],
    bottom: ['waist', 'hips', 'inseam']
  };

  // Room each cut is designed to have on top of the body measurement.
  const CUT_EASE = {
    top: {
      slim: { shoulders: 0, chest: 4, waist: 4 },
      tailored: { shoulders: 1, chest: 8, waist: 8 },
      relaxed: { shoulders: 3, chest: 14, waist: 16 },
      oversized: { shoulders: 8, chest: 24, waist: 26 }
    },
    bottom: {
      slim: { waist: 1, hips: 3, inseam: 0 },
      tailored: { waist: 2, hips: 6, inseam: 0 },
      relaxed: { waist: 3, hips: 10, inseam: 1 },
      oversized: { waist: 3, hips: 16, inseam: 2 }
    }
  };

  // Per-garment adjustments on top of the cut, keyed by wardrobe id.
  const GARMENT_OVERRIDES = {
    'top-blazer': { shoulders: 1 },
    'bot-skirt': { hips: 2 }
  };

  // A size still counts as fitting if it keeps all but this much of the designed room.
  const FIT_TOLERANCE = 2;
  const brandCharts = { top: null, bottom: null };

  function bodyMeasures(body) {
    return {
      shoulders: body.shoulderWidth,
      // ponytail: chest estimated from shoulders and weight until a bust/chest input exists (roadmap #3)
      chest: Math.round(88 + (body.shoulderWidth - 44) * 1.4 + (body.weight - 68) * 0.35),
      waist: body.waistGirth,
      hips: body.hipWidth,
      inseam: Math.round(body.height * 0.46 - (body.torsoLength - 51) * 0.5)
    };
  }

  function zonesFor(category, garment) {
    const zones = CATEGORY_ZONES[category] || [];
    return garment && garment.styleType === 'skirt' ? zones.filter((zone) => zone !== 'inseam') : zones;
  }

  function chartValue(category, size, zone) {
    const brand = brandCharts[category];
    return brand && typeof brand.sizes[size][zone] === 'number'
      ? brand.sizes[size][zone]
      : STANDARD_CHART[size][zone];
  }

  function designedEase(category, garment, zone) {
    const cuts = CUT_EASE[category];
    const cut = cuts[garment.cut] || cuts.tailored;
    const override = GARMENT_OVERRIDES[garment.id] || {};
    return cut[zone] + (override[zone] || 0);
  }

  function describeTier(zone, ease) {
    const [low, high] = ZONES[zone].ideal;
    const signed = `${ease > 0 ? '+' : ''}${ease} cm`;
    if (ZONES[zone].isLength) {
      if (ease < low) return { tier: 'tight', label: `Short (${signed})` };
      if (ease > high) return { tier: 'relaxed', label: `Long (${signed})` };
      return { tier: 'ideal', label: `Good length (${signed})` };
    }
    if (ease < 0) return { tier: 'tight', label: `Tight (${signed})` };
    if (ease < low) return { tier: 'snug', label: `Snug (${signed})` };
    if (ease > high) return { tier: 'relaxed', label: `Relaxed (${signed})` };
    return { tier: 'ideal', label: `Ideal (${signed})` };
  }

  function fitGarment(body, category, garment, size) {
    const measures = bodyMeasures(body);
    return zonesFor(category, garment).map((zone) => {
      const garmentCm = chartValue(category, size, zone) + designedEase(category, garment, zone);
      const ease = Math.round(garmentCm - measures[zone]);
      return {
        key: zone,
        name: ZONES[zone].label,
        measure: measures[zone],
        garmentCm,
        ease,
        isLength: Boolean(ZONES[zone].isLength),
        ...describeTier(zone, ease)
      };
    });
  }

  // How far (cm) a size falls short of fitting; 0 or less means it fits. Length is not a size question.
  function sizeDeficit(body, category, garment, size) {
    return Math.max(...fitGarment(body, category, garment, size)
      .filter((zone) => !zone.isLength)
      .map((zone) => Math.max(0, designedEase(category, garment, zone.key) - FIT_TOLERANCE) - zone.ease));
  }

  function recommendSize(body, category, garment) {
    if (zonesFor(category, garment).length === 0) return null;
    const index = SIZES.findIndex((size) => sizeDeficit(body, category, garment, size) <= 0);
    if (index === -1) {
      return { size: SIZES[SIZES.length - 1], aboveRange: true, confidence: 'Above size range' };
    }

    const size = SIZES[index];
    let confidence = 'Good fit';
    if (index > 0 && sizeDeficit(body, category, garment, SIZES[index - 1]) <= FIT_TOLERANCE) {
      confidence = 'Between sizes';
    } else if (fitGarment(body, category, garment, size).every((zone) => zone.tier === 'ideal' || zone.tier === 'relaxed')) {
      confidence = 'High confidence';
    }
    return { size, aboveRange: false, confidence };
  }

  // What changes if the user goes one size down (-1) or up (+1).
  function neighbourChange(body, category, garment, size, direction) {
    const next = SIZES[SIZES.indexOf(size) + direction];
    if (!next) return null;
    const current = fitGarment(body, category, garment, size);
    const changes = fitGarment(body, category, garment, next)
      .filter((zone, i) => zone.tier !== current[i].tier)
      .map((zone) => ({ name: zone.name, label: zone.label, tier: zone.tier }));
    return { size: next, changes };
  }

  // Brand chart JSON: { "name": "Brand", "category": "top" | "bottom",
  //   "sizes": { "S": { "chest": 84, ... }, "M": {...}, "L": {...}, "XL": {...} } }
  // Values are body measurements in cm each size is made for. Leg length (inseam) is optional.
  function validateBrandChart(value) {
    const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    if (!isRecord(value)) return { error: 'The size chart must be a JSON object.' };
    if (!CATEGORY_ZONES[value.category]) return { error: 'The size chart category must be "top" or "bottom".' };
    if (value.name !== undefined && (typeof value.name !== 'string' || value.name.length > 60)) {
      return { error: 'The size chart name must be text of 60 characters or fewer.' };
    }
    if (!isRecord(value.sizes) || Object.keys(value.sizes).sort().join() !== [...SIZES].sort().join()) {
      return { error: 'The size chart must list exactly the sizes S, M, L and XL.' };
    }

    const allowed = CATEGORY_ZONES[value.category];
    const required = allowed.filter((zone) => zone !== 'inseam');
    const sizes = {};
    for (const size of SIZES) {
      const entry = value.sizes[size];
      if (!isRecord(entry) || Object.keys(entry).some((zone) => !allowed.includes(zone))) {
        return { error: `Size ${size} may only contain: ${allowed.join(', ')}.` };
      }
      for (const zone of Object.keys(entry)) {
        if (typeof entry[zone] !== 'number' || !Number.isFinite(entry[zone]) || entry[zone] < 20 || entry[zone] > 250) {
          return { error: `Size ${size} ${zone} must be a number of centimetres between 20 and 250.` };
        }
      }
      if (required.some((zone) => entry[zone] === undefined)) {
        return { error: `Size ${size} needs ${required.join(', ')}.` };
      }
      sizes[size] = { ...entry };
    }
    return { chart: { name: (value.name || 'Brand chart').trim() || 'Brand chart', category: value.category, sizes } };
  }

  function setBrandChart(chart) {
    brandCharts[chart.category] = chart;
  }

  function clearBrandChart(category) {
    if (Object.prototype.hasOwnProperty.call(brandCharts, category)) brandCharts[category] = null;
  }

  function getBrandChart(category) {
    return brandCharts[category] || null;
  }

  return {
    SIZES,
    bodyMeasures,
    fitGarment,
    recommendSize,
    neighbourChange,
    validateBrandChart,
    setBrandChart,
    clearBrandChart,
    getBrandChart
  };
});
