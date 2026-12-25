import {
  ArgumentsHost,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PublicServiceUnavailableException } from '../http/service-unavailable.exception';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    new Error('internal-message'),
    new InternalServerErrorException({
      message: 'internal-message',
      details: { stack: 'internal-stack' },
    }),
    new ServiceUnavailableException('internal-message'),
    new PublicServiceUnavailableException('pdf_unavailable'),
  ])('menyembunyikan pesan internal dan parameter URL', (exception) => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      getHeader: () => 'request-id',
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ path: '/users/private-id', route: { path: '/users/:id' } }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(exception, host);
    expect(JSON.stringify([response.json.mock.calls, log.mock.calls])).not.toMatch(
      /internal-|private-id/,
    );
    expect(response.json.mock.calls[0][0].message.includes('PDF')).toBe(
      exception instanceof PublicServiceUnavailableException,
    );
  });
});
