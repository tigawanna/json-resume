import { Pool } from 'pg';
import { attachPoolErrorHandler } from './database.module.js';

describe('PostgreSQL pool error handling', () => {
  it('handles idle-client errors instead of emitting an unhandled error', async () => {
    const pool = new Pool({
      connectionString: 'postgresql://example.com/resume',
      max: 1,
    });
    const logger = { error: vi.fn() };
    attachPoolErrorHandler({ pool, logger });
    const error = new Error('idle client disconnected');

    expect(() => pool.emit('error', error)).not.toThrow();
    expect(logger.error).toHaveBeenCalledWith('PostgreSQL pool client error', {
      error,
    });
    await pool.end();
  });
});
