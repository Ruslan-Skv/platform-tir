/** Панель свойств: настройки самого слоя идут раньше общих — иначе цвет иконки оказывается за краем панели. */
import { render, screen } from '@testing-library/react';

import {
  createEmptyDocument,
  createLayer,
} from '@/features/photo-template/document/template-document';
import type { TemplateLayer } from '@/features/photo-template/document/types';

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

function renderPanel(layer: TemplateLayer) {
  const document = { ...createEmptyDocument(SIZE), layers: [createLayer('photo', SIZE), layer] };
  return render(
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
    />
  );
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
