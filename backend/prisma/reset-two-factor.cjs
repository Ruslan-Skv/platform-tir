/**
 * Сброс двухфакторной аутентификации сотрудника (потерян телефон, нет резервных кодов).
 * Запускается на сервере тем, у кого есть доступ к контейнеру — минуя админку,
 * чтобы супер-администратор не оказался заперт из-за утерянного устройства.
 *
 * Usage: node prisma/reset-two-factor.cjs <email>
 * Docker: docker compose exec backend node prisma/reset-two-factor.cjs user@example.com
 *
 * Сессии сотрудника отзывываются: после сброса нужно войти заново; если роль сотрудника
 * в списке обязательных для 2FA — при входе снова предложат настроить 2FA.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(process.cwd(), '../.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const email = (process.argv[2] || '').trim();
  if (!email) {
    console.error('Укажите email сотрудника: node prisma/reset-two-factor.cjs <email>');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, email: true, role: true, twoFactor: { select: { enabledAt: true } } },
  });
  if (!user) {
    console.error(`Пользователь с email ${email} не найден`);
    process.exit(1);
  }
  if (!user.twoFactor) {
    console.log(`У ${user.email} двухфакторная аутентификация не настроена — сбрасывать нечего`);
    return;
  }

  await prisma.$transaction([
    prisma.userTwoFactor.deleteMany({ where: { userId: user.id } }),
    prisma.userRefreshToken.deleteMany({ where: { userId: user.id } }),
  ]);
  console.log(`✅ Двухфакторная аутентификация сброшена для ${user.email} (роль: ${user.role})`);
  console.log('   Все сессии пользователя отозваны — нужно войти заново');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
