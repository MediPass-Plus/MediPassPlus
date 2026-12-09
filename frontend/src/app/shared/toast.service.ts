import { Injectable, signal } from '@angular/core';

export type ToastKind = 'info' | 'success' | 'warning' | 'danger';

export interface Toast {
  readonly id: number;
  readonly message: string;
  readonly kind: ToastKind;
}

/**
 * The shell's one notification queue (MP-56).
 *
 * It carries short, user-facing messages only. Medical content, tokens, codes and request bodies never belong
 * in a toast (FR-PRV-08).
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly toastsValue = signal<readonly Toast[]>([]);
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private nextId = 1;

  readonly toasts = this.toastsValue.asReadonly();

  /** Adds a toast and returns its id, or 0 when the message is empty. */
  show(message: string, kind: ToastKind = 'info', durationMs = 6000): number {
    const text = message.trim();

    if (text.length === 0) {
      return 0;
    }

    const id = this.nextId++;
    const toast: Toast = { id, message: text, kind };

    this.toastsValue.update((toasts) => [...toasts, toast]);

    if (durationMs > 0) {
      this.timers.set(
        id,
        setTimeout(() => this.dismiss(id), durationMs),
      );
    }

    return id;
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);

    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(id);
    }

    this.toastsValue.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }

  clear(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }

    this.timers.clear();
    this.toastsValue.set([]);
  }
}
