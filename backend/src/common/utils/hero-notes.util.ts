import { Prisma } from '@prisma/client';

import { HeroNoteItemDto } from '../dto/hero-note.dto';

/**
 * Пункты с иконками для Json-поля Prisma:
 * undefined — не менять, null — очистить (на сайте покажутся стандартные пункты).
 */
export function toHeroNotesJson(
  items?: HeroNoteItemDto[] | null,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (items === undefined) return undefined;
  if (items === null) return Prisma.JsonNull;
  return items.map((item) => ({ icon: item.icon?.trim() || null, text: item.text.trim() }));
}
