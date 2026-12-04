'use strict';

(function () {
  function reportBackendError() {
    const warning = document.getElementById('storage-warning');
    const alreadyVisible = warning && !warning.hidden;
    if (warning) {
      warning.textContent = 'The BeYou server could not save your changes. Check that the backend is running and try again.';
      warning.hidden = false;
    }
    if (!alreadyVisible) console.warn('BeYou backend is unavailable; changes may not be saved.');
  }

  function clearBackendError() {
    const warning = document.getElementById('storage-warning');
    if (warning) {
      warning.textContent = '';
      warning.hidden = true;
    }
  }

  async function requestJson(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await fetch(url, { ...options, headers });
    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error('The server returned an invalid response.');
      }
    }
    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : `Request failed (${response.status}).`);
    }
    return payload;
  }

  window.reportBackendError = reportBackendError;
  window.clearBackendError = clearBackendError;
  window.beYouApi = {
    async getAppState() {
      const [state, suggestions] = await Promise.all([
        requestJson('/api/state'),
        requestJson('/api/suggestions')
      ]);
      clearBackendError();
      return { ...(state || {}), suggestions };
    },
    async setAppState(state) {
      const settings = { ...state };
      delete settings.suggestions;
      if (settings.activeTab === 'home') settings.activeTab = 'fitting';
      await requestJson('/api/state', {
        method: 'PUT',
        body: JSON.stringify(settings)
      });
      clearBackendError();
    },
    async addSuggestion(suggestion) {
      const saved = await requestJson('/api/suggestions', {
        method: 'POST',
        body: JSON.stringify(suggestion)
      });
      clearBackendError();
      return saved;
    }
  };
})();
