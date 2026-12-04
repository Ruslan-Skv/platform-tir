import { Module } from '@nestjs/common';
import { PhotoService } from './photo.service';
import { PhotoController } from './photo.controller';
import { PhotoPublicController } from './photo-public.controller';
import { PhotoTemplateController } from './photo-template.controller';
import { PhotoTemplateService } from './photo-template.service';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [PhotoController, PhotoPublicController, PhotoTemplateController],
  providers: [PhotoService, PhotoTemplateService],
  exports: [PhotoService],
})
export class PhotoModule {}
