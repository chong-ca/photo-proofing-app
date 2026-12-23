import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV, type Env } from '../config/env.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { SessionGuard } from './session.guard.js';
import { SESSION_TTL_SECONDS } from './session-cookie.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { algorithm: 'HS256', expiresIn: SESSION_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordRecoveryService, SessionGuard],
  exports: [AuthService, SessionGuard],
})
export class AuthModule {}
