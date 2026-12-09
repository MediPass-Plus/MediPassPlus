import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthSession } from './auth/auth-session';
import { AuthService } from './auth/auth.service';
import { ApiStatus } from './shared/api-status';
import { ToastHost } from './shared/toast-host';

/**
 * The application shell (MP-56, MP-57). The navigation only offers the areas the signed-in account can open; a
 * signed-out visitor sees the public pages and the two account actions instead.
 */
@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ApiStatus, ToastHost],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly session = inject(AuthSession);

  /** Ends the local session immediately, revokes the refresh token in the background and shows the login screen. */
  signOut(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
