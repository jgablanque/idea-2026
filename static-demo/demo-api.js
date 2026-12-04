'use strict';

(function () {
  window.reportBackendError = function reportBackendError() {};
  window.clearBackendError = function clearBackendError() {};
  window.beYouApi = {
    async getAppState() {
      return null;
    },
    async setAppState() {},
    async addSuggestion() {
      throw new Error('Suggestions are not available in this static demo.');
    }
  };
})();
