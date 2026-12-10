import { Body, Controller, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { proofReviewSettingsSchema, sendProofReviewSchema, type SendProofReview, type SessionUser } from '@trap-anh/shared';
import { z } from 'zod';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ProofReviewService } from './proof-review.service.js';

const uuid = new ZodValidationPipe(z.uuid('Id không hợp lệ'));

@Controller('albums/:albumId/proof-review')
@UseGuards(SessionGuard)
export class StudioProofReviewController {
  constructor(private readonly review: ProofReviewService) {}

  @Patch()
  @HttpCode(204)
  configure(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(proofReviewSettingsSchema)) input: { enabled: boolean },
  ) {
    return this.review.configure(user.studio.id, albumId, input.enabled);
  }

  @Post('send')
  @HttpCode(204)
  send(
    @CurrentUser() user: SessionUser,
    @Param('albumId', uuid) albumId: string,
    @Body(new ZodValidationPipe(sendProofReviewSchema)) input: SendProofReview,
  ) {
    return this.review.send(user.studio.id, albumId, input);
  }
}
