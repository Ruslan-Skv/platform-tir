import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { UpdateSiteSeoDto } from './dto/update-site-seo.dto';
import { SiteSeoService } from './site-seo.service';

@ApiTags('site-seo')
@Controller('site-seo')
export class SiteSeoController {
  constructor(private readonly siteSeo: SiteSeoService) {}

  @Get()
  @ApiOperation({ summary: 'SEO главной страницы: title и description (публичный)' })
  getPublic() {
    return this.siteSeo.getPublic();
  }
}

@ApiTags('admin/site-seo')
@Controller('admin/settings/site-seo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'CONTENT_MANAGER', 'SUPER_ADMIN')
@ApiBearerAuth()
export class AdminSiteSeoController {
  constructor(private readonly siteSeo: SiteSeoService) {}

  @Get()
  @ApiOperation({ summary: 'SEO главной страницы (админ)' })
  getAdmin() {
    return this.siteSeo.getAdmin();
  }

  @Patch()
  @ApiOperation({ summary: 'Обновить SEO главной страницы' })
  update(@Body() dto: UpdateSiteSeoDto) {
    return this.siteSeo.update(dto);
  }
}
