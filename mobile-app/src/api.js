const API_BASE = '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let msg = 'Không thể kết nối máy chủ';
    try {
      const err = await res.json();
      msg = err.detail || msg;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getState: () => request('/api/state'),
  predict: (payload = null) =>
    request('/predict', {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    }),
  setMode: (mode) =>
    request('/api/control/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),
  waterControl: (action, duration_seconds = 25) =>
    request('/api/control/water', {
      method: 'POST',
      body: JSON.stringify({ action, duration_seconds }),
    }),
  triggerAiWatering: () =>
    request('/api/control/auto-trigger', {
      method: 'POST',
    }),
  refillTank: () =>
    request('/api/control/refill-tank', {
      method: 'POST',
    }),
  updateConfig: (config) =>
    request('/api/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  getWateringSessions: (limit = 30) =>
    request(`/api/watering-sessions?limit=${limit}`),
  submitFeedback: (sessionId, payload) =>
    request(`/api/watering-sessions/${sessionId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  retrainAi: () =>
    request('/api/ai/retrain', {
      method: 'POST',
    }),
  getHistory: (range = 'day') => request(`/api/history?range=${range}`),
  getAlerts: () => request('/api/alerts'),
  markAlertsRead: () =>
    request('/api/alerts/read-all', {
      method: 'POST',
    }),
  injectScenario: (scenario) =>
    request('/api/simulator/inject', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),
};
