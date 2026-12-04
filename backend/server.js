'use strict';

const path = require('node:path');
const express = require('express');
const { createDatabase } = require('./database');
const { validateAppState, validateSuggestion } = require('./validation');

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const DEFAULT_DATABASE_PATH = path.join(__dirname, '..', 'data', 'beyou.sqlite');

function createApp(options = {}) {
  const database = options.database || createDatabase(options.databasePath || DEFAULT_DATABASE_PATH);
  const app = express();
  app.disable('x-powered-by');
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
