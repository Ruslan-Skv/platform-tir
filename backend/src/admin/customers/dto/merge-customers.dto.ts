import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Объединение карточек-дублей заказчиков (суперадмин): `POST /admin/customers/merge`. */
export class MergeCustomersDto {
  /** Карточка-дубль: уходит в корзину с отметкой, куда объединена. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  sourceCustomerId!: string;

  /** Основная карточка: остаётся действующей, на неё переходят все связи дубля. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  targetCustomerId!: string;
}
