interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

const memoryMap = new Map<string, MemoryEntry>();

function getRedisRestConfig() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? '';
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

export async function redisCommand<T = unknown>(
  args: (string | number)[]
): Promise<T | null> {
  const cfg = getRedisRestConfig();
  if (!cfg) return null;
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Upstash Redis error: ${res.status}`);
  }
  const data = (await res.json()) as { result?: T; error?: string };
  if (data.error) {
    throw new Error(data.error);
  }
  return data.result ?? null;
}

function getMemory(key: string): string | null {
  const entry = memoryMap.get(key);
  if (!entry) return null;
  if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
    memoryMap.delete(key);
    return null;
  }
  return entry.value;
}

function setMemory(key: string, value: string, ttlSeconds?: number) {
  memoryMap.set(key, {
    value,
    expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
  });
}

export async function redisGet(key: string): Promise<string | null> {
  if (getRedisRestConfig()) {
    return redisCommand<string>(['GET', key]);
  }
  return getMemory(key);
}

export async function redisGetJson<T>(key: string): Promise<T | null> {
  const raw = await redisGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function redisSet(
  key: string,
  value: string,
  ttlSeconds?: number
): Promise<void> {
  if (getRedisRestConfig()) {
    if (ttlSeconds && ttlSeconds > 0) {
      await redisCommand(['SET', key, value, 'EX', Math.floor(ttlSeconds)]);
    } else {
      await redisCommand(['SET', key, value]);
    }
    return;
  }
  setMemory(key, value, ttlSeconds);
}

export async function redisSetJson(
  key: string,
  value: unknown,
  ttlSeconds?: number
): Promise<void> {
  await redisSet(key, JSON.stringify(value), ttlSeconds);
}

export async function redisSetNx(
  key: string,
  value: string,
  ttlSeconds: number
): Promise<boolean> {
  if (getRedisRestConfig()) {
    const result = await redisCommand<string | null>([
      'SET',
      key,
      value,
      'EX',
      Math.floor(ttlSeconds),
      'NX',
    ]);
    return result === 'OK';
  }
  if (getMemory(key) !== null) return false;
  setMemory(key, value, ttlSeconds);
  return true;
}

export async function redisDel(key: string): Promise<void> {
  if (getRedisRestConfig()) {
    await redisCommand(['DEL', key]);
    return;
  }
  memoryMap.delete(key);
}

export async function redisIncrWithTtl(
  key: string,
  ttlSeconds: number
): Promise<number> {
  if (getRedisRestConfig()) {
    const count = (await redisCommand<number>(['INCR', key])) ?? 1;
    if (count === 1) {
      await redisCommand(['EXPIRE', key, Math.floor(ttlSeconds)]);
    }
    return count;
  }
  const existing = getMemory(key);
  const next = existing ? Number.parseInt(existing, 10) + 1 : 1;
  const entry = memoryMap.get(key);
  const remainingTtl =
    entry?.expiresAt && entry.expiresAt > Date.now()
      ? Math.ceil((entry.expiresAt - Date.now()) / 1000)
      : ttlSeconds;
  setMemory(key, String(next), remainingTtl);
  return next;
}
