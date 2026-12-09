/** Панель слоёв: кнопки добавления — четыре одинаковые, вид фигуры выбирается списком под ними. */
import { fireEvent, render, screen } from '@testing-library/react';

import {
  createEmptyDocument,
  createLayer,
} from '@/features/photo-template/document/template-document';

import { LayersPanel } from './LayersPanel';

// Стили-модули в jest не транслируются: достаточно имён классов
jest.mock(
  './LayersPanel.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
jest.mock(
  '../fields/EditorFields.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

const SIZE = { width: 3024, height: 4032 };
const empty = createEmptyDocument(SIZE);
const template = { ...empty, layers: [...empty.layers, createLayer('text', SIZE)] };

function renderPanel(uploadingPicture = false) {
  const onAdd = jest.fn();
  const onAddPicture = jest.fn();
  const onAddIcon = jest.fn();
  render(
    <LayersPanel
      document={template}
      selectedLayerId={null}
      uploadingPicture={uploadingPicture}
      onSelect={jest.fn()}
      onToggleVisible={jest.fn()}
      onToggleLock={jest.fn()}
      onMove={jest.fn()}
      onReorder={jest.fn()}
      onDuplicate={jest.fn()}
      onRemove={jest.fn()}
      onAdd={onAdd}
      onAddPicture={onAddPicture}
      onAddIcon={onAddIcon}
    />
  );
  return { onAdd, onAddPicture, onAddIcon };
}

/** Кнопки добавления в том порядке, в каком они идут в блоке */
const addButtons = () =>
  Array.from(document.querySelector('.addGrid')?.children ?? []).map((item) => item.textContent);

describe('LayersPanel: добавление слоёв', () => {
  it('четыре кнопки в одном порядке — текст, фигура, иконка, картинка', () => {
    renderPanel();
    expect(addButtons()).toEqual(['+ Текст', '+ Фигура', '+ Иконка', '+ Картинка']);
  });

  it('текст и иконка добавляются своими кнопками', () => {
    const { onAdd, onAddIcon } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '+ Текст' }));
    expect(onAdd).toHaveBeenCalledWith('text');
    fireEvent.click(screen.getByRole('button', { name: '+ Иконка' }));
    expect(onAddIcon).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('«+ Фигура» добавляет прямоугольник по умолчанию, а после выбора — круг или линию', () => {
    const { onAdd } = renderPanel();
    const kind = screen.getByLabelText('Вид фигуры');
    expect(kind).toHaveValue('rect');

    fireEvent.click(screen.getByRole('button', { name: '+ Фигура' }));
    expect(onAdd).toHaveBeenLastCalledWith('shape', { shape: 'rect' });

    fireEvent.change(kind, { target: { value: 'ellipse' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Фигура' }));
    expect(onAdd).toHaveBeenLastCalledWith('shape', { shape: 'ellipse' });

    fireEvent.change(kind, { target: { value: 'line' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Фигура' }));
    expect(onAdd).toHaveBeenLastCalledWith('shape', { shape: 'line' });
    // сам выбор вида слоя не добавляет
    expect(onAdd).toHaveBeenCalledTimes(3);
  });

  it('«+ Картинка» — поле файла: выбранный файл уходит на загрузку', () => {
    const { onAddPicture } = renderPanel();
    const file = new File(['<svg />'], 'logo.svg', { type: 'image/svg+xml' });
    const input = screen.getByLabelText('+ Картинка');
    fireEvent.change(input, { target: { files: [file] } });
    expect(onAddPicture).toHaveBeenCalledWith(file);
  });

  it('пока картинка загружается, кнопка показывает ход работы', () => {
    renderPanel(true);
    expect(addButtons()).toEqual(['+ Текст', '+ Фигура', '+ Иконка', 'Загрузка…']);
  });
});
