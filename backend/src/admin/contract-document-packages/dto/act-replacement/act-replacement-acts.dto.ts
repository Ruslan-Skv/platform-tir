import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn } from 'class-validator';

import { CONTRACT_ACT_KINDS, type ContractActKind } from '../../form/act-replacement';

export class ActReplacementActsDto {
  /** Акты договора, для которых открывается (или закрывается) замена. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CONTRACT_ACT_KINDS.length)
  @IsIn(CONTRACT_ACT_KINDS, { each: true })
  acts: ContractActKind[];
}
