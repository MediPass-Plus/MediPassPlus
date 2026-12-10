import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { parseProblemDetails } from '../core/problem-details';
import { passwordProblem, PASSWORD_HINT } from './password-policy';
import { AuthService } from './auth.service';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Public patient registration (ACC-01, FR-ACC-03, MP-57).
 *
 * The role is fixed to Patient: the API refuses Doctor, Staff and Admin self-registration, and this screen never
 * offers them. Client rules mirror the server validators so a typo is explained before the call; a server
 * `ValidationProblemDetails` `errors` bag is shown under the same fields.
 */
@Component({
  selector: 'app-register',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.html',
  styleUrl: './auth-page.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly fullName = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly passwordHint = PASSWORD_HINT;

  fieldError(name: string): string | null {
    return this.fieldErrors()[name] ?? null;
  }

  submit(event: Event): void {
    event.preventDefault();

    if (this.submitting()) {
      return;
    }

    const fullName = this.fullName().trim();
    const email = this.email().trim();
    const password = this.password();
    const errors: Record<string, string> = {};

    if (fullName.length === 0) {
      errors['fullName'] = 'Enter your full name.';
    } else if (fullName.length > 100) {
      errors['fullName'] = 'Use at most 100 characters.';
    }

    if (!EMAIL_PATTERN.test(email)) {
      errors['email'] = 'Enter a valid email address.';
    } else if (email.length > 256) {
      errors['email'] = 'Use at most 256 characters.';
    }

    const passwordRule = passwordProblem(password);

    if (passwordRule !== null) {
      errors['password'] = passwordRule;
    }

    if (this.confirmPassword() !== password) {
      errors['confirmPassword'] = 'The passwords do not match.';
    }

    this.errorMessage.set(null);
    this.fieldErrors.set(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    this.submitting.set(true);

    this.auth.register(fullName, email, password).subscribe({
      next: () => {
        this.submitting.set(false);
        void this.router.navigate(['/login'], {
          queryParams: { email, registered: '1' },
        });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.showServerError(error);
      },
    });
  }

  private showServerError(error: unknown): void {
    const details = parseProblemDetails(error);
    const fields: Record<string, string> = {};

    for (const [name, messages] of Object.entries(details?.errors ?? {})) {
      const first = messages.find((message) => message.trim().length > 0);

      if (first !== undefined) {
        fields[name.charAt(0).toLowerCase() + name.slice(1)] = first;
      }
    }

    this.fieldErrors.set(fields);

    if (Object.keys(fields).length > 0) {
      return;
    }

    if (isNetworkError(error)) {
      this.errorMessage.set('The API is not reachable. Start the backend and try again.');
      return;
    }

    this.errorMessage.set(
      details?.detail ?? details?.title ?? 'Your account could not be created. Try again.',
    );
  }
}

function isNetworkError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status: unknown }).status === 0
  );
}
