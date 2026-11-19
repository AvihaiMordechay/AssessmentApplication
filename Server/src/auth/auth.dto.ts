import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class LoginBody {
  @IsEmail()
  @IsString()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;
}

export class ForgotPasswordBody {
  @IsEmail()
  @IsString()
  @MaxLength(254)
  email!: string;
}

export class ConfirmForgotPasswordBody {
  @IsEmail()
  @IsString()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  code!: string;

  @IsString()
  @MinLength(1)
  newPassword!: string;
}
