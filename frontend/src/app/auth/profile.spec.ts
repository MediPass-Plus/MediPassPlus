import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthSession } from './auth-session';
import { AuthService, Profile as AccountProfile } from './auth.service';
import { Profile } from './profile';

const profile: AccountProfile = {
  fullName: 'Mona Ali',
  phoneNumber: '+201234567890',
  email: 'mona@example.com',
  role: 'Patient',
};

const tokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
  roles: ['Patient'],
};

describe('Profile', () => {
  const auth = {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
  };

  let router: Router;
  let session: AuthSession;

  beforeEach(async () => {
    sessionStorage.clear();
    auth.getProfile.mockReturnValue(of(profile));
    auth.updateProfile.mockImplementation((fullName: string, phoneNumber: string | null) =>
      of({ ...profile, fullName, phoneNumber }),
    );
    auth.changePassword.mockReturnValue(of({ message: 'Password changed successfully.' }));

    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();

    router = TestBed.inject(Router);
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    session.clear();
    sessionStorage.clear();
    auth.getProfile.mockReset();
    auth.updateProfile.mockReset();
    auth.changePassword.mockReset();
  });

  async function create() {
    const fixture = TestBed.createComponent(Profile);

    await fixture.whenStable();

    return fixture;
  }

  function input(fixture: Awaited<ReturnType<typeof create>>, selector: string, value: string) {
    const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      selector,
    )!;

    element.value = value;
    element.dispatchEvent(new Event('input'));
  }

  it('loads the token account and shows email and role read-only', async () => {
    const fixture = await create();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('mona@example.com');
    expect(compiled.textContent).toContain('Patient');
    expect(compiled.querySelector<HTMLInputElement>('#profile-full-name')?.value).toBe('Mona Ali');
    expect(compiled.querySelector<HTMLInputElement>('#profile-phone')?.value).toBe('+201234567890');
  });

  it('saves the name and phone number and confirms it', async () => {
    const fixture = await create();

    input(fixture, '#profile-full-name', 'Mona Hassan');
    input(fixture, '#profile-phone', '+201111111111');

    (fixture.nativeElement as HTMLElement)
      .querySelectorAll('form')[0]
      .dispatchEvent(new Event('submit'));

    expect(auth.updateProfile).toHaveBeenCalledWith('Mona Hassan', '+201111111111');

    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.mp-alert--success')?.textContent,
    ).toContain('saved');
  });

  it('refuses a mismatched confirmation without calling the API', async () => {
    const fixture = await create();

    input(fixture, '#profile-current-password', 'Old1!pass');
    input(fixture, '#profile-new-password', 'New1!pass');
    input(fixture, '#profile-confirm-password', 'Different1!');

    (fixture.nativeElement as HTMLElement)
      .querySelectorAll('form')[1]
      .dispatchEvent(new Event('submit'));

    expect(auth.changePassword).not.toHaveBeenCalled();

    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'The passwords do not match.',
    );
  });

  it('changes the password, clears the local session and returns to login', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    session.start(tokens);

    const fixture = await create();

    input(fixture, '#profile-current-password', 'Old1!pass');
    input(fixture, '#profile-new-password', 'New1!pass');
    input(fixture, '#profile-confirm-password', 'New1!pass');

    (fixture.nativeElement as HTMLElement)
      .querySelectorAll('form')[1]
      .dispatchEvent(new Event('submit'));

    expect(auth.changePassword).toHaveBeenCalledWith('Old1!pass', 'New1!pass');
    expect(session.signedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { passwordChanged: '1' },
    });
  });
});
