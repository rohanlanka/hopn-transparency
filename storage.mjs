export async function makeStore(env = process.env) {
  const key = env.HOPN_STORAGE_KEY || 'hopn:step-one:v1:' + (env.VERCEL_ENV || 'local');
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (url && token) {
    async function command(args) {
      const response = await fetch(url, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(args), signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) throw new Error('Storage request failed');
      const data = await response.json();
      if (data.error) throw new Error('Storage command failed');
      return data.result;
    }
    return {
      read: () => command(['GET', key]),
      swap: async (old, next) => Boolean(await command(['EVAL',
        "local old=redis.call('GET',KEYS[1]); if (not old and ARGV[1]=='') or old==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2]); return 1 end return 0",
        '1', key, old ?? '', next]))
    };
  }
  if (env.VERCEL || url || token) throw new Error('Persistent storage is not configured');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(env.HOPN_DB_PATH || 'hopn.sqlite');
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
  const read = db.prepare('SELECT body FROM state WHERE id=1');
  const insert = db.prepare('INSERT OR IGNORE INTO state VALUES (1, ?)');
  const update = db.prepare('UPDATE state SET body=? WHERE id=1 AND body=?');
  return {
    read: () => read.get()?.body ?? null,
    swap: (old, next) => Boolean((old === null ? insert.run(next) : update.run(next, old)).changes),
    close: () => db.close()
  };
}
