import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CompanyProfileService } from './company-profile.service';

@ApiTags('company-profile')
@Controller('company-profile')
export class CompanyProfileController {
  constructor(private readonly companyProfile: CompanyProfileService) {}

  @Get()
  @ApiOperation({
    summary: 'Профиль компании-владельца экземпляра: название, контакты, домен (публичный)',
  })
  getProfile() {
    return this.companyProfile.getEffective();
  }
}
