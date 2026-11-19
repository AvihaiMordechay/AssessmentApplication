import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  type AuthenticationResultType,
  type InitiateAuthCommandOutput,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  createSecretHash,
  createSrpSession,
  signSrpSession,
} from "cognito-srp-helper";
import type { Env } from "../config/env";
import { APP_ENV } from "../config/app-env";
import type { LoginIdentity, RefreshedTokens } from "./auth-provider";
import { AuthProviderError } from "./auth.errors";
import {
  cognitoErrorName,
  failureForChallenge,
  failureForCognitoName,
  isDisabledUserError,
  isSrpHelperError,
} from "./cognito-failures";
import { IdTokenError, readIdToken, type IdTokenClaims } from "./id-token";

function srpChallengeFrom(
  output: InitiateAuthCommandOutput,
): Parameters<typeof signSrpSession>[1] {
  const response: {
    ChallengeParameters?: Record<string, string>;
    ChallengeName?: string;
  } = {};
  if (output.ChallengeParameters) {
    response.ChallengeParameters = output.ChallengeParameters;
  }
  if (output.ChallengeName) {
    response.ChallengeName = output.ChallengeName;
  }
  return response;
}

@Injectable()
export class CognitoAuthProvider implements OnModuleDestroy {
  private readonly logger = new Logger(CognitoAuthProvider.name);
  private readonly client: CognitoIdentityProviderClient;
  private readonly ownsClient: boolean;

  constructor(
    @Inject(APP_ENV) private readonly env: Env,
    client?: CognitoIdentityProviderClient,
  ) {
    if (client) {
      this.client = client;
      this.ownsClient = false;
      return;
    }
    this.client = new CognitoIdentityProviderClient({
      region: env.COGNITO_REGION,
    });
    this.ownsClient = true;
  }

  onModuleDestroy(): void {
    if (this.ownsClient) this.client.destroy();
  }

  login(email: string, password: string): Promise<LoginIdentity> {
    return this.attempt(async () => {
      const srpSession = createSrpSession(
        email,
        password,
        this.env.COGNITO_USER_POOL_ID,
        false,
      );
      const initiate = await this.client.send(
        new InitiateAuthCommand({
          ClientId: this.env.COGNITO_CLIENT_ID,
          AuthFlow: "USER_SRP_AUTH",
          AuthParameters: {
            USERNAME: email,
            SRP_A: srpSession.largeA,
            SECRET_HASH: this.secretHash(email),
          },
        }),
      );
      this.raiseIfUnsupported(initiate.ChallengeName, "PASSWORD_VERIFIER");
      if (initiate.ChallengeName !== "PASSWORD_VERIFIER") {
        return this.identityFrom(initiate.AuthenticationResult);
      }

      const signed = signSrpSession(srpSession, srpChallengeFrom(initiate));
      const userIdForSrp = initiate.ChallengeParameters?.USER_ID_FOR_SRP;
      if (!userIdForSrp) {
        this.logger.warn("Authentication provider failed.");
        throw new AuthProviderError("unavailable");
      }

      const respond = await this.client.send(
        new RespondToAuthChallengeCommand({
          ClientId: this.env.COGNITO_CLIENT_ID,
          ChallengeName: "PASSWORD_VERIFIER",
          ChallengeResponses: {
            USERNAME: userIdForSrp,
            SECRET_HASH: this.secretHash(userIdForSrp),
            PASSWORD_CLAIM_SECRET_BLOCK: signed.secret,
            PASSWORD_CLAIM_SIGNATURE: signed.passwordSignature,
            TIMESTAMP: signed.timestamp,
            SRP_A: signed.largeA,
          },
        }),
      );
      this.raiseIfUnsupported(respond.ChallengeName);
      return this.identityFrom(respond.AuthenticationResult);
    });
  }

  refresh(email: string, refreshToken: string): Promise<RefreshedTokens> {
    return this.attempt(async () => {
      const response = await this.client.send(
        new InitiateAuthCommand({
          AuthFlow: "REFRESH_TOKEN_AUTH",
          ClientId: this.env.COGNITO_CLIENT_ID,
          AuthParameters: {
            REFRESH_TOKEN: refreshToken,
            USERNAME: email,
            SECRET_HASH: this.secretHash(email),
          },
        }),
      );
      this.raiseIfUnsupported(response.ChallengeName);
      const rotated = response.AuthenticationResult?.RefreshToken;
      return {
        refreshToken:
          typeof rotated === "string" && rotated.length > 0 ? rotated : null,
        expiresInSeconds: this.readExpiresIn(
          response.AuthenticationResult?.ExpiresIn,
        ),
      };
    });
  }

  forgotPassword(email: string): Promise<void> {
    return this.attempt(async () => {
      await this.client.send(
        new ForgotPasswordCommand({
          ClientId: this.env.COGNITO_CLIENT_ID,
          Username: email,
          SecretHash: this.secretHash(email),
        }),
      );
    });
  }

  confirmForgotPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<void> {
    return this.attempt(async () => {
      await this.client.send(
        new ConfirmForgotPasswordCommand({
          ClientId: this.env.COGNITO_CLIENT_ID,
          Username: email,
          ConfirmationCode: code,
          Password: newPassword,
          SecretHash: this.secretHash(email),
        }),
      );
    });
  }

  private secretHash(username: string): string {
    return createSecretHash(
      username,
      this.env.COGNITO_CLIENT_ID,
      this.env.COGNITO_CLIENT_SECRET,
    );
  }

  private async attempt<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AuthProviderError) throw error;
      throw this.toProviderError(error);
    }
  }

  private raiseIfUnsupported(
    challengeName: string | undefined,
    allowed?: string,
  ): void {
    if (!challengeName || challengeName === allowed) return;
    this.logger.warn(challengeName);
    throw new AuthProviderError(failureForChallenge(challengeName));
  }

  private identityFrom(
    result: AuthenticationResultType | undefined,
  ): LoginIdentity {
    if (!result?.IdToken || !result.RefreshToken) {
      this.logger.warn("Authentication result was incomplete.");
      throw new AuthProviderError("unavailable");
    }

    let claims: IdTokenClaims;
    try {
      claims = readIdToken(result.IdToken);
    } catch (error) {
      if (error instanceof IdTokenError) this.logger.warn(error.name);
      throw new AuthProviderError("unavailable");
    }

    return {
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
      refreshToken: result.RefreshToken,
      expiresInSeconds: this.readExpiresIn(result.ExpiresIn),
    };
  }

  private readExpiresIn(value: number | undefined): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      this.logger.warn("Authentication result was incomplete.");
      throw new AuthProviderError("unavailable");
    }
    return Math.floor(value);
  }

  private toProviderError(error: unknown): AuthProviderError {
    const name = cognitoErrorName(error);
    if (name) {
      this.logger.warn(name);
      if (
        isDisabledUserError(error) &&
        name !== "TooManyRequestsException" &&
        name !== "LimitExceededException"
      ) {
        return new AuthProviderError("invalid_credentials");
      }
      return new AuthProviderError(failureForCognitoName(name));
    }

    if (isSrpHelperError(error)) {
      this.logger.warn(error.name);
      return new AuthProviderError("unavailable");
    }

    if (isDisabledUserError(error)) {
      this.logger.warn("Authentication provider failed.");
      return new AuthProviderError("invalid_credentials");
    }

    this.logger.warn("Authentication provider failed.");
    return new AuthProviderError("unavailable");
  }
}
