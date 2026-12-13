import type { CircuitBreaker } from '../resilience/circuitBreaker.js';
import type { RateLimitStore } from './types.js';

type Parts = {
  primary: RateLimitStore; // Redis
  fallback: RateLimitStore; // memory, in this process
  breaker: CircuitBreaker;
};

// Redis behind the circuit breaker, memory when Redis can't answer
// (backend/rate-limiting §4). It always answers, so the middleware never fails because
// of Redis. While Redis is down each process counts on its own (§8).
export function createResilientStore({ primary, fallback, breaker }: Parts): RateLimitStore {
  return {
    hit: (key, policy) =>
      breaker.run(
        () => primary.hit(key, policy),
        () => fallback.hit(key, policy),
      ),

    // Both, so a key counted in memory during an outage is cleared as well.
    async reset(key, policy) {
      await Promise.all([
        breaker.run(
          () => primary.reset(key, policy),
          () => undefined,
        ),
        fallback.reset(key, policy),
      ]);
    },
  };
}
