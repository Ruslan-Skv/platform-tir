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
const textLayer = createLayer('text', SIZE);
const template = { ...empty, layers: [...empty.layers, textLayer] };

function renderPanel(
  uploadingPicture = false,
  clipboardName = '',
  selectedLayerId: string | null = null
) {
  const onAdd = jest.fn();
  const onAddPicture = jest.fn();
  const onAddIcon = jest.fn();
  const onCopy = jest.fn();
  const onPaste = jest.fn();
  render(
    <LayersPanel
      document={template}
      selectedLayerId={selectedLayerId}
      uploadingPicture={uploadingPicture}
      onSelect={jest.fn()}
      onToggleVisible={jest.fn()}
      onToggleLock={jest.fn()}
      onMove={jest.fn()}
      onReorder={jest.fn()}
      onDuplicate={jest.fn()}
      onRemove={jest.fn()}
      onCopy={onCopy}
      clipboardName={clipboardName}
      onPaste={onPaste}
      onAdd={onAdd}
      onAddPicture={onAddPicture}
      onAddIcon={onAddIcon}
    />
  );
  return { onAdd, onAddPicture, onAddIcon, onCopy, onPaste };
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

describe('LayersPanel: буфер обмена слоем', () => {
  it('«Копировать» — у выделенного слоя и передаёт его id', () => {
    const { onCopy } = renderPanel(false, '', textLayer.id);
    fireEvent.click(screen.getByRole('button', { name: 'Копировать' }));
    expect(onCopy).toHaveBeenCalledWith(textLayer.id);
  });

  it('«Вставить слой» выключен при пустом буфере и вставляет, когда в буфере слой', () => {
    const empty = renderPanel(false, '');
    expect(screen.getByRole('button', { name: 'Вставить слой' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Вставить слой' }).title).toMatch(
      /Сначала скопируйте/
    );

    fireEvent.click(screen.getByRole('button', { name: 'Вставить слой' }));
    expect(empty.onPaste).not.toHaveBeenCalled();
  });

  it('со слоем в буфере кнопка называет его и вставляет', () => {
    const { onPaste } = renderPanel(false, 'Логотип');
    const paste = screen.getByRole('button', { name: 'Вставить слой' });
    expect(paste).toBeEnabled();
    expect(paste.title).toContain('«Логотип»');

    fireEvent.click(paste);
    expect(onPaste).toHaveBeenCalledTimes(1);
  });
});
