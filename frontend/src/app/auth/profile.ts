import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';

import { parseProblemDetails, retryAfterSeconds } from '../core/problem-details';
import { passwordProblem, PASSWORD_HINT } from './password-policy';
import { AuthService, Profile as AccountProfile } from './auth.service';
import { AuthSession } from './auth-session';

const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;

/**
 * The self-service account screen (FR-ACC-07, FR-ACC-08, MP-57, US-03, US-04).
 *
 * The account is always the token's account: the page shows the email and role read-only and writes only the name
 * and phone number. A password change ends every live refresh token on the server, so this page clears its local
 * session and returns to login with a notice instead of leaving a session that cannot refresh.
 */
@Component({
  selector: 'app-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.html',
  styleUrl: './auth-page.scss',
})
export class Profile implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly profile = signal<AccountProfile | null>(null);

  readonly fullName = signal('');
  readonly phoneNumber = signal('');
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly saved = signal(false);
  readonly profileFieldErrors = signal<Record<string, string>>({});

  readonly currentPassword = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly changing = signal(false);
  readonly passwordError = signal<string | null>(null);
  readonly passwordFieldErrors = signal<Record<string, string>>({});

  readonly passwordHint = PASSWORD_HINT;

  ngOnInit(): void {
    this.load();
  }

  /** Loads the caller's own profile; the account comes from the access token, never from the URL. */
  load(): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.auth.getProfile().subscribe({
      next: (profile) => {
        this.loading.set(false);
        this.applyProfile(profile);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);

        if (error.status !== 401) {
          this.loadError.set(this.message(error, 'Your profile could not be loaded. Try again.'));
        }
      },
    });
  }

  onFullNameInput(event: Event): void {
    this.fullName.set((event.target as HTMLInputElement).value);
    this.saved.set(false);
  }

  onPhoneInput(event: Event): void {
    this.phoneNumber.set((event.target as HTMLInputElement).value);
    this.saved.set(false);
  }

  save(event: Event): void {
    event.preventDefault();

    if (this.saving()) {
      return;
    }

    const fullName = this.fullName().trim();
    const phoneNumber = this.phoneNumber().trim();
    const errors: Record<string, string> = {};

    if (fullName.length === 0) {
      errors['fullName'] = 'Enter your full name.';
    } else if (fullName.length > 100) {
      errors['fullName'] = 'Use at most 100 characters.';
    }

    if (phoneNumber.length > 0 && !PHONE_PATTERN.test(phoneNumber)) {
      errors['phoneNumber'] = 'Use 7 to 15 digits; a leading + is allowed.';
    }

    this.saveError.set(null);
    this.saved.set(false);
    this.profileFieldErrors.set(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    this.saving.set(true);

    this.auth.updateProfile(fullName, phoneNumber.length === 0 ? null : phoneNumber).subscribe({
      next: (profile) => {
        this.saving.set(false);
        this.applyProfile(profile);
        this.saved.set(true);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.showProfileError(error);
      },
    });
  }

  changePassword(event: Event): void {
    event.preventDefault();

    if (this.changing()) {
      return;
    }

    const currentPassword = this.currentPassword();
    const newPassword = this.newPassword();
    const errors: Record<string, string> = {};

    if (currentPassword.length === 0) {
      errors['currentPassword'] = 'Enter your current password.';
    }

    const rule = passwordProblem(newPassword);

    if (rule !== null) {
      errors['newPassword'] = rule;
    } else if (newPassword === currentPassword) {
      errors['newPassword'] = 'The new password must be different from the current one.';
    }

    if (this.confirmPassword() !== newPassword) {
      errors['confirmPassword'] = 'The passwords do not match.';
    }

    this.passwordError.set(null);
    this.passwordFieldErrors.set(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    this.changing.set(true);

    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.changing.set(false);

        // The server revoked every refresh token of the account, including this tab's. Clear the local pair and
        // explain the next step instead of waiting for the first failed refresh (FR-ACC-06, FR-ACC-08).
        this.session.clear();
        void this.router.navigate(['/login'], { queryParams: { passwordChanged: '1' } });
      },
      error: (error: HttpErrorResponse) => {
        this.changing.set(false);
        this.showPasswordError(error);
      },
    });
  }

  fieldError(errors: Record<string, string>, name: string): string | null {
    return errors[name] ?? null;
  }

  private applyProfile(profile: AccountProfile): void {
    this.profile.set(profile);
    this.fullName.set(profile.fullName);
    this.phoneNumber.set(profile.phoneNumber ?? '');
    this.profileFieldErrors.set({});
  }

  private showProfileError(error: HttpErrorResponse): void {
    const fields = readFieldErrors(error);

    this.profileFieldErrors.set(fields);

    if (Object.keys(fields).length > 0) {
      return;
    }

    this.saveError.set(this.message(error, 'Your profile could not be saved. Try again.'));
  }

  private showPasswordError(error: HttpErrorResponse): void {
    const fields = readFieldErrors(error);

    this.passwordFieldErrors.set(fields);

    if (Object.keys(fields).length > 0) {
      return;
    }

    if (error.status === 429) {
      const seconds = retryAfterSeconds(error);

      this.passwordError.set(
        seconds === null
          ? 'Too many password-change attempts. Wait a moment and try again.'
          : `Too many password-change attempts. Try again in ${seconds} seconds.`,
      );
      return;
    }

    this.passwordError.set(this.message(error, 'Your password could not be changed. Try again.'));
  }

  private message(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return 'The API is not reachable. Start the backend and try again.';
    }

    const details = parseProblemDetails(error);

    return details?.detail ?? details?.title ?? fallback;
  }
}

/** The server's `errors` bag with the DTO member names mapped to the camelCase field names used here. */
function readFieldErrors(error: unknown): Record<string, string> {
  const details = parseProblemDetails(error);
  const fields: Record<string, string> = {};

  for (const [name, messages] of Object.entries(details?.errors ?? {})) {
    const first = messages.find((message) => message.trim().length > 0);

    if (first !== undefined) {
      fields[name.charAt(0).toLowerCase() + name.slice(1)] = first;
    }
  }

  return fields;
}
