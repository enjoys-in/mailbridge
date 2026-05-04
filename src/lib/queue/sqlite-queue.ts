import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type { IJobQueue, IJobWorker, JobOptions, JobData, JobProcessor, JobEventHandler } from './types';

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts_made INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 1,
    backoff_type TEXT,
    backoff_delay INTEGER,
    next_run_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )
`;

const CREATE_INDEX = `
  CREATE INDEX IF NOT EXISTS idx_jobs_status_next
  ON jobs (status, next_run_at)
`;

export class SQLiteJobQueue<T> implements IJobQueue<T> {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(CREATE_TABLE);
    this.db.exec(CREATE_INDEX);
  }

  async enqueue(name: string, data: T, options?: JobOptions): Promise<string> {
    const id = options?.jobId || randomUUID();
    const stmt = this.db.prepare(`
      INSERT INTO jobs (id, name, data, max_attempts, backoff_type, backoff_delay, next_run_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      id, name, JSON.stringify(data),
      options?.attempts || 1,
      options?.backoff?.type || null,
      options?.backoff?.delay || null,
      Date.now(), Date.now(),
    );
    return id;
  }

  /** Expose DB for the worker to poll from */
  getDb(): Database.Database { return this.db; }

  async close(): Promise<void> {
    this.db.close();
  }
}

export class SQLiteJobWorker<T> implements IJobWorker<T> {
  private timer: ReturnType<typeof setInterval> | null = null;
  private events: JobEventHandler = {};
  private running = false;
  private db: Database.Database;

  constructor(
    private readonly dbOrPath: Database.Database | string,
    private readonly processor: JobProcessor<T>,
    private readonly concurrency: number = 5,
    private readonly pollIntervalMs: number = 500,
  ) {
    this.db = typeof dbOrPath === 'string' ? new Database(dbOrPath) : dbOrPath;
    this.start();
  }

  on(events: JobEventHandler): void {
    this.events = { ...this.events, ...events };
  }

  async close(): Promise<void> {
    this.running = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (typeof this.dbOrPath === 'string') this.db.close();
  }

  private start(): void {
    this.running = true;
    this.timer = setInterval(() => this.poll(), this.pollIntervalMs);
    this.timer.unref();
  }

  private poll(): void {
    if (!this.running) return;

    const now = Date.now();
    const stmt = this.db.prepare(`
      SELECT id, name, data, attempts_made, max_attempts, backoff_type, backoff_delay
      FROM jobs WHERE status = 'pending' AND next_run_at <= ?
      ORDER BY next_run_at ASC LIMIT ?
    `);
    const rows = stmt.all(now, this.concurrency) as Array<{
      id: string; name: string; data: string;
      attempts_made: number; max_attempts: number;
      backoff_type: string | null; backoff_delay: number | null;
    }>;

    // Atomically claim jobs to prevent double-processing
    const claimStmt = this.db.prepare(
      `UPDATE jobs SET status = 'processing' WHERE id = ? AND status = 'pending'`,
    );

    for (const row of rows) {
      const result = claimStmt.run(row.id);
      if (result.changes > 0) this.processRow(row);
    }
  }

  private async processRow(row: {
    id: string; data: string; attempts_made: number; max_attempts: number;
    backoff_type: string | null; backoff_delay: number | null;
  }): Promise<void> {

    const job: JobData<T> = {
      id: row.id,
      data: JSON.parse(row.data),
      attemptsMade: row.attempts_made,
    };

    try {
      await this.processor(job);
      this.db.prepare(`UPDATE jobs SET status = 'completed', attempts_made = ? WHERE id = ?`)
        .run(row.attempts_made + 1, row.id);
      this.events.completed?.(row.id);
    } catch (err) {
      const attempt = row.attempts_made + 1;
      if (attempt >= row.max_attempts) {
        this.db.prepare(`UPDATE jobs SET status = 'failed', attempts_made = ? WHERE id = ?`)
          .run(attempt, row.id);
        this.events.failed?.(row.id, err as Error, attempt);
      } else {
        const delay = this.calcBackoff(row.backoff_type, row.backoff_delay || 5000, attempt);
        this.db.prepare(`UPDATE jobs SET status = 'pending', attempts_made = ?, next_run_at = ? WHERE id = ?`)
          .run(attempt, Date.now() + delay, row.id);
      }
    }
  }

  private calcBackoff(type: string | null, baseDelay: number, attempt: number): number {
    if (type === 'exponential') return baseDelay * Math.pow(2, attempt - 1);
    return baseDelay;
  }
}
