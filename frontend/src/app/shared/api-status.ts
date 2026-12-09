import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ApiService } from '../core/api.service';
import { silentContext } from '../core/silent-request';

type ApiState = 'checking' | 'online' | 'offline';

/**
 * The shell's one real API call (MP-56).
 *
 * It calls the anonymous clinics endpoint through `ApiService` on every shell load. A failure is a quiet
 * "unreachable" badge, not a toast, so a stopped API does not spam every page.
 */
@Component({
  selector: 'app-api-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './api-status.html',
  styleUrl: './api-status.scss',
})
export class ApiStatus {
  private readonly api = inject(ApiService);

  readonly state = signal<ApiState>('checking');

  constructor() {
    this.check();
  }

  check(): void {
    this.state.set('checking');

    this.api
      .get<unknown>('/clinics?page=1&pageSize=1', { context: silentContext() })
      .subscribe({
        next: () => this.state.set('online'),
        error: () => this.state.set('offline'),
      });
  }
}
