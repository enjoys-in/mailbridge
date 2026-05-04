import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import type winston from 'winston';
import type { SubscriptionService } from '@/services/subscription';

/**
 * Minimal HTTP API for subscription management.
 * POST /api/subscription — add/remove subscriptions by Telegram username.
 */
export class HttpApi {
  private server: ReturnType<typeof createServer> | null = null;

  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly apiSecret: string,
    private readonly logger: winston.Logger,
  ) {}

  start(port: number): void {
    this.server = createServer((req, res) => void this.handle(req, res));
    this.server.listen(port, () => {
      this.logger.info('HTTP API started', { port });
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'POST' && req.url === '/api/subscription') {
      return this.handleSubscription(req, res);
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  }

  private async handleSubscription(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const authHeader = req.headers.authorization;
    if (!authHeader || authHeader !== `Bearer ${this.apiSecret}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    try {
      const body = await this.readBody(req);
      const data = JSON.parse(body) as { action: string; username: string; plan?: string };

      if (!data.username) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing username' }));
        return;
      }

      if (data.action === 'add') {
        await this.subscriptionService.addByTelegramUsername(data.username, data.plan || 'pro');
        this.logger.info('Subscription added via API', { username: data.username });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: `Subscription added for @${data.username}` }));
        return;
      }

      if (data.action === 'remove') {
        const removed = await this.subscriptionService.removeByTelegramUsername(data.username);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: removed, message: removed ? 'Removed' : 'Not found' }));
        return;
      }

      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid action. Use "add" or "remove"' }));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    }
  }

  private readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 10240) { req.destroy(); reject(new Error('Body too large')); return; }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString()));
      req.on('error', reject);
    });
  }
}
