import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { apiErrorSchema, type ApiErrorBody } from "@assessment/shared";

interface HttpResponse {
  status(code: number): {
    json(body: ApiErrorBody): void;
  };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<HttpResponse>();

    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json(this.toEnvelope(exception));
      return;
    }

    this.logger.error(describeUnknown(exception));
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: "INTERNAL_ERROR",
      message: "Internal server error.",
      details: {},
    });
  }

  private toEnvelope(exception: HttpException): ApiErrorBody {
    const body = exception.getResponse();
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) {
      return parsed.data;
    }

    const message =
      typeof body === "string" && body.length > 0 ? body : "Request failed.";

    return {
      code: codeForStatus(exception.getStatus()),
      message,
      details: {},
    };
  }
}

function codeForStatus(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return "BAD_REQUEST";
    case HttpStatus.UNAUTHORIZED:
      return "UNAUTHENTICATED";
    case HttpStatus.FORBIDDEN:
      return "FORBIDDEN";
    case HttpStatus.NOT_FOUND:
      return "NOT_FOUND";
    case HttpStatus.CONFLICT:
      return "CONFLICT";
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return "VALIDATION_ERROR";
    case HttpStatus.SERVICE_UNAVAILABLE:
      return "SERVICE_UNAVAILABLE";
    default:
      return status >= 500 ? "INTERNAL_ERROR" : "HTTP_ERROR";
  }
}

function describeUnknown(exception: unknown): string {
  if (!(exception instanceof Error)) {
    return "Unhandled error.";
  }
  return exception.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]");
}
