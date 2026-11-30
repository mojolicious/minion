import store from '../store.js';

export async function getData(path, params = {}, signal = null) {
  const res = await fetch(`${apiURL(path)}?${toParams(params)}`, {signal});
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

export async function sendData(method, path, params) {
  const res = await fetch(apiURL(path), {method, body: toParams({...params, csrf_token: store.config.csrfToken})});
  return res.json();
}

function apiURL(path) {
  return `${store.config.base.replace(/\/$/, '')}/api/${path}`;
}

// Repeated names for arrays (id=1&id=2)
function toParams(params) {
  const search = new URLSearchParams();
  for (const [name, values] of Object.entries(params)) {
    for (const value of [values].flat()) search.append(name, value);
  }
  return search;
}
