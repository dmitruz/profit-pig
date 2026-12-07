import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import {
  CurrentFarm,
  FarmAccessGuard,
  FarmRoles,
  WRITE_ROLES,
  type FarmContext,
} from '../farms/farm-access.guard.js';
import { MAX_UPLOAD_BYTES } from '../setup-app.js';
import {
  ImportIdParamsSchema,
  UploadQuerySchema,
  type ImportIdParams,
  type UploadQuery,
} from './imports.schemas.js';
import { ImportsService } from './imports.service.js';

const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // .xlsx is a ZIP container

@Controller('farms/:farmId/imports')
@UseGuards(FarmAccessGuard)
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  /** multipart/form-data with one `file` field (.xlsx, max 5 MB). Returns the validation preview. */
  @Post()
  @FarmRoles(...WRITE_ROLES)
  async upload(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: UploadQuerySchema }) q: UploadQuery,
    @Req() req: FastifyRequest,
  ) {
    if (!req.isMultipart())
      throw new BadRequestException(
        'Expected multipart/form-data with a file field',
      );
    const part = await req.file();
    if (!part) throw new BadRequestException('No file uploaded');

    let buffer: Buffer;
    try {
      buffer = await part.toBuffer();
    } catch {
      throw new PayloadTooLargeException(
        `File exceeds ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`,
      );
    }
    // Do not trust the extension alone (Architecture.md §4): check the file signature too.
    if (
      !/\.xlsx$/i.test(part.filename) ||
      !buffer.subarray(0, 4).equals(ZIP_MAGIC)
    ) {
      throw new BadRequestException('Only .xlsx workbooks are supported');
    }
    return this.imports.upload(
      farm.farmId,
      user.id,
      { fileName: part.filename.slice(0, 255), buffer },
      q,
    );
  }

  @Get()
  list(@CurrentFarm() farm: FarmContext) {
    return this.imports.list(farm.farmId);
  }

  @Get(':importId')
  get(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: ImportIdParamsSchema }) p: ImportIdParams,
  ) {
    return this.imports.get(farm.farmId, p.importId);
  }

  /** Writes the validated records to farm data. Warnings do not block; errors do. */
  @Post(':importId/commit')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(200)
  commit(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: ImportIdParamsSchema }) p: ImportIdParams,
  ) {
    return this.imports.commit(farm.farmId, p.importId);
  }
}
