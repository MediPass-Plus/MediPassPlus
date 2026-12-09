import { TestBed } from '@angular/core/testing';

import { ToastHost } from './toast-host';
import { ToastService } from './toast.service';

describe('ToastHost', () => {
  let toast: ToastService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ToastHost] }).compileComponents();
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => toast.clear());

  it('renders and dismisses a toast', async () => {
    const fixture = TestBed.createComponent(ToastHost);
    toast.show('Saved.', 'success', 60_000);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.toast')?.textContent).toContain('Saved.');
    expect(compiled.querySelector('.toast')?.getAttribute('role')).toBe('status');

    compiled.querySelector<HTMLButtonElement>('.toast__dismiss')?.click();
    await fixture.whenStable();

    expect(compiled.querySelector('.toast')).toBeNull();
  });

  it('uses an alert role for a danger toast', async () => {
    const fixture = TestBed.createComponent(ToastHost);
    toast.show('Access denied.', 'danger', 60_000);

    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.toast')?.getAttribute('role')).toBe('alert');
  });
});
