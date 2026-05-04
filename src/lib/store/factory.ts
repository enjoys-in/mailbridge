import type winston from 'winston';
import type { IKeyValueStore } from './types';
import { RedisStore } from './redis-store';
import { RocksDBStore } from './rocksdb-store';

export type StorageBackend = 'redis' | 'rocksdb';

export function createStore(
  backend: StorageBackend,
  logger: winston.Logger,
  options: { redisUrl?: string; rocksdbPath?: string },
): IKeyValueStore {
  switch (backend) {
    case 'redis':
      if (!options.redisUrl) throw new Error('REDIS_URL is required for redis backend');
      return new RedisStore(options.redisUrl, logger);

    case 'rocksdb':
      return new RocksDBStore(options.rocksdbPath || './data/unosend.db', logger);

    default:
      throw new Error(`Unknown storage backend: ${backend}`);
  }
}
