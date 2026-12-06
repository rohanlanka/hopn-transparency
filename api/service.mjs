import { createApi } from '../backend.mjs';
import { makeStore } from '../storage.mjs';

let api;
export default async function handler(req, res) {
  try {
    api ??= makeStore().then(store => createApi(store));
    return await (await api)(req, res);
  } catch {
    api = undefined;
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Persistent storage is unavailable or has not been configured.' }));
  }
}
