import fs from 'node:fs/promises';
import path from 'node:path';

export interface PushAlertPreferences {
  updateAlerts: boolean;
  jamAlerts: boolean;
}

export interface StoredPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  preferences?: PushAlertPreferences;
  createdAt: string;
}

const LOCAL_FILE = path.join(process.cwd(), 'data', 'push-subscriptions.json');
const TMP_FILE = '/tmp/jamfree-push-subscriptions.json';
const REDIS_HASH_KEY = 'jamfree:push_subscriptions';

let memoryStore: StoredPushSubscription[] | null = null;

function getRedisRestConfig() {
  const url =
    process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? '';
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? '';
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

async function redisCommand<T = unknown>(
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
  if (!res.ok) return null;
  const data = (await res.json()) as { result?: T };
  return data.result ?? null;
}

async function readSubscriptionsFile(): Promise<StoredPushSubscription[]> {
  if (getRedisRestConfig()) {
    try {
      const rawList = await redisCommand<string[]>(['HVALS', REDIS_HASH_KEY]);
      if (Array.isArray(rawList)) {
        return rawList
          .map((item) => {
            try {
              return JSON.parse(item) as StoredPushSubscription;
            } catch {
              return null;
            }
          })
          .filter((s): s is StoredPushSubscription => Boolean(s?.endpoint));
      }
    } catch {
      // Fall back to file/memory
    }
  }

  if (memoryStore) return memoryStore;

  for (const filePath of [LOCAL_FILE, TMP_FILE]) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredPushSubscription[];
      if (Array.isArray(parsed)) {
        memoryStore = parsed;
        return parsed;
      }
    } catch {
      // Try next path
    }
  }

  memoryStore = [];
  return memoryStore;
}

async function writeSubscriptionsFile(subs: StoredPushSubscription[]): Promise<void> {
  memoryStore = subs;
  const payload = JSON.stringify(subs, null, 2);

  for (const filePath of [LOCAL_FILE, TMP_FILE]) {
    try {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(/*turbopackIgnore: true*/ filePath, payload, 'utf8');
      return;
    } catch {
      // Fall back to /tmp or memory on read-only filesystem
    }
  }
}

export async function getPushSubscriptions(): Promise<StoredPushSubscription[]> {
  return readSubscriptionsFile();
}

export async function savePushSubscription(
  sub: Omit<StoredPushSubscription, 'createdAt'>
): Promise<{ saved: boolean; count: number }> {
  const entry: StoredPushSubscription = {
    endpoint: sub.endpoint,
    expirationTime: sub.expirationTime ?? null,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
    },
    preferences: sub.preferences ?? { updateAlerts: true, jamAlerts: true },
    createdAt: new Date().toISOString(),
  };

  if (getRedisRestConfig()) {
    try {
      const added = await redisCommand<number>([
        'HSET',
        REDIS_HASH_KEY,
        sub.endpoint,
        JSON.stringify(entry),
      ]);
      const count = (await redisCommand<number>(['HLEN', REDIS_HASH_KEY])) ?? 1;
      return { saved: added === 1, count };
    } catch {
      // Fall through to file/memory
    }
  }

  const existing = await readSubscriptionsFile();
  const idx = existing.findIndex((item) => item.endpoint === sub.endpoint);
  if (idx >= 0) {
    entry.createdAt = existing[idx].createdAt;
  }

  const next =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? entry : item))
      : [...existing, entry];

  await writeSubscriptionsFile(next);
  return { saved: idx < 0, count: next.length };
}

export async function removePushSubscriptions(endpoints: string[]): Promise<number> {
  if (endpoints.length === 0) return 0;

  if (getRedisRestConfig()) {
    try {
      const deleted = await redisCommand<number>([
        'HDEL',
        REDIS_HASH_KEY,
        ...endpoints,
      ]);
      return typeof deleted === 'number' ? deleted : 0;
    } catch {
      // Fall through
    }
  }

  const removeSet = new Set(endpoints);
  const existing = await readSubscriptionsFile();
  const next = existing.filter((item) => !removeSet.has(item.endpoint));
  if (next.length !== existing.length) {
    await writeSubscriptionsFile(next);
  }
  return existing.length - next.length;
}
