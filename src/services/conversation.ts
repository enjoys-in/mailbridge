import type { IKeyValueStore } from '@/lib/store';
import type { ComposeSession, UserContext } from '@/types';
import { randomUUID } from 'crypto';

const PREFIX = 'unosend:compose:';
const DRAFT_TTL = 900; // 15 minutes

export class ConversationManager {
  constructor(private readonly store: IKeyValueStore) {}

  private key(ctx: UserContext): string {
    return `${PREFIX}${ctx.platform}:${ctx.userId}`;
  }

  async getSession(ctx: UserContext): Promise<ComposeSession | null> {
    const raw = await this.store.get(this.key(ctx));
    if (!raw) return null;
    return JSON.parse(raw);
  }

  async createSession(ctx: UserContext): Promise<ComposeSession> {
    const session: ComposeSession = {
      id: randomUUID().slice(0, 8),
      step: 'to',
      bodyLines: [],
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
      reminded: false,
    };
    await this.store.set(this.key(ctx), JSON.stringify(session), DRAFT_TTL);
    return session;
  }

  async setSession(ctx: UserContext, session: ComposeSession): Promise<void> {
    session.lastActiveAt = Date.now();
    await this.store.set(this.key(ctx), JSON.stringify(session), DRAFT_TTL);
  }

  async clearSession(ctx: UserContext): Promise<void> {
    await this.store.del(this.key(ctx));
  }

  async getTtl(ctx: UserContext): Promise<number> {
    return this.store.ttl(this.key(ctx));
  }

  /**
   * Scan all active compose sessions — used by the reminder service.
   * Returns [redisKey, session] pairs.
   */
  async scanActiveSessions(): Promise<Array<{ key: string; session: ComposeSession }>> {
    const results: Array<{ key: string; session: ComposeSession }> = [];
    let cursor = '0';

    do {
      const scan = await this.store.scan(cursor, `${PREFIX}*`, 100);
      cursor = scan.cursor;

      for (const key of scan.keys) {
        const raw = await this.store.get(key);
        if (raw) {
          try {
            results.push({ key, session: JSON.parse(raw) });
          } catch (_) { /* skip corrupt */ }
        }
      }
    } while (cursor !== '0');

    return results;
  }

  /** Mark session as reminded so we don't spam */
  async markReminded(ctx: UserContext): Promise<void> {
    const session = await this.getSession(ctx);
    if (session) {
      session.reminded = true;
      // Preserve remaining TTL
      const ttl = await this.getTtl(ctx);
      if (ttl > 0) {
        await this.store.set(this.key(ctx), JSON.stringify(session), ttl);
      }
    }
  }

  /** Extract platform + userId from a Redis key */
  static parseKey(key: string): { platform: string; userId: string } | null {
    const suffix = key.replace(PREFIX, '');
    const parts = suffix.split(':');
    if (parts.length !== 2) return null;
    return { platform: parts[0], userId: parts[1] };
  }
}
