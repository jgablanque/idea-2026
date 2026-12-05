'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createApp } = require('../backend/server');
const { createTripoClient, validateViews } = require('../backend/tripo');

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
  webcamFilters: { hearts: false, distort: false, glow: false, vintage: false, dog: false },
  distortStrength: 'playful',
  arState: { presetId: 'wide-leg', tiltAngle: -15, distance: 2.1, stanceOffset: 0 }
};

async function startTestServer(t, appOptions = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'beyou-test-'));
  const app = createApp({ ...appOptions, databasePath: path.join(directory, 'test.sqlite') });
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

test('Dog webcam filter settings persist and require boolean values', async (t) => {
  const baseUrl = await startTestServer(t);
  const put = (state) => fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state)
  });
  const dogEnabled = {
    ...defaultState,
    webcamFilters: { ...defaultState.webcamFilters, dog: true }
  };

  assert.equal((await put(dogEnabled)).status, 204);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/state`)).json(), dogEnabled);

  const invalidDogSetting = {
    ...dogEnabled,
    webcamFilters: { ...dogEnabled.webcamFilters, dog: 'true' }
  };
  assert.equal((await put(invalidDogSetting)).status, 400);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/state`)).json(), dogEnabled);
});

test('chosen garment sizes persist and invalid sizes are rejected', async (t) => {
  const baseUrl = await startTestServer(t);
  const put = (state) => fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state)
  });

  const withSizes = { ...defaultState, sizes: { top: 'L', bottom: 'auto', shoes: 'auto' } };
  assert.equal((await put(withSizes)).status, 204);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/state`)).json(), withSizes);

  assert.equal((await put({ ...defaultState, sizes: { top: 'XXL', bottom: 'auto', shoes: 'auto' } })).status, 400);
  assert.equal((await put({ ...defaultState, sizes: { top: 'M' } })).status, 400);
});

test('outfit slots can be empty and mannequin settings persist', async (t) => {
  const baseUrl = await startTestServer(t);
  const put = (state) => fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state)
  });

  const undressed = {
    ...defaultState,
    outfit: { top: null, bottom: defaultState.outfit.bottom, shoes: null },
    mannequin: { bodyType: 'neutral', skinTone: 5, hair: 'none' }
  };
  assert.equal((await put(undressed)).status, 204);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/state`)).json(), undressed);

  // Settings saved before these options existed (no `mannequin`, every slot filled) still load.
  assert.equal((await put(defaultState)).status, 204);

  assert.equal((await put({ ...defaultState, outfit: { top: null, bottom: null } })).status, 400);
  assert.equal((await put({ ...defaultState, outfit: { ...defaultState.outfit, top: 'blazer' } })).status, 400);
  assert.equal((await put({ ...undressed, mannequin: { bodyType: 'other', skinTone: 5, hair: 'none' } })).status, 400);
  assert.equal((await put({ ...undressed, mannequin: { bodyType: 'male', skinTone: 8, hair: 'none' } })).status, 400);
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

test('frontend application script has valid JavaScript syntax', () => {
  const appScript = path.join(__dirname, '..', 'frontend', 'app.js');
  const result = spawnSync(process.execPath, ['--check', appScript], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('AI garment generation requires an explicit backend provider configuration', async (t) => {
  const baseUrl = await startTestServer(t, { tripoClient: null });
  const response = await fetch(`${baseUrl}/api/garments/3d-generation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ views: {} })
  });

  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /TRIPO_API_KEY/);
});

test('AI garment generation validates multiview input and returns a rotatable model task', async (t) => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  let receivedImages = [];
  const tripoClient = {
    async createModelTask(images) {
      receivedImages = images;
      return 'task-123';
    },
    async getTask(taskId) {
      assert.equal(taskId, 'task-123');
      return {
        status: 'success',
        progress: 100,
        output: {
          model_url: 'https://cdn.tripo3d.ai/output/model.glb',
          rendered_image_url: 'https://cdn.tripo3d.ai/output/preview.png'
        },
        cost_amount: '0.30',
        files_expire_at: '2026-12-12T00:00:00Z'
      };
    }
  };
  const baseUrl = await startTestServer(t, { tripoClient });
  const invalidResponse = await fetch(`${baseUrl}/api/garments/3d-generation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ views: { front: png } })
  });
  assert.equal(invalidResponse.status, 400);
  assert.match((await invalidResponse.json()).error, /at least one/);

  const createResponse = await fetch(`${baseUrl}/api/garments/3d-generation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ views: { front: png, back: png } })
  });
  assert.equal(createResponse.status, 202);
  assert.deepEqual(await createResponse.json(), { taskId: 'task-123' });
  assert.deepEqual(receivedImages.map((image) => image.view), ['front', 'back']);

  const resultResponse = await fetch(`${baseUrl}/api/garments/3d-generation/task-123`);
  assert.equal(resultResponse.status, 200);
  assert.deepEqual(await resultResponse.json(), {
    taskId: 'task-123',
    status: 'success',
    progress: 100,
    modelUrl: 'https://cdn.tripo3d.ai/output/model.glb',
    previewUrl: 'https://cdn.tripo3d.ai/output/preview.png',
    costAmount: '0.30',
    filesExpireAt: '2026-12-12T00:00:00Z'
  });
});

test('Tripo client uploads each image and submits ordered multiview task inputs', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const validation = validateViews({ front: png, back: png });
  assert.equal(validation.error, undefined);
  const requests = [];
  const client = createTripoClient({
    apiKey: 'test-key',
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      if (url.endsWith('/files')) {
        assert.ok(options.body instanceof FormData);
        const file = options.body.get('file');
        assert.match(file.name, /^(front|back)\.png$/);
        return Response.json({ code: 0, data: { file_token: `file-${requests.length}` } });
      }
      if (url.endsWith('/generation/multiview-to-model')) {
        return Response.json({ code: 0, data: { task_id: 'task-456' } });
      }
      return Response.json({ code: 0, data: { task_id: 'task-456', status: 'running' } });
    }
  });

  assert.equal(await client.createModelTask(validation.images), 'task-456');
  const generationRequest = requests[2];
  assert.equal(generationRequest.options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(generationRequest.options.body).inputs, [
    { front: 'file-1' },
    { back: 'file-2' }
  ]);
  assert.deepEqual(await client.getTask('task-456'), { task_id: 'task-456', status: 'running' });
  assert.match(requests[3].url, /\/v3\/tasks\/task-456$/);
});
