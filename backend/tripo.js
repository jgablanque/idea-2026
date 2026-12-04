'use strict';

const API_BASE_URL = 'https://openapi.tripo3d.ai/v3';
const ALLOWED_VIEWS = ['front', 'left', 'back', 'right'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 15 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function validateViews(views) {
  if (!views || typeof views !== 'object' || Array.isArray(views)) {
    return { error: 'Add a front image and at least one other garment view.' };
  }

  const viewNames = Object.keys(views);
  if (
    viewNames.some((view) => !ALLOWED_VIEWS.includes(view)) ||
    !viewNames.includes('front') ||
    viewNames.length < 2
  ) {
    return { error: 'A front image and at least one left, back, or right image are required.' };
  }

  const images = [];
  let totalBytes = 0;
  for (const view of ALLOWED_VIEWS) {
    if (!Object.prototype.hasOwnProperty.call(views, view)) continue;
    const match = typeof views[view] === 'string'
      ? /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(views[view])
      : null;
    if (!match || match[2].length % 4 !== 0) {
      return { error: `The ${view} view must be a PNG or JPEG image.` };
    }

    const buffer = Buffer.from(match[2], 'base64');
    const isPng = match[1] === 'image/png' && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
    const isJpeg = match[1] === 'image/jpeg' &&
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
    if (!isPng && !isJpeg) {
      return { error: `The ${view} view does not match its PNG or JPEG format.` };
    }
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return { error: 'Each image must be smaller than 5 MB.' };
    }

    totalBytes += buffer.length;
    if (totalBytes > MAX_TOTAL_IMAGE_BYTES) {
      return { error: 'The combined image size must be 15 MB or less.' };
    }
    images.push({
      view,
      buffer,
      mimeType: match[1],
      extension: isPng ? 'png' : 'jpg'
    });
  }

  return { images };
}

function createTripoClient({ apiKey, fetchImpl = globalThis.fetch } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new Error('TRIPO_API_KEY is required to use Tripo3D.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('This Node.js runtime must provide the built-in fetch API.');
  }

  async function request(path, options = {}) {
    let response;
    let payload;
    try {
      response = await fetchImpl(`${API_BASE_URL}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(options.headers || {})
        },
        signal: AbortSignal.timeout(60000)
      });
      payload = await response.json();
    } catch (error) {
      throw new Error('Could not communicate with the Tripo3D API.', { cause: error });
    }

    if (!response.ok || !payload || payload.code !== 0 || !payload.data) {
      const message = payload && typeof payload.message === 'string'
        ? payload.message
        : `Tripo3D request failed (${response.status}).`;
      throw new Error(message);
    }
    return payload.data;
  }

  return {
    async createModelTask(images) {
      const tokens = {};
      for (const image of images) {
        const formData = new FormData();
        formData.append(
          'file',
          new Blob([image.buffer], { type: image.mimeType }),
          `${image.view}.${image.extension}`
        );
        const upload = await request('/files', { method: 'POST', body: formData });
        if (typeof upload.file_token !== 'string' || !upload.file_token) {
          throw new Error(`Tripo3D did not return a file token for the ${image.view} image.`);
        }
        tokens[image.view] = upload.file_token;
      }

      const task = await request('/generation/multiview-to-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputs: images.map((image) => ({ [image.view]: tokens[image.view] })),
          model: 'v3.1-20260211',
          texture: true,
          pbr: true,
          texture_quality: 'standard',
          geometry_quality: 'standard',
          auto_size: true
        })
      });
      if (typeof task.task_id !== 'string' || !task.task_id) {
        throw new Error('Tripo3D did not return a model generation task ID.');
      }
      return task.task_id;
    },

    getTask(taskId) {
      return request(`/tasks/${encodeURIComponent(taskId)}`);
    }
  };
}

module.exports = { createTripoClient, validateViews };
