/**
 * Индикатор строк кода рядом с заголовком дашборда (рендерится только у суперадмина — см. Dashboard).
 * Пока число не получено — многоточие (локально подсчёт занимает несколько секунд); если посчитать
 * не удалось — индикатор пропадает, чтобы не мешать дашборду. Заглушка стилей — jest не транслирует CSS-модули.
 */
import { act, render, screen, waitFor } from '@testing-library/react';

import { getProjectStats } from '@/shared/api/admin-dashboard';

import { ProjectLinesOfCodeBadge } from './ProjectLinesOfCodeBadge';

jest.mock('./ProjectLinesOfCodeBadge.module.css', () => {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
});
jest.mock('@/shared/api/admin-dashboard', () => ({ getProjectStats: jest.fn() }));

const getProjectStatsMock = getProjectStats as jest.Mock;

/** Дождаться ответа запроса: промис разрешается микрозадачами, хватает перехода на новый макротик. */
async function flushRequest() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  getProjectStatsMock.mockReset();
});

it('показывает число строк кода, отформатированное по-русски', async () => {
  getProjectStatsMock.mockResolvedValue({ linesOfCode: 638340 });
  const { container } = render(<ProjectLinesOfCodeBadge />);

  // пока ответ не получен — на месте числа многоточие, чтобы индикатор не «выскакивал»
  expect(getProjectStatsMock).toHaveBeenCalledTimes(1);
  expect(container.querySelector('.badge')).toHaveAttribute('aria-busy', 'true');
  expect(container.querySelector('.value')?.textContent).toBe('…');

  // Разделитель групп в ru-RU — неразрывный пробел: текстовые мэтчи его нормализуют по-разному,
  // поэтому сверяем textContent со строкой из того же форматтера
  const expected = new Intl.NumberFormat('ru-RU').format(638340);
  await waitFor(() => expect(container.querySelector('.value')?.textContent).toBe(expected));
  expect(container.querySelector('.badge')).toHaveAttribute('aria-busy', 'false');
  expect(screen.getByText('Строк кода')).toBeVisible();
});

it('ничего не показывает, когда бэкенд не смог посчитать', async () => {
  getProjectStatsMock.mockResolvedValue({ linesOfCode: null });
  const { container } = render(<ProjectLinesOfCodeBadge />);

  await flushRequest();

  expect(container).toBeEmptyDOMElement();
});

it('ошибка запроса не показывается', async () => {
  getProjectStatsMock.mockRejectedValue(new Error('403'));
  const { container } = render(<ProjectLinesOfCodeBadge />);

  await flushRequest();

  expect(container).toBeEmptyDOMElement();
});
