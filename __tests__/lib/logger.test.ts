import { getActiveLogLevel, logger, sanitizeMeta, serializeError } from '@/lib/logger';

describe('structured logger', () => {
  const originalLogLevel = process.env.LOG_LEVEL;

  afterEach(() => {
    if (originalLogLevel === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = originalLogLevel;
    }
    jest.restoreAllMocks();
  });

  it('defaults to silent in test environment and respects LOG_LEVEL override', () => {
    delete process.env.LOG_LEVEL;
    expect(getActiveLogLevel({ NODE_ENV: 'test' })).toBe('silent');
    expect(getActiveLogLevel({ NODE_ENV: 'production' })).toBe('info');
    expect(getActiveLogLevel({ NODE_ENV: 'test', LOG_LEVEL: 'warn' })).toBe('warn');
  });

  it('suppresses output when silent and emits JSON when enabled', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    delete process.env.LOG_LEVEL;
    logger.info('Should stay quiet in tests');
    expect(logSpy).not.toHaveBeenCalled();

    process.env.LOG_LEVEL = 'warn';
    logger.info('Below threshold');
    expect(logSpy).not.toHaveBeenCalled();

    logger.error('Failure recorded', {
      route: 'POST /api/test',
      userEmail: 'alice@example.com',
      passcode: 'secret123',
      error: new Error('db timeout'),
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(errorSpy.mock.calls[0][0]));
    expect(parsed.level).toBe('error');
    expect(parsed.msg).toBe('Failure recorded');
    expect(parsed.userEmail).toBe('[REDACTED]');
    expect(parsed.passcode).toBe('[REDACTED]');
    expect(parsed.error).toEqual({ name: 'Error', message: 'db timeout' });
  });

  it('serializes errors and redacts nested sensitive fields', () => {
    expect(serializeError(new TypeError('bad input'))).toEqual({
      name: 'TypeError',
      message: 'bad input',
    });
    expect(serializeError('plain string')).toBe('plain string');
    expect(serializeError(42)).toBe('Unknown error');

    expect(
      sanitizeMeta({
        eventId: 'evt-1',
        nested: {
          authorization: 'Bearer abc',
          okField: true,
        },
      })
    ).toEqual({
      eventId: 'evt-1',
      nested: {
        authorization: '[REDACTED]',
        okField: true,
      },
    });
  });
});
