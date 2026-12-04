import crypto from 'node:crypto';
import { gatewayPolicy } from './gatewayPolicy.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
  hits: number;
}

class ResponseCacheStore {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries = 300;
  private totalHits = 0;
  private totalMisses = 0;
  private totalEvictions = 0;

  buildKey(namespace: string, payload: unknown): string {
    const serialized = JSON.stringify(payload);
    const hash = crypto.createHash('sha256').update(`${namespace}:${serialized}`).digest('hex').slice(0, 32);
    return `${namespace}:${hash}`;
  }

  get<T>(key: string): T | null {
    if (!gatewayPolicy.cacheEnabled) {
      this.totalMisses += 1;
      return null;
    }
    const entry = this.store.get(key);
    if (!entry) {
      this.totalMisses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.totalMisses += 1;
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    entry.hits += 1;
    this.store.set(key, entry);
    this.totalHits += 1;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSec?: number): void {
    if (!gatewayPolicy.cacheEnabled) return;
    const effectiveTtlMs = Math.max(5, ttlSec ?? gatewayPolicy.cacheTtlSec) * 1000;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
        this.totalEvictions += 1;
      }
    }
    const now = Date.now();
    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + effectiveTtlMs,
      hits: 0,
    });
  }

  clear(): number {
    const count = this.store.size;
    this.store.clear();
    return count;
  }

  getStats() {
    const now = Date.now();
    let activeEntries = 0;
    for (const [k, v] of this.store.entries()) {
      if (v.expiresAt <= now) {
        this.store.delete(k);
      } else {
        activeEntries += 1;
      }
    }
    const lookups = this.totalHits + this.totalMisses;
    return {
      enabled: gatewayPolicy.cacheEnabled,
      ttlSec: gatewayPolicy.cacheTtlSec,
      maxEntries: this.maxEntries,
      activeEntries,
      hits: this.totalHits,
      misses: this.totalMisses,
      evictions: this.totalEvictions,
      hitRatePct: lookups > 0 ? Math.round((this.totalHits / lookups) * 100) : 0,
    };
  }
}

export const responseCache = new ResponseCacheStore();
