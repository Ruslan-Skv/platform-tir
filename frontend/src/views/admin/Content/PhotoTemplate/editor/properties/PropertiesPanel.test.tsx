/** Панель свойств: настройки самого слоя идут раньше общих — иначе цвет иконки оказывается за краем панели. */
import { fireEvent, render, screen } from '@testing-library/react';

import {
  createEmptyDocument,
  createLayer,
} from '@/features/photo-template/document/template-document';
import type { TemplateLayer } from '@/features/photo-template/document/types';

import type { FragmentSelection } from '../hooks/usePhotoTemplateEditor';
import { PropertiesPanel } from './PropertiesPanel';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  '../fields/EditorFields.module.css',
  () => new Proxy({}, { get: (_, key) => (typeof key === 'string' ? String(key) : undefined) })
);
jest.mock(
  './ColorReplacements.module.css',
  () => new Proxy({}, { get: (_, key) => (typeof key === 'string' ? String(key) : undefined) })
);
jest.mock(
  './FontPicker.module.css',
  () => new Proxy({}, { get: (_, key) => (typeof key === 'string' ? String(key) : undefined) })
);
jest.mock(
  './PropertiesPanel.module.css',
  () => new Proxy({}, { get: (_, key) => (typeof key === 'string' ? String(key) : undefined) })
);

const SIZE = { width: 3024, height: 4032 };

function renderPanel(layer: TemplateLayer, fragment: FragmentSelection | null = null) {
  const document = { ...createEmptyDocument(SIZE), layers: [createLayer('photo', SIZE), layer] };
  const onStartFragment = jest.fn();
  const onFragmentChange = jest.fn();
  const onFragmentBackground = jest.fn();
  const onFragmentConfirm = jest.fn();
  const onFragmentCancel = jest.fn();
  render(
    <PropertiesPanel
      layer={layer}
      document={document}
      fontFiles={[]}
      picking={false}
      onPatch={() => {}}
      onStartPick={() => {}}
      onAlign={() => {}}
      onOpenIconPicker={() => {}}
      onReplacePicture={() => {}}
      uploading={false}
      fragment={fragment}
      cutting={false}
      onStartFragment={onStartFragment}
      onFragmentChange={onFragmentChange}
      onFragmentBackground={onFragmentBackground}
      onFragmentConfirm={onFragmentConfirm}
      onFragmentCancel={onFragmentCancel}
    />
  );
  return {
    onStartFragment,
    onFragmentChange,
    onFragmentBackground,
    onFragmentConfirm,
    onFragmentCancel,
  };
}

/** Идёт ли второй элемент в панели ниже первого. */
function isBelow(first: Element | null, second: Element | null) {
  if (!first || !second) throw new Error('Элемент панели не найден');
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

// у числовых полей нет доступного имени — ищем по подсказке всего поля
const xField = () =>
  document.querySelector('[title="Расстояние от левого края холста до слоя, px макета"] input');

describe('PropertiesPanel', () => {
  it('у иконки цвет идёт сразу под названием слоя, а положение — ниже', () => {
    renderPanel(createLayer('icon', SIZE));
    const color = screen.getByLabelText('Цвет — HEX-код');
    expect(isBelow(screen.getByDisplayValue('Иконка'), color)).toBe(true);
    expect(isBelow(color, xField())).toBe(true);
  });

  it('у фигуры заливка идёт сразу под названием слоя, а положение — ниже', () => {
    renderPanel(createLayer('shape', SIZE));
    const color = screen.getByLabelText('Цвет — HEX-код');
    expect(isBelow(screen.getByDisplayValue('Фигура'), color)).toBe(true);
    expect(isBelow(color, xField())).toBe(true);
  });

  it('у текста цвет текста идёт раньше положения слоя', () => {
    renderPanel(createLayer('text', SIZE));
    expect(isBelow(screen.getByLabelText('Цвет текста — HEX-код'), xField())).toBe(true);
  });
});

describe('PropertiesPanel: вырезание фрагмента', () => {
  const picture = createLayer('picture', SIZE);

  it('у картинки есть «Вырезать фрагмент» — кнопка начинает вырезание', () => {
    const { onStartFragment } = renderPanel({ ...picture, src: '/layout.png' });
    fireEvent.click(screen.getByRole('button', { name: 'Вырезать фрагмент' }));
    expect(onStartFragment).toHaveBeenCalledTimes(1);
  });

  it('пока идёт вырезание, вместо свойств слоя — координаты рамки, фон и кнопки', () => {
    const fragment: FragmentSelection = {
      layerId: picture.id,
      rect: { x: 467, y: 26, width: 103, height: 118 },
      removeBackground: false,
    };
    const handlers = renderPanel({ ...picture, src: '/layout.png', name: 'Макет' }, fragment);

    expect(screen.queryByRole('button', { name: 'Вырезать фрагмент' })).toBeNull();
    expect(screen.getByText(/Фрагмент из «Макет»/)).toBeInTheDocument();
    const fragmentX = screen
      .getByTitle('Расстояние от левого края холста до рамки, px макета')
      .querySelector('input');
    expect(fragmentX).toHaveValue(467);

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(handlers.onFragmentCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Убрать фон' }));
    expect(handlers.onFragmentBackground).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Вырезать' }));
    expect(handlers.onFragmentConfirm).toHaveBeenCalledTimes(1);
  });

  it('координаты рамки правятся числом', () => {
    const fragment: FragmentSelection = {
      layerId: picture.id,
      rect: { x: 467, y: 26, width: 103, height: 118 },
      removeBackground: false,
    };
    const { onFragmentChange } = renderPanel({ ...picture, src: '/layout.png' }, fragment);

    const width = screen.getByTitle('Ширина рамки, px макета').querySelector('input');
    fireEvent.change(width, { target: { value: '120' } });
    fireEvent.blur(width);

    expect(onFragmentChange).toHaveBeenCalledWith({ x: 467, y: 26, width: 120, height: 118 });
  });
});
