import type { Request, Response, NextFunction } from 'express';

export class HttpError extends Error {
  statusCode: number;
  exposeInProduction: boolean;
  constructor(statusCode: number, message: string, exposeInProduction = false) {
    super(message);
    this.statusCode = statusCode;
    this.exposeInProduction = exposeInProduction;
  }
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const isHttp = err instanceof HttpError;
  const status = isHttp ? err.statusCode : 500;

  if (status >= 500) {
    console.error('[API Error]', {
      method: req.method,
      path: req.originalUrl || req.url,
      status,
      name: err.name,
      message: err.message,
      ...(isHttp ? {} : { stack: err.stack }),
    });
  }

  const hideInProd =
    status >= 500 && process.env.NODE_ENV === 'production' && !(isHttp && err.exposeInProduction);

  const message = hideInProd ? 'Internal server error.' : err.message || 'Unexpected server error.';

  res.status(status).json({ error: message });
}
