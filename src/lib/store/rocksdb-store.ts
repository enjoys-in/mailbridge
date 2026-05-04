import { Level } from 'level';
import type winston from 'winston';
import type { IKeyValueStore, IPipelineChain, IScanResult } from './types';

/**
 * RocksDB-backed key-value store using the `level` package.
 * Emulates Redis hash, sorted-set, and TTL semantics in userland.
 * Data is stored as: string keys → JSON-encoded values.
 * Hashes: `{key}::h::{field}` → value
 * Sorted sets: `{key}::z::{member}` → score, `{key}::z` → metadata
 */
export class RocksDBStore implements IKeyValueStore {
  private db: Level<string, string>;
  private ttls = new Map<string, NodeJS.Timeout>();
  private expiresAt = new Map<string, number>();
  private closed = false;

  constructor(dbPath: string, private readonly logger: winston.Logger) {
    this.db = new Level(dbPath, { valueEncoding: 'utf8' });
    this.logger.info('RocksDB store opened', { path: dbPath });
  }

  // ── String ops ──

  async get(key: string): Promise<string | null> {
    try { return await this.db.get(key); }
    catch { return null; }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.db.put(key, value);
    this.clearTtl(key);
    if (ttlSeconds) this.scheduleTtl(key, ttlSeconds);
  }

  async del(key: string): Promise<number> {
    const exists = (await this.get(key)) !== null;
    // Also clean up any hash fields or sorted set members for this key
    const hashFields = await this.getHashFields(key);
    for (const field of hashFields) {
      try { await this.db.del(this.hkey(key, field)); } catch { /* skip */ }
    }
    if (hashFields.length > 0) {
      try { await this.db.del(`${key}::h::_fields`); } catch { /* skip */ }
    }
    const zMembers = await this.getZMembers(key);
    for (const m of zMembers) {
      try { await this.db.del(this.zkey(key, m)); } catch { /* skip */ }
    }
    if (zMembers.length > 0) {
      try { await this.db.del(this.zmembersKey(key)); } catch { /* skip */ }
    }
    if (!exists && hashFields.length === 0 && zMembers.length === 0) return 0;
    if (exists) {
      try { await this.db.del(key); } catch { /* skip */ }
    }
    this.clearTtl(key);
    return 1;
  }

  // ── Hash ops ──

  private hkey(key: string, field: string): string { return `${key}::h::${field}`; }

  async hget(key: string, field: string): Promise<string | null> {
    return this.get(this.hkey(key, field));
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    await this.db.put(this.hkey(key, field), value);
    await this.trackHashField(key, field);
  }

  async hmset(key: string, data: Record<string, string>): Promise<void> {
    const batch = this.db.batch();
    for (const [field, value] of Object.entries(data)) {
      batch.put(this.hkey(key, field), value);
    }
    await batch.write();
    for (const field of Object.keys(data)) await this.trackHashField(key, field);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    const fields = await this.getHashFields(key);
    const result: Record<string, string> = {};
    for (const field of fields) {
      const val = await this.get(this.hkey(key, field));
      if (val !== null) result[field] = val;
    }
    return result;
  }

  async hincrby(key: string, field: string, increment: number): Promise<number> {
    const current = parseInt((await this.hget(key, field)) || '0', 10);
    const next = current + increment;
    await this.hset(key, field, String(next));
    return next;
  }

  // ── Sorted set ops ──

  private zkey(key: string, member: string): string { return `${key}::z::${member}`; }
  private zmembersKey(key: string): string { return `${key}::z::_members`; }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.db.put(this.zkey(key, member), String(score));
    const members = await this.getZMembers(key);
    if (!members.includes(member)) {
      members.push(member);
      await this.db.put(this.zmembersKey(key), JSON.stringify(members));
    }
  }

  async zcard(key: string): Promise<number> {
    return (await this.getZMembers(key)).length;
  }

  async zrange(key: string, start: number, stop: number, withScores?: boolean): Promise<string[]> {
    const sorted = await this.getSortedMembers(key);
    const slice = sorted.slice(start, stop === -1 ? undefined : stop + 1);
    if (!withScores) return slice.map((s) => s.member);
    const result: string[] = [];
    for (const s of slice) { result.push(s.member, String(s.score)); }
    return result;
  }

  async zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number> {
    const lo = typeof min === 'string' ? parseFloat(min) : min;
    const hi = typeof max === 'string' ? parseFloat(max) : max;
    const members = await this.getZMembers(key);
    let removed = 0;

    const remaining: string[] = [];
    for (const m of members) {
      const score = parseFloat((await this.get(this.zkey(key, m))) || '0');
      if (score >= lo && score <= hi) {
        await this.db.del(this.zkey(key, m));
        removed++;
      } else {
        remaining.push(m);
      }
    }
    await this.db.put(this.zmembersKey(key), JSON.stringify(remaining));
    return removed;
  }

  // ── Key ops ──

  async keys(pattern: string): Promise<string[]> {
    const regex = this.patternToRegex(pattern);
    const result: string[] = [];
    for await (const key of this.db.keys()) {
      if (key.includes('::h::') || key.includes('::z::')) continue;
      if (regex.test(key)) result.push(key);
    }
    return result;
  }

  async scan(cursor: string, pattern: string, count: number): Promise<IScanResult> {
    const allKeys = await this.keys(pattern);
    const start = parseInt(cursor, 10) || 0;
    const slice = allKeys.slice(start, start + count);
    const nextCursor = start + count >= allKeys.length ? '0' : String(start + count);
    return { cursor: nextCursor, keys: slice };
  }

  async ttl(key: string): Promise<number> {
    const exists = (await this.get(key)) !== null;
    if (!exists) return -2;
    const exp = this.expiresAt.get(key);
    if (!exp) return -1; // exists but no TTL
    const remaining = Math.ceil((exp - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  }

  async expire(key: string, seconds: number): Promise<void> {
    this.clearTtl(key);
    this.scheduleTtl(key, seconds);
  }

  // ── Pipeline ──

  pipeline(): IPipelineChain {
    const ops: Array<() => Promise<unknown>> = [];
    const chain: IPipelineChain = {
      hincrby: (k, f, i) => { ops.push(() => this.hincrby(k, f, i)); return chain; },
      zremrangebyscore: (k, min, max) => { ops.push(() => this.zremrangebyscore(k, min, max)); return chain; },
      zcard: (k) => { ops.push(() => this.zcard(k)); return chain; },
      zadd: (k, s, m) => { ops.push(() => this.zadd(k, parseFloat(s), m)); return chain; },
      expire: (k, s) => { ops.push(() => this.expire(k, s)); return chain; },
      exec: async () => {
        const results: Array<[Error | null, unknown]> = [];
        for (const op of ops) {
          try { results.push([null, await op()]); }
          catch (e) { results.push([e as Error, null]); }
        }
        return results;
      },
    };
    return chain;
  }

  // ── Lifecycle ──

  async close(): Promise<void> {
    this.closed = true;
    for (const t of this.ttls.values()) clearTimeout(t);
    this.ttls.clear();
    this.expiresAt.clear();
    await this.db.close();
    this.logger.info('RocksDB store closed');
  }

  // ── Private helpers ──

  private scheduleTtl(key: string, seconds: number): void {
    const timer = setTimeout(async () => {
      this.ttls.delete(key);
      this.expiresAt.delete(key);
      if (this.closed) return;
      try { await this.del(key); } catch { /* swallow */ }
    }, seconds * 1000);
    timer.unref();
    this.ttls.set(key, timer);
    this.expiresAt.set(key, Date.now() + seconds * 1000);
  }

  private clearTtl(key: string): void {
    const existing = this.ttls.get(key);
    if (existing) { clearTimeout(existing); this.ttls.delete(key); }
    this.expiresAt.delete(key);
  }

  private async trackHashField(key: string, field: string): Promise<void> {
    const tracker = `${key}::h::_fields`;
    const raw = await this.get(tracker);
    const fields: string[] = raw ? JSON.parse(raw) : [];
    if (!fields.includes(field)) {
      fields.push(field);
      await this.db.put(tracker, JSON.stringify(fields));
    }
  }

  private async getHashFields(key: string): Promise<string[]> {
    const raw = await this.get(`${key}::h::_fields`);
    return raw ? JSON.parse(raw) : [];
  }

  private async getZMembers(key: string): Promise<string[]> {
    const raw = await this.get(this.zmembersKey(key));
    return raw ? JSON.parse(raw) : [];
  }

  private async getSortedMembers(key: string): Promise<Array<{ member: string; score: number }>> {
    const members = await this.getZMembers(key);
    const entries: Array<{ member: string; score: number }> = [];
    for (const m of members) {
      const score = parseFloat((await this.get(this.zkey(key, m))) || '0');
      entries.push({ member: m, score });
    }
    return entries.sort((a, b) => a.score - b.score);
  }

  private patternToRegex(pattern: string): RegExp {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`);
  }
}
