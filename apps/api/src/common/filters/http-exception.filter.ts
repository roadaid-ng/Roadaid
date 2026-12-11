import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

type PrismaLikeError = { code?: unknown; meta?: { code?: unknown; message?: unknown } };

/**
 * Database errors caused by the client's input rather than by the server: a malformed id reaching a
 * uuid column or ::uuid cast (22P02 / P2023), a row gone before an update (P2025), a duplicate key (P2002).
 * Everything else stays a logged 500.
 */
function databaseClientError(exception: unknown): { status: number; code: string; message: string } | null {
  if (!exception || typeof exception !== 'object') return null;
  const error = exception as PrismaLikeError;
  const metaMessage = typeof error.meta?.message === 'string' ? error.meta.message : '';
  if (error.code === 'P2023' || (error.code === 'P2010' && error.meta?.code === '22P02' && /uuid/i.test(metaMessage))) {
    return { status: HttpStatus.NOT_FOUND, code: 'RESOURCE_NOT_FOUND', message: 'Not found' };
  }
  if (error.code === 'P2025') return { status: HttpStatus.NOT_FOUND, code: 'RESOURCE_NOT_FOUND', message: 'Not found' };
  if (error.code === 'P2002') return { status: HttpStatus.CONFLICT, code: 'CONFLICT', message: 'This change conflicts with one that was just made. Refresh and try again.' };
  return null;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
        code = exception.name;
      } else if (typeof res === 'object' && res !== null) {
        const errorObj = res as Record<string, unknown>;
        message = (errorObj.message as string) || exception.message;
        code = (errorObj.code as string) || (errorObj.error as string) || exception.name;
        details = errorObj.details || (Array.isArray(errorObj.message) ? errorObj.message : undefined);
      }
    } else if (databaseClientError(exception)) {
      ({ status, code, message } = databaseClientError(exception)!);
    } else if (exception instanceof Error) {
      this.logger.error(`Unhandled error at ${request.method} ${request.url}: ${exception.message}`, exception.stack);
    }

    response.status(status).json({
      code,
      message,
      ...(details ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
