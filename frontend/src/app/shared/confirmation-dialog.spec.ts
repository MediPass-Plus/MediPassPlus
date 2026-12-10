import { TestBed } from '@angular/core/testing';

import { ConfirmationDialog } from './confirmation-dialog';

describe('ConfirmationDialog', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ConfirmationDialog] }).compileComponents();
  });

  it('opens, confirms and closes', async () => {
    const fixture = TestBed.createComponent(ConfirmationDialog);
    const component = fixture.componentInstance;
    const confirmed = vi.fn();

    component.confirmed.subscribe(confirmed);
    fixture.componentRef.setInput('title', 'End access?');
    fixture.componentRef.setInput('message', 'The doctor will lose access immediately.');
    fixture.componentRef.setInput('confirmLabel', 'End access');

    component.open();
    await fixture.whenStable();

    const dialog = (fixture.nativeElement as HTMLElement).querySelector('.dialog');

    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.textContent).toContain('End access?');
    expect(dialog?.textContent).toContain('The doctor will lose access immediately.');

    dialog?.querySelector<HTMLButtonElement>('.mp-button:not(.mp-button--secondary)')?.click();
    await fixture.whenStable();

    expect(confirmed).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('.dialog')).toBeNull();
  });

  it('cancels on Escape', async () => {
    const fixture = TestBed.createComponent(ConfirmationDialog);
    const component = fixture.componentInstance;
    const cancelled = vi.fn();

    component.cancelled.subscribe(cancelled);
    component.open();
    await fixture.whenStable();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();

    expect(cancelled).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('.dialog')).toBeNull();
  });
});
