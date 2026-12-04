'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const sizing = require('../frontend/sizing');

const PRESETS = {
  petite: { height: 158, weight: 53, torsoLength: 45, shoulderWidth: 38, waistGirth: 65, hipWidth: 88 },
  balanced: { height: 174, weight: 68, torsoLength: 51, shoulderWidth: 44, waistGirth: 74, hipWidth: 96 },
  athletic: { height: 179, weight: 76, torsoLength: 53, shoulderWidth: 49, waistGirth: 78, hipWidth: 98 },
  tall: { height: 190, weight: 89, torsoLength: 57, shoulderWidth: 51, waistGirth: 88, hipWidth: 106 }
};
const GARMENTS = {
  top: ['slim', 'tailored', 'relaxed', 'oversized'].map((cut) => ({ id: `top-${cut}`, cut, styleType: 'shirt' })),
  bottom: ['slim', 'tailored', 'relaxed', 'oversized'].map((cut) => ({ id: `bot-${cut}`, cut, styleType: 'straight' }))
    .concat({ id: 'bot-skirt', cut: 'relaxed', styleType: 'skirt' })
};

test('the recommended size never has a tight area unless the body is above the chart', () => {
  for (const body of Object.values(PRESETS)) {
    for (const [category, garments] of Object.entries(GARMENTS)) {
      for (const garment of garments) {
        const rec = sizing.recommendSize(body, category, garment);
        const tight = sizing.fitGarment(body, category, garment, rec.size)
          .filter((zone) => !zone.isLength && zone.tier === 'tight');
        if (!rec.aboveRange) assert.deepEqual(tight, [], `${category} ${garment.cut} ${rec.size}`);
      }
    }
  }
});

test('the default mannequin is a size M and a much larger body is flagged above the chart', () => {
  const tailoredTop = { id: 'top-blazer', cut: 'tailored', styleType: 'blazer' };
  assert.equal(sizing.recommendSize(PRESETS.balanced, 'top', tailoredTop).size, 'M');
  assert.equal(sizing.recommendSize(PRESETS.petite, 'top', tailoredTop).size, 'S');

  const large = { ...PRESETS.tall, shoulderWidth: 54, waistGirth: 112, hipWidth: 124, weight: 120 };
  const rec = sizing.recommendSize(large, 'bottom', { id: 'x', cut: 'tailored', styleType: 'straight' });
  assert.equal(rec.aboveRange, true);
  assert.equal(rec.size, 'XL');
});

test('skirts are not judged on leg length and shoes are not sized', () => {
  const skirt = sizing.fitGarment(PRESETS.balanced, 'bottom', GARMENTS.bottom.at(-1), 'M');
  assert.ok(skirt.every((zone) => zone.key !== 'inseam'));
  assert.equal(sizing.recommendSize(PRESETS.balanced, 'shoes', { id: 's', cut: 'slim', styleType: 'loafer' }), null);
});

test('size down/up previews report how the fit changes', () => {
  const top = { id: 'top-slim', cut: 'slim', styleType: 'shirt' };
  const down = sizing.neighbourChange(PRESETS.balanced, 'top', top, 'M', -1);
  assert.equal(down.size, 'S');
  assert.ok(down.changes.some((change) => change.tier === 'tight'));
  assert.equal(sizing.neighbourChange(PRESETS.balanced, 'top', top, 'S', -1), null);
});

test('brand charts are validated and change the recommendation', (t) => {
  t.after(() => sizing.clearBrandChart('bottom'));
  const garment = { id: 'bot-tailored', cut: 'tailored', styleType: 'straight' };
  assert.equal(sizing.recommendSize(PRESETS.balanced, 'bottom', garment).size, 'M');

  // A brand that runs small: every size is cut 8 cm narrower.
  const sizes = {};
  for (const [size, waist, hips] of [['S', 60, 82], ['M', 66, 88], ['L', 74, 96], ['XL', 82, 104]]) {
    sizes[size] = { waist, hips };
  }
  const result = sizing.validateBrandChart({ name: 'Small Co', category: 'bottom', sizes });
  assert.equal(result.error, undefined);
  sizing.setBrandChart(result.chart);
  assert.equal(sizing.recommendSize(PRESETS.balanced, 'bottom', garment).size, 'L');

  assert.match(sizing.validateBrandChart({ category: 'shoes', sizes }).error, /category/);
  assert.match(sizing.validateBrandChart({ category: 'bottom', sizes: { S: sizes.S } }).error, /S, M, L and XL/);
  assert.match(sizing.validateBrandChart({ category: 'bottom', sizes: { ...sizes, M: { waist: 66 } } }).error, /needs/);
  assert.match(sizing.validateBrandChart({ category: 'bottom', sizes: { ...sizes, M: { waist: 'x', hips: 88 } } }).error, /centimetres/);
  assert.match(sizing.validateBrandChart({ category: 'top', sizes }).error, /may only contain/);
});
