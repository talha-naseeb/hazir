import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select } from '../components/ui/Select';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Select custom dropdown component', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  const renderSelect = async (
    initialValue = 'ALPHA',
    onExternalChange?: (value: string) => void,
    options: { disabled?: boolean; disableBeta?: boolean } = {},
  ) => {
    const Harness: React.FC = () => {
      const [val, setVal] = useState(initialValue);
      return React.createElement(
        Select,
        {
          id: 'test-select',
          'aria-label': 'Test selector',
          value: val,
          disabled: options.disabled,
          onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
            setVal(event.target.value);
            onExternalChange?.(event.target.value);
          },
        },
        React.createElement('option', { value: 'ALPHA' }, 'Alpha Option'),
        React.createElement(
          'option',
          { value: 'BETA', disabled: options.disableBeta },
          'Beta Option',
        ),
        React.createElement('option', { value: 'GAMMA' }, 'Gamma Option'),
      );
    };

    await act(async () => {
      root.render(React.createElement(Harness));
    });
  };

  it('opens portal listbox on trigger click, renders options, and fires onChange when selecting', async () => {
    const onChangeSpy = vi.fn();
    await renderSelect('ALPHA', onChangeSpy);

    const combobox = container.querySelector(
      'button[role="combobox"][id="test-select"]',
    ) as HTMLButtonElement;
    expect(combobox).toBeTruthy();
    expect(combobox.textContent).toContain('Alpha Option');
    expect(combobox.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      combobox.click();
    });

    expect(combobox.getAttribute('aria-expanded')).toBe('true');
    const listbox = document.body.querySelector('[role="listbox"]') as HTMLElement;
    expect(listbox).toBeTruthy();
    expect(listbox.className).toContain('bg-surface-card');
    expect(listbox.className).not.toContain('/98');

    const optionBtns = Array.from(listbox!.querySelectorAll('[role="option"]')) as HTMLButtonElement[];
    expect(optionBtns.map((btn) => btn.textContent)).toEqual([
      'Alpha Option',
      'Beta Option',
      'Gamma Option',
    ]);

    await act(async () => {
      optionBtns[2].click();
    });

    expect(onChangeSpy).toHaveBeenCalledWith('GAMMA');
    expect(combobox.textContent).toContain('Gamma Option');
    expect(combobox.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();

    const hiddenSelect = container.querySelector(
      'select[aria-label="Test selector"]',
    ) as HTMLSelectElement;
    expect(hiddenSelect.value).toBe('GAMMA');
    expect(hiddenSelect.id).toBe('');
  });

  it('supports keyboard ArrowDown, Enter, and Escape while stopping Escape propagation to parent dialogs', async () => {
    const onChangeSpy = vi.fn();
    const windowEscapeSpy = vi.fn();
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        windowEscapeSpy();
      }
    };
    window.addEventListener('keydown', handleWindowKeyDown);

    try {
      await renderSelect('ALPHA', onChangeSpy);
      const combobox = container.querySelector('button[role="combobox"]') as HTMLButtonElement;

      // Open via ArrowDown on trigger
      await act(async () => {
        combobox.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        );
      });
      expect(document.body.querySelector('[role="listbox"]')).toBeTruthy();

      // Move to BETA via ArrowDown, then Escape (must close menu without firing window listener)
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        );
      });
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
      });

      expect(document.body.querySelector('[role="listbox"]')).toBeNull();
      expect(windowEscapeSpy).not.toHaveBeenCalled();
      expect(onChangeSpy).not.toHaveBeenCalled();

      // Reopen via Enter, ArrowDown twice -> GAMMA, commit with Enter
      await act(async () => {
        combobox.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
      });
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        );
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
        );
      });
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
      });

      expect(onChangeSpy).toHaveBeenCalledWith('GAMMA');
      expect(combobox.textContent).toContain('Gamma Option');
    } finally {
      window.removeEventListener('keydown', handleWindowKeyDown);
    }
  });

  it('prevents interaction when Select or an individual option is disabled', async () => {
    const disabledSpy = vi.fn();
    await renderSelect('ALPHA', disabledSpy, { disabled: true });

    const disabledCombo = container.querySelector('button[role="combobox"]') as HTMLButtonElement;
    expect(disabledCombo.disabled).toBe(true);
    await act(async () => {
      disabledCombo.click();
    });
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();

    const optSpy = vi.fn();
    await renderSelect('ALPHA', optSpy, { disableBeta: true });
    const combobox = container.querySelector('button[role="combobox"]') as HTMLButtonElement;
    await act(async () => {
      combobox.click();
    });

    const betaBtn = Array.from(
      document.body.querySelectorAll('[role="listbox"] [role="option"]'),
    )[1] as HTMLButtonElement;
    expect(betaBtn.disabled).toBe(true);

    await act(async () => {
      betaBtn.click();
    });
    expect(optSpy).not.toHaveBeenCalled();
    expect(combobox.textContent).toContain('Alpha Option');
    expect(document.body.querySelector('[role="listbox"]')).toBeTruthy();
  });

  it('closes the menu on outside mousedown', async () => {
    await renderSelect('ALPHA');
    const combobox = container.querySelector('button[role="combobox"]') as HTMLButtonElement;

    await act(async () => {
      combobox.click();
    });
    expect(document.body.querySelector('[role="listbox"]')).toBeTruthy();

    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    expect(combobox.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps visible trigger synced when change event is dispatched on the hidden native select', async () => {
    const onChangeSpy = vi.fn();
    await renderSelect('ALPHA', onChangeSpy);

    const hiddenSelect = container.querySelector(
      'select[aria-label="Test selector"]',
    ) as HTMLSelectElement;
    const combobox = container.querySelector('button[role="combobox"]') as HTMLButtonElement;

    await act(async () => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      descriptor?.set?.call(hiddenSelect, 'BETA');
      hiddenSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(onChangeSpy).toHaveBeenCalledWith('BETA');
    expect(combobox.textContent).toContain('Beta Option');
  });
});
