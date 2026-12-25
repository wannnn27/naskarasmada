import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { PublicServiceUnavailableException } from '../http/service-unavailable.exception';
import { Request, Response } from 'express';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
  path: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : exception instanceof Error && 'type' in exception && exception.type === 'entity.too.large'
          ? HttpStatus.PAYLOAD_TOO_LARGE
          : HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Terjadi kesalahan pada server';
    let details: unknown;
    let error = 'Internal Server Error';

    if (status >= 500) {
      this.logger.error({ requestId: response.getHeader('X-Request-Id'), status });
      if (status === HttpStatus.SERVICE_UNAVAILABLE) {
        error = 'Service Unavailable';
        message = 'Layanan sementara tidak tersedia';
        if (exception instanceof PublicServiceUnavailableException) {
          message = exception.message;
          if (exception.reason === 'paid_plan_required') details = { reason: exception.reason };
        }
      }
    } else if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
      error = 'Payload Too Large';
      message = 'Ukuran data melebihi batas';
    } else if (!request.route) {
      // Error parser JSON, URI atau rute tak dikenal bisa menyertakan data mentah.
      error = 'Request Error';
      message = status === 404 ? 'Rute tidak ditemukan' : 'Permintaan tidak valid';
    } else if (exception instanceof HttpException) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const payload = body as Record<string, unknown>;
        const rawMessage = payload.message;
        if (Array.isArray(rawMessage)) {
          message = 'Data belum valid';
          details = rawMessage;
        } else if (typeof rawMessage === 'string') {
          message = rawMessage;
        }
        if (payload.error && typeof payload.error === 'string') {
          error = payload.error;
        }
        if (payload.details !== undefined) {
          details = payload.details;
        }
      }
    }

    const body: ErrorBody = {
      statusCode: status,
      error,
      message,
      details,
      path: request.route?.path ?? '/',
      timestamp: new Date().toISOString(),
    };
    response.status(status).json(body);
  }
}
