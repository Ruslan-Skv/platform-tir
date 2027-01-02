import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import { extname, join } from 'path';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { uploadsBaseUrl } from '../common/utils/uploads-url';
import type { RequestWithUser } from '../common/types/request-with-user.types';
import { CompanyProfileService } from './company-profile.service';
import { UpdateCompanyProfileDto } from './dto/update-company-profile.dto';

const uploadDir = join(process.cwd(), 'uploads', 'company');
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

const storage = diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (_req, _file, cb) => {
    cb(null, `temp-${Date.now()}${extname(_file.originalname) || '.png'}`);
  },
});

/** Кого меняет супер-администратор: бренд, контакты, домен и иконки экземпляра. */
@ApiTags('admin/company-profile')
@Controller('admin/company-profile')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CompanyProfileAdminController {
  constructor(private readonly companyProfile: CompanyProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Профиль компании (админка)' })
  getProfile() {
    return this.companyProfile.getAdmin();
  }

  @Patch()
  @ApiOperation({ summary: 'Обновить профиль компании' })
  updateProfile(@Req() req: RequestWithUser, @Body() dto: UpdateCompanyProfileDto) {
    return this.companyProfile.update(dto, req.user?.id ?? null);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage,
      limits: { fileSize: MAX_LOGO_BYTES },
      fileFilter: (_req, file, cb) => {
        // ICO — для фавикона
        const allowed = /\.(jpe?g|png|webp|svg|ico)$/i.test(file.originalname);
        if (!allowed) {
          cb(new BadRequestException('Допустимы изображения: jpg, png, webp, svg, ico'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({ summary: 'Загрузить логотип, иконку или изображение для соцсетей (до 5 МБ)' })
  async upload(@UploadedFile() file: Express.Multer.File, @Req() req: Request) {
    if (!file?.path) throw new ConflictException('Файл не загружен');
    const suffix = Math.random().toString(36).slice(2, 8);
    const filename = `brand-${Date.now()}-${suffix}${extname(file.originalname) || '.png'}`;
    fs.renameSync(file.path, join(uploadDir, filename));
    const baseUrl = process.env.API_BASE_URL || `${req.protocol}://${req.get('host')}`;
    return { imageUrl: `${uploadsBaseUrl(baseUrl)}/uploads/company/${filename}` };
  }
}
