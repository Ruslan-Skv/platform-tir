import { Body, Controller, Get, Header, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { SaveMobileNavLayoutDto } from './dto/save-mobile-nav-layout.dto';
import { MobileNavService } from './mobile-nav.service';

@ApiTags('mobile-nav')
@Controller('mobile-nav')
export class MobileNavController {
  constructor(private readonly mobileNav: MobileNavService) {}

  @Get()
  @Header('Cache-Control', 'no-store, max-age=0')
  @ApiOperation({ summary: 'Раскладка мобильного меню: нижняя панель и блок «Прочее» (публичный)' })
  getLayout() {
    return this.mobileNav.getPublicLayout();
  }
}

@ApiTags('admin/navigation')
@Controller('admin/navigation/mobile-nav')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'CONTENT_MANAGER', 'SUPER_ADMIN')
@ApiBearerAuth()
export class AdminMobileNavController {
  constructor(private readonly mobileNav: MobileNavService) {}

  @Get()
  @ApiOperation({ summary: 'Раскладка мобильного меню (админ)' })
  getLayout() {
    return this.mobileNav.getAdminLayout();
  }

  @Put()
  @ApiOperation({
    summary: 'Сохранить раскладку мобильного меню: какие кнопки внизу, какие в «Прочее»',
  })
  saveLayout(@Body() dto: SaveMobileNavLayoutDto) {
    return this.mobileNav.saveLayout(dto);
  }
}
