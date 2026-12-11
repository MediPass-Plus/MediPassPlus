import { TestBed } from '@angular/core/testing';

import { ToastService } from './toast.service';

describe('ToastService', () => {
  let toast: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    toast.clear();
    vi.useRealTimers();
  });

  it('adds, dismisses and clears notifications', () => {
    const first = toast.show('Saved.', 'success');
    const second = toast.show('Check the form.', 'warning');

    expect(toast.toasts()).toHaveLength(2);
    expect(toast.toasts()[0]).toEqual({ id: first, message: 'Saved.', kind: 'success' });

    toast.dismiss(first);
    expect(toast.toasts()).toHaveLength(1);
    expect(toast.toasts()[0].id).toBe(second);

    toast.clear();
    expect(toast.toasts()).toHaveLength(0);
  });

  it('drops an empty message', () => {
    expect(toast.show('   ')).toBe(0);
    expect(toast.toasts()).toHaveLength(0);
  });

  it('dismisses itself after the duration', () => {
    vi.useFakeTimers();
    toast.show('Saved.', 'success', 1000);

    vi.advanceTimersByTime(1000);

    expect(toast.toasts()).toHaveLength(0);
  });
});
