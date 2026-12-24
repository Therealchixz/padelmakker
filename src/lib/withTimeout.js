/**
 * Giver fejlen 'timeout', hvis der ikke er svar inden for fristen.
 * @template T @param {PromiseLike<T>} promise @param {number} ms @returns {Promise<T>}
 */
export function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
