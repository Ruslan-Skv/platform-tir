import * as crypto from 'crypto';

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { PhotoTemplateService } from './photo-template.service';
import {
  ensurePhotoTemplateUploadsDir,
  resolvePhotoTemplateAssetExt,
  UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE,
} from './storage/photo-template-upload.storage';
import { UpdatePhotoTemplateDto } from './dto/update-photo-template.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

// Multer кладёт файл под временным именем в тот же каталог, куда сервис его перенесёт:
// rename в пределах одного каталога атомарен
const storage = diskStorage({
  destination: (_req, _file, cb) => cb(null, ensurePhotoTemplateUploadsDir()),
  filename: (_req, file, cb) => {
    const ext = resolvePhotoTemplateAssetExt(file.originalname, file.mimetype) ?? '';
    cb(null, `temp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

@ApiTags('admin/photo-template')
@Controller('admin/photo-template')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'CONTENT_MANAGER')
@ApiBearerAuth()
export class PhotoTemplateController {
  constructor(private readonly photoTemplateService: PhotoTemplateService) {}

  @Get()
  @ApiOperation({ summary: 'Конфиг шаблона рамки для фото «Наши работы»' })
  getConfig() {
    return this.photoTemplateService.getConfig();
  }

  @Put()
  @ApiOperation({ summary: 'Сохранить шаблон рамки' })
  updateConfig(@Body() dto: UpdatePhotoTemplateDto) {
    return this.photoTemplateService.saveConfig(dto.config);
  }

  @Post('assets')
  @UseInterceptors(
    FileInterceptor('file', {
      storage,
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!resolvePhotoTemplateAssetExt(file.originalname, file.mimetype)) {
          cb(new BadRequestException(UNSUPPORTED_PHOTO_TEMPLATE_FILE_MESSAGE), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({ summary: 'Загрузить PNG-макет, картинку зоны или шрифт шаблона' })
  uploadAsset(@UploadedFile() file: Express.Multer.File) {
    return this.photoTemplateService.uploadAsset(file);
  }
}
