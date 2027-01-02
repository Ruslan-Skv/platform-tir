import { IsBoolean, IsIn, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { INSTANCE_MODULE_CODES } from '../../common/config/instance-modules.config';

export class UpdateInstanceModuleDto {
  @ApiProperty({ description: 'Код модуля', enum: [...INSTANCE_MODULE_CODES] })
  @IsString()
  @IsIn([...INSTANCE_MODULE_CODES])
  code!: string;

  @ApiProperty({ description: 'Включён ли модуль' })
  @IsBoolean()
  enabled!: boolean;
}
