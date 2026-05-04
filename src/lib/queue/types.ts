/** Abstract job queue — implemented by BullMQQueue and SQLiteQueue */

export interface JobOptions {
  jobId?: string;
  attempts?: number;
  backoff?: { type: 'exponential' | 'fixed'; delay: number };
}

export interface JobData<T = unknown> {
  id: string;
  data: T;
  attemptsMade: number;
}

export type JobProcessor<T> = (job: JobData<T>) => Promise<void>;

export type JobEventHandler = {
  completed?: (jobId: string) => void;
  failed?: (jobId: string, error: Error, attempts: number) => void;
  error?: (error: Error) => void;
};

export interface IJobQueue<T = unknown> {
  enqueue(name: string, data: T, options?: JobOptions): Promise<string> | string;
  close(): Promise<void> | void;
}

export interface IJobWorker<_T = unknown> {
  on(events: JobEventHandler): void;
  close(): Promise<void> | void;
}
