import { StudioError } from './errors.js';

export const textTimeoutMs = 90_000;
export const imageTimeoutMs = 180_000;

// Some native transports and response streams don't settle when aborted.
// Bound the wait as well as signalling the underlying operation to stop.
export async function withAiTimeout<T>(
  timeoutMs: number,
  work: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal,
  timeoutMessage = 'AI 服务响应超时，请检查网络或更换接口后重试。',
): Promise<T> {
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = parent ? AbortSignal.any([parent, deadline]) : deadline;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    function onAbort() {
      reject(deadline.aborted ? new StudioError(504, timeoutMessage) : signal.reason);
    }
    signal.addEventListener('abort', onAbort, { once: true });
    work(signal).then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}
