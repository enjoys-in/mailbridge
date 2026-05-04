/** Abstract key-value store — implemented by RedisStore and RocksDBStore */

export interface IPipelineChain {
  hincrby(key: string, field: string, increment: number): IPipelineChain;
  zremrangebyscore(key: string, min: number | string, max: number | string): IPipelineChain;
  zcard(key: string): IPipelineChain;
  zadd(key: string, score: string, member: string): IPipelineChain;
  expire(key: string, seconds: number): IPipelineChain;
  exec(): Promise<Array<[Error | null, unknown]> | null>;
}

export interface IScanResult {
  cursor: string;
  keys: string[];
}

export interface IKeyValueStore {
  // String ops
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<number>;

  // Hash ops
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, field: string, value: string): Promise<void>;
  hmset(key: string, data: Record<string, string>): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  hincrby(key: string, field: string, increment: number): Promise<number>;

  // Sorted set ops
  zadd(key: string, score: number, member: string): Promise<void>;
  zcard(key: string): Promise<number>;
  zrange(key: string, start: number, stop: number, withScores?: boolean): Promise<string[]>;
  zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number>;

  // Key ops
  keys(pattern: string): Promise<string[]>;
  scan(cursor: string, pattern: string, count: number): Promise<IScanResult>;
  ttl(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void> | void;

  // Pipeline (batch ops)
  pipeline(): IPipelineChain;

  // Lifecycle
  close(): Promise<void>;
}
