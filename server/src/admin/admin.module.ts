import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV, type Env } from '../config/env.js';
import { ADMIN_TTL_SECONDS, AdminAuthService } from './admin-auth.service.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminController } from './admin.controller.js';
import { AdminGuard } from './admin.guard.js';
import { AdminStudiosService } from './admin-studios.service.js';
import { PlansService } from './plans.service.js';
import { PublicPlansController } from './public-plans.controller.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { algorithm: 'HS256', expiresIn: ADMIN_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [AdminAuthController, AdminController, PublicPlansController],
  providers: [AdminAuthService, AdminGuard, AdminStudiosService, PlansService],
  exports: [AdminAuthService, AdminGuard],
})
export class AdminModule {}
