import { Module } from '@nestjs/common';
import { HeroService } from './hero.service';
import { HeroController, AdminHeroController } from './hero.controller';
import { DatabaseModule } from '../database/database.module';
import { CompanyProfileModule } from '../company-profile/company-profile.module';

@Module({
  imports: [DatabaseModule, CompanyProfileModule],
  controllers: [HeroController, AdminHeroController],
  providers: [HeroService],
  exports: [HeroService],
})
export class HeroModule {}
