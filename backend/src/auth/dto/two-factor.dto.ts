import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

const CHALLENGE_TOKEN_LENGTH = 40;

/** Промежуточный токен входа: пароль принят, ждём код 2FA или настройку. */
export class TwoFactorChallengeDto {
  @ApiProperty({ description: 'Токен шага 2FA из ответа /auth/login' })
  @IsString()
  @MinLength(CHALLENGE_TOKEN_LENGTH)
  @MaxLength(200)
  challengeToken: string;
}

/** Код приложения-аутентификатора (6 цифр) или резервный код (10 символов) с токеном шага 2FA. */
export class TwoFactorChallengeCodeDto extends TwoFactorChallengeDto {
  @ApiProperty({ example: '123456', description: 'Код приложения (6 цифр) или резервный код' })
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  code: string;
}

/** Код приложения или резервный код — для действий с уже включённой 2FA. */
export class TwoFactorCodeDto {
  @ApiProperty({ example: '123456', description: 'Код приложения (6 цифр) или резервный код' })
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  code: string;
}
