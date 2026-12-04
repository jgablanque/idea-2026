'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createApp } = require('../backend/server');

const defaultState = {
  theme: 'light',
  activeTab: 'fitting',
  body: {
    height: 174,
    weight: 68,
    torsoLength: 51,
    shoulderWidth: 44,
    waistGirth: 74,
    hipWidth: 96
  },
  activeCategory: 'top',
  outfit: {
    top: {
      id: 'top-blazer',
      name: 'Structured Wool Blazer',
      hex: '#2f3e4e',
      cut: 'tailored',
      formality: 'smart-casual',
      styleType: 'blazer'
    },
    bottom: {
      id: 'bot-wide',
      name: 'Wide-Leg Pleated Trousers',
      hex: '#383a3f',
      cut: 'oversized',
      formality: 'smart-casual',
      styleType: 'wide'
    },
    shoes: {
      id: 'shoe-loafers',
      name: 'Suede Penny Loafers',
      hex: '#5c4033',
      cut: 'tailored',
      formality: 'smart-casual',
      styleType: 'loafer'
    }
  },
  sizeSystem: 'uk',
  fitMapEnabled: false,
  wireframeEnabled: false,
  webcamFilters: { hearts: false, distort: false, glow: false, vintage: false },
  distortStrength: 'playful',
  arState: { presetId: 'wide-leg', tiltAngle: -15, distance: 2.1, stanceOffset: 0 }
};

async function startTestServer(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'beyou-test-'));
  const app = createApp({ databasePath: path.join(directory, 'test.sqlite') });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    app.locals.database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

test('settings persist in SQLite and invalid settings are rejected', async (t) => {
  const baseUrl = await startTestServer(t);
  const initialResponse = await fetch(`${baseUrl}/api/state`);
  assert.equal(initialResponse.status, 200);
  assert.equal(await initialResponse.json(), null);

  const saveResponse = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(defaultState)
  });
  assert.equal(saveResponse.status, 204);

  const loadResponse = await fetch(`${baseUrl}/api/state`);
  assert.deepEqual(await loadResponse.json(), defaultState);

  const invalidState = {
    ...defaultState,
    body: { ...defaultState.body, height: 250 }
  };
  const invalidResponse = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invalidState)
  });
  assert.equal(invalidResponse.status, 400);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/state`)).json(), defaultState);
});

test('suggestions are validated and persisted', async (t) => {
  const baseUrl = await startTestServer(t);
  const categories = [
    '3D Room',
    'Garment Upload & AI Scorecard',
    'Webcam Filter Studio',
    'Accessibility & Layout',
    'Pose Coach'
  ];
  const savedSuggestions = [];
  for (const [index, category] of categories.entries()) {
    const suggestion = {
      category,
      title: `Suggestion ${index + 1}`,
      details: 'Let users preview more material textures.'
    };
    const saveResponse = await fetch(`${baseUrl}/api/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(suggestion)
    });
    assert.equal(saveResponse.status, 201);
    const saved = await saveResponse.json();
    assert.equal(saved.id, index + 1);
    assert.deepEqual(
      { category: saved.category, title: saved.title, details: saved.details },
      suggestion
    );
    assert.equal(typeof saved.createdAt, 'string');
    savedSuggestions.push(saved);
  }

  const listResponse = await fetch(`${baseUrl}/api/suggestions`);
  assert.deepEqual(await listResponse.json(), savedSuggestions);

  const invalidResponse = await fetch(`${baseUrl}/api/suggestions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'Unknown',
      title: 'Invalid category',
      details: 'This category is not supported.'
    })
  });
  assert.equal(invalidResponse.status, 400);
});

test('server delivers the frontend from the project root URL', async (t) => {
  const baseUrl = await startTestServer(t);
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /BeYou — Virtual Fitting Room/);
});
