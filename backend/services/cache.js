// Entries are grouped by source so deletion can invalidate every selection.
const entries = new Map();
const pending = new Map();
const ttl = 3600;
const limit = 256;
let redis;

exports.useRedis = client => { redis = client; };

async function read(key) {
  const item = entries.get(key);
  if (item?.expires > Date.now()) return item.value;
  entries.delete(key);
  if (redis?.status === 'ready') {
    try {
      const value = await redis.get(key);
      if (value) return JSON.parse(value);
    } catch { /* The source of truth is still available. */ }
  }
}

async function write(key, value) {
  if (entries.size >= limit) entries.delete(entries.keys().next().value);
  entries.set(key, { value, expires: Date.now() + ttl * 1000 });
  if (redis?.status === 'ready') {
    try { await redis.set(key, JSON.stringify(value), 'EX', ttl); } catch { /* optional cache */ }
  }
}

exports.remember = async (key, load, refresh = false) => {
  if (!refresh) {
    const cached = await read(key);
    if (cached !== undefined) return cached;
  }
  if (!pending.has(key)) {
    const work = Promise.resolve().then(load).then(async value => {
      if (pending.get(key) === work) await write(key, value);
      return value;
    }).finally(() => {
      if (pending.get(key) === work) pending.delete(key);
    });
    pending.set(key, work);
  }
  return pending.get(key);
};

exports.clearSource = async id => {
  const prefix = 'edu:v1:' + id + ':';
  for (const map of [pending, entries]) {
    for (const key of map.keys()) if (key.startsWith(prefix)) map.delete(key);
  }
  if (redis?.status === 'ready') {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', prefix + '*', 'COUNT', 100);
      if (keys.length) await redis.unlink(...keys);
      cursor = next;
    } while (cursor !== '0');
  }
};
