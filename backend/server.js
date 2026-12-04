'use strict';

const path = require('node:path');
const express = require('express');
const { createDatabase } = require('./database');
const { validateAppState, validateSuggestion } = require('./validation');
const { createTripoClient, validateViews } = require('./tripo');

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const DEFAULT_DATABASE_PATH = path.join(__dirname, '..', 'data', 'beyou.sqlite');

function createApp(options = {}) {
  const database = options.database || createDatabase(options.databasePath || DEFAULT_DATABASE_PATH);
  const tripoApiKey = options.tripoApiKey || process.env.TRIPO_API_KEY;
  let tripoClient = null;
  if (Object.prototype.hasOwnProperty.call(options, 'tripoClient')) {
    tripoClient = options.tripoClient;
  } else if (tripoApiKey) {
    tripoClient = createTripoClient({ apiKey: tripoApiKey, fetchImpl: options.fetchImpl });
  }
  const tripoTasks = new Map();
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/garments/3d-generation', express.json({ limit: '22mb' }));
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/api/state', (request, response) => {
    const row = database.prepare('SELECT state_json FROM app_state WHERE id = 1').get();
    response.json(row ? JSON.parse(row.state_json) : null);
  });

  app.put('/api/state', (request, response) => {
    const validationError = validateAppState(request.body);
    if (validationError) return response.status(400).json({ error: validationError });

    database.prepare(`
      INSERT INTO app_state (id, state_json, updated_at)
      VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        state_json = excluded.state_json,
        updated_at = excluded.updated_at
    `).run(JSON.stringify(request.body), new Date().toISOString());

    return response.status(204).end();
  });

  app.get('/api/suggestions', (request, response) => {
    const suggestions = database.prepare(`
      SELECT id, category, title, details, created_at AS createdAt
      FROM suggestions
      ORDER BY id ASC
    `).all();
    response.json(suggestions);
  });

  app.post('/api/suggestions', (request, response) => {
    const result = validateSuggestion(request.body);
    if (result.error) return response.status(400).json({ error: result.error });

    const createdAt = new Date().toISOString();
    const insert = database.prepare(`
      INSERT INTO suggestions (category, title, details, created_at)
      VALUES (?, ?, ?, ?)
    `).run(result.suggestion.category, result.suggestion.title, result.suggestion.details, createdAt);

    return response.status(201).json({
      id: Number(insert.lastInsertRowid),
      ...result.suggestion,
      createdAt
    });
  });

  app.post('/api/garments/3d-generation', async (request, response) => {
    if (!tripoClient) {
      return response.status(503).json({
        error: 'AI garment generation is not configured. Set TRIPO_API_KEY on the backend and restart BeYou.'
      });
    }

    const validation = validateViews(request.body && request.body.views);
    if (validation.error) return response.status(400).json({ error: validation.error });

    try {
      const taskId = await tripoClient.createModelTask(validation.images);
      if (tripoTasks.size >= 100) {
        const oldestTaskId = tripoTasks.keys().next().value;
        if (oldestTaskId) tripoTasks.delete(oldestTaskId);
      }
      tripoTasks.set(taskId, Date.now());
      return response.status(202).json({ taskId });
    } catch (error) {
      console.error('Unable to create a Tripo3D garment task:', error);
      return response.status(502).json({
        error: error instanceof Error ? error.message : 'Tripo3D could not start the generation task.'
      });
    }
  });

  app.get('/api/garments/3d-generation/:taskId', async (request, response) => {
    if (!tripoClient) {
      return response.status(503).json({
        error: 'AI garment generation is not configured. Set TRIPO_API_KEY on the backend and restart BeYou.'
      });
    }

    const taskId = request.params.taskId;
    if (!/^[A-Za-z0-9-]{1,128}$/.test(taskId) || !tripoTasks.has(taskId)) {
      return response.status(404).json({ error: 'This generation task was not found in this BeYou session.' });
    }

    try {
      const task = await tripoClient.getTask(taskId);
      const result = {
        taskId,
        status: task.status,
        progress: Number.isFinite(task.progress) ? task.progress : 0
      };
      if (task.status === 'success') {
        const modelUrl = task.output && task.output.model_url;
        if (typeof modelUrl !== 'string' || !isTripoAssetUrl(modelUrl)) {
          return response.status(502).json({ error: 'Tripo3D completed without a supported 3D model file.' });
        }
        result.modelUrl = modelUrl;
        result.previewUrl = task.output.rendered_image_url;
        result.costAmount = task.cost_amount;
        result.filesExpireAt = task.files_expire_at;
      } else if (['failed', 'cancelled', 'banned', 'expired'].includes(task.status)) {
        result.error = task.error_message || 'Tripo3D could not generate a 3D model from these images.';
      }
      return response.json(result);
    } catch (error) {
      console.error('Unable to check a Tripo3D garment task:', error);
      return response.status(502).json({
        error: error instanceof Error ? error.message : 'Tripo3D task status is unavailable.'
      });
    }
  });

  app.use('/api', (request, response) => {
    response.status(404).json({ error: 'API route not found.' });
  });

  app.use(express.static(FRONTEND_DIR));

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.type === 'entity.too.large') {
      return response.status(413).json({ error: 'Request body is too large.' });
    }
    if (error instanceof SyntaxError && error.status === 400 && Object.prototype.hasOwnProperty.call(error, 'body')) {
      return response.status(400).json({ error: 'Request body must be valid JSON.' });
    }

    console.error('Unhandled request error:', error);
    return response.status(500).json({ error: 'Internal server error.' });
  });

  app.locals.database = database;
  return app;
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  const databasePath = process.env.DATABASE_PATH || DEFAULT_DATABASE_PATH;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const app = createApp({ databasePath });
  const server = app.listen(port, host, () => {
    console.log(`BeYou server running at http://${host}:${port}`);
  });
  const shutdown = () => {
    server.close(() => {
      app.locals.database.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

module.exports = { createApp };

function isTripoAssetUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname === 'tripo3d.ai' || url.hostname.endsWith('.tripo3d.ai'));
  } catch {
    return false;
  }
}
