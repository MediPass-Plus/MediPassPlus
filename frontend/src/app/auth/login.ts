import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { parseProblemDetails, retryAfterSeconds } from '../core/problem-details';
import { landingRoute } from './auth-routes';
import { AuthService } from './auth.service';
import { AuthSession } from './auth-session';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The sign-in screen (ACC-01, FR-ACC-04, MP-57).
 *
 * It signs any role in and opens that role's area, or the `returnUrl` the auth interceptor saved when a session
 * expired. A refusal is rendered as the API's safe ProblemDetails detail; the form never logs the email or the
 * password (FR-PRV-08).
 */
@Component({
  selector: 'app-login',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.html',
  styleUrl: './auth-page.scss',
})
export class Login implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  /** Query parameters bound by `withComponentInputBinding`. */
  readonly emailParam = input<string | undefined>(undefined, { alias: 'email' });
  readonly registered = input<string | undefined>(undefined);
  readonly expired = input<string | undefined>(undefined);
  readonly passwordChanged = input<string | undefined>(undefined);
  readonly returnUrl = input<string | undefined>(undefined);

  readonly email = signal('');
  readonly password = signal('');
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly notice = computed(() => {
    if (this.passwordChanged() === '1') {
      return 'Password changed. Sign in again with your new password.';
    }

    if (this.registered() === '1') {
      return 'Account created. Sign in to continue.';
    }

    if (this.expired() === '1') {
      return 'Your session expired. Sign in again.';
    }

    return null;
  });

  ngOnInit(): void {
    this.email.set(this.emailParam() ?? '');
  }

  submit(event: Event): void {
    event.preventDefault();

    if (this.submitting()) {
      return;
    }

    const email = this.email().trim();
    const password = this.password();

    if (!EMAIL_PATTERN.test(email)) {
      this.errorMessage.set('Enter a valid email address.');
      return;
    }

    if (password.length === 0) {
      this.errorMessage.set('Enter your password.');
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    this.auth.login(email, password).subscribe({
      next: () => {
        this.submitting.set(false);
        this.password.set('');

        const target = this.safeReturnUrl();
        void this.router.navigateByUrl(target ?? landingRoute(this.session));
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        this.errorMessage.set(this.signInMessage(error));
      },
    });
  }

  private safeReturnUrl(): string | null {
    const target = this.returnUrl();

    // Only an in-app absolute path is followed, so a crafted `returnUrl` cannot leave the application.
    return target !== undefined && target.startsWith('/') && !target.startsWith('//')
      ? target
      : null;
  }

  private signInMessage(error: HttpErrorResponse): string {
    switch (error.status) {
      case 401:
        return 'Email or password is incorrect.';
      case 400:
        return this.problemMessage(error, 'Check the email and password and try again.');
      case 429: {
        const seconds = retryAfterSeconds(error);

        return seconds === null
          ? 'Too many sign-in attempts. Wait a moment and try again.'
          : `Too many sign-in attempts. Try again in ${seconds} seconds.`;
      }
      case 0:
        return 'The API is not reachable. Start the backend and try again.';
      default:
        return 'Sign-in failed. Try again.';
    }
  }

  private problemMessage(error: HttpErrorResponse, fallback: string): string {
    const details = parseProblemDetails(error);

    return details?.detail ?? details?.title ?? fallback;
  }
}
