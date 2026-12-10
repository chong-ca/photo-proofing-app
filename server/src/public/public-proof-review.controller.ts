import { Body, Controller, HttpCode, Param, Put, Req } from '@nestjs/common';
import { proofReviewDecisionSchema, type ProofReviewDecision } from '@trap-anh/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { ProofReviewService } from '../albums/proof-review.service.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { PublicAccessService } from './public-access.service.js';

@Controller('public/a/:token/proof-review')
export class PublicProofReviewController {
  constructor(private readonly access: PublicAccessService, private readonly review: ProofReviewService) {}

  @Put(':editedPhotoId')
  @HttpCode(204)
  async decide(
    @Param('token') token: string,
    @Param('editedPhotoId', new ZodValidationPipe(z.uuid('Id không hợp lệ'))) editedPhotoId: string,
    @Body(new ZodValidationPipe(proofReviewDecisionSchema)) body: ProofReviewDecision,
    @Req() req: Request,
  ): Promise<void> {
    const ctx = await this.access.resolve(token, req.headers.cookie, new Date());
    this.access.requireChooser(ctx);
    await this.review.decide(ctx.album.id, editedPhotoId, body);
  }
}
