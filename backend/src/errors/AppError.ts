export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly code?: string;
  public readonly meta?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    isOperational = true,
    code?: string,
    meta?: Record<string, unknown>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.code = code;
    this.meta = meta;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, code?: string) {
    return new AppError(message, 400, true, code);
  }

  static unauthorized(message = 'Vui lòng đăng nhập để tiếp tục.') {
    return new AppError(message, 401);
  }

  static forbidden(message = 'Bạn không có quyền thực hiện thao tác này.', code?: string) {
    return new AppError(message, 403, true, code);
  }

  static notFound(message = 'Không tìm thấy dữ liệu.', code?: string) {
    return new AppError(message, 404, true, code);
  }

  static conflict(message: string, code?: string, meta?: Record<string, unknown>) {
    return new AppError(message, 409, true, code, meta);
  }

  static internal(message = 'Đã có lỗi xảy ra. Vui lòng thử lại sau.') {
    return new AppError(message, 500);
  }
}
