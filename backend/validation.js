'use strict';

const BODY_RANGES = {
  height: [150, 198],
  weight: [45, 120],
  torsoLength: [42, 62],
  shoulderWidth: [36, 54],
  waistGirth: [58, 112],
  hipWidth: [78, 124]
};

const GARMENT_TYPES = {
  top: ['blazer', 'shirt', 'knit', 'tee'],
  bottom: ['wide', 'tapered', 'straight', 'skirt'],
  shoes: ['loafer', 'trainer', 'boot', 'court']
};
const CUTS = ['slim', 'tailored', 'relaxed', 'oversized'];
const GARMENT_SIZES = ['auto', 'S', 'M', 'L', 'XL'];
const FORMALITIES = ['casual', 'smart-casual', 'formal', 'active'];
const SUGGESTION_CATEGORIES = [
  '3D Room',
  'Garment Upload & AI Scorecard',
  'Webcam Filter Studio',
  'Accessibility & Layout',
  'Pose Coach',
  'Mobile AR Pose Coach'
];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  return isRecord(value) &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
    Object.keys(value).every((key) => keys.includes(key));
}

function isFiniteInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function validateGarment(garment, category) {
  const keys = ['id', 'name', 'hex', 'cut', 'formality', 'styleType'];
  return hasExactKeys(garment, keys) &&
    typeof garment.id === 'string' &&
    /^[a-z0-9-]{1,64}$/i.test(garment.id) &&
    typeof garment.name === 'string' &&
    garment.name.trim().length > 0 &&
    garment.name.length <= 80 &&
    typeof garment.hex === 'string' &&
    /^#[0-9a-f]{6}$/i.test(garment.hex) &&
    CUTS.includes(garment.cut) &&
    FORMALITIES.includes(garment.formality) &&
    GARMENT_TYPES[category].includes(garment.styleType);
}

function validateAppState(state) {
  const keys = [
    'theme',
    'activeTab',
    'body',
    'activeCategory',
    'outfit',
    'sizeSystem',
    'fitMapEnabled',
    'wireframeEnabled',
    'webcamFilters',
    'distortStrength',
    'arState'
  ];
  // Later additions are optional so settings saved by older versions still load.
  const optionalKeys = ['sizes', 'mannequin'];
  const stateKeys = isRecord(state)
    ? keys.concat(optionalKeys.filter((key) => Object.prototype.hasOwnProperty.call(state, key)))
    : keys;
  if (!hasExactKeys(state, stateKeys)) return 'App settings have an unexpected shape.';
  if (state.mannequin !== undefined && (
    !hasExactKeys(state.mannequin, ['bodyType', 'skinTone', 'hair']) ||
    !['female', 'neutral', 'male'].includes(state.mannequin.bodyType) ||
    !Number.isInteger(state.mannequin.skinTone) || state.mannequin.skinTone < 0 || state.mannequin.skinTone > 7 ||
    !['bob', 'short', 'ponytail', 'none'].includes(state.mannequin.hair)
  )) {
    return 'Mannequin settings are invalid.';
  }
  if (state.sizes !== undefined && (
    !hasExactKeys(state.sizes, ['top', 'bottom', 'shoes']) ||
    Object.values(state.sizes).some((size) => !GARMENT_SIZES.includes(size))
  )) {
    return 'Garment sizes are invalid.';
  }
  if (!['light', 'dark'].includes(state.theme)) return 'Theme is invalid.';
  if (!['fitting', 'webcam', 'ar-coach'].includes(state.activeTab)) return 'Active studio is invalid.';
  if (!['top', 'bottom', 'shoes'].includes(state.activeCategory)) return 'Active outfit category is invalid.';
  if (!['uk', 'us', 'eu', 'international'].includes(state.sizeSystem)) return 'Sizing system is invalid.';
  if (typeof state.fitMapEnabled !== 'boolean' || typeof state.wireframeEnabled !== 'boolean') {
    return 'Display settings must be boolean values.';
  }

  const bodyKeys = Object.keys(BODY_RANGES);
  if (!hasExactKeys(state.body, bodyKeys)) return 'Body measurements are invalid.';
  for (const [key, [min, max]] of Object.entries(BODY_RANGES)) {
    if (!Number.isInteger(state.body[key]) || !isFiniteInRange(state.body[key], min, max)) {
      return `Body measurement "${key}" is out of range.`;
    }
  }

  const outfitKeys = ['top', 'bottom', 'shoes'];
  if (!hasExactKeys(state.outfit, outfitKeys)) return 'Outfit settings are invalid.';
  for (const category of outfitKeys) {
    // null = nothing worn in that slot
    if (state.outfit[category] !== null && !validateGarment(state.outfit[category], category)) {
      return `Outfit item "${category}" is invalid.`;
    }
  }

  const filterKeys = ['hearts', 'distort', 'glow', 'vintage', 'dog'];
  if (!hasExactKeys(state.webcamFilters, filterKeys) ||
      filterKeys.some((key) => typeof state.webcamFilters[key] !== 'boolean')) {
    return 'Webcam filter settings are invalid.';
  }
  if (!['gentle', 'playful', 'mirror'].includes(state.distortStrength)) {
    return 'Distortion strength is invalid.';
  }

  const arKeys = ['presetId', 'tiltAngle', 'distance', 'stanceOffset'];
  if (!hasExactKeys(state.arState, arKeys) ||
      !['wide-leg', 'blazer', 'full-look'].includes(state.arState.presetId) ||
      !Number.isInteger(state.arState.tiltAngle) ||
      !isFiniteInRange(state.arState.tiltAngle, -20, 15) ||
      !isFiniteInRange(state.arState.distance, 1.4, 2.8) ||
      !Number.isInteger(state.arState.stanceOffset) ||
      !isFiniteInRange(state.arState.stanceOffset, -18, 18)) {
    return 'AR coach settings are invalid.';
  }

  return null;
}

function validateSuggestion(value) {
  if (!isRecord(value) ||
      !['category', 'title', 'details'].every((key) => Object.prototype.hasOwnProperty.call(value, key)) ||
      Object.keys(value).some((key) => !['category', 'title', 'details'].includes(key))) {
    return { error: 'Suggestion must include category, title, and details.' };
  }

  if (typeof value.category !== 'string' || !SUGGESTION_CATEGORIES.includes(value.category)) {
    return { error: 'Suggestion category is invalid.' };
  }

  const title = typeof value.title === 'string' ? value.title.trim() : '';
  const details = typeof value.details === 'string' ? value.details.trim() : '';
  if (title.length < 3 || title.length > 120) {
    return { error: 'Suggestion title must be between 3 and 120 characters.' };
  }
  if (details.length < 8 || details.length > 2000) {
    return { error: 'Suggestion details must be between 8 and 2000 characters.' };
  }

  return { suggestion: { category: value.category, title, details } };
}

module.exports = { validateAppState, validateSuggestion };
