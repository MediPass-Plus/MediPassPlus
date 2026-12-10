import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Register } from './register';

const api = 'http://localhost:5114/api';

describe('Register', () => {
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    http.verify();
  });

  async function create() {
    const fixture = TestBed.createComponent(Register);

    await fixture.whenStable();

    return fixture;
  }

  function fill(
    fixture: Awaited<ReturnType<typeof create>>,
    fullName: string,
    email: string,
    password: string,
    confirmPassword = password,
  ) {
    const compiled = fixture.nativeElement as HTMLElement;
    const values: [string, string][] = [
      ['#register-full-name', fullName],
      ['#register-email', email],
      ['#register-password', password],
      ['#register-confirm', confirmPassword],
    ];

    for (const [selector, value] of values) {
      const input = compiled.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  }

  function submit(fixture: Awaited<ReturnType<typeof create>>) {
    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
  }

  it('explains every client rule before calling the API', async () => {
    const fixture = await create();

    submit(fixture);
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Enter your full name.');
    expect(text).toContain('Enter a valid email address.');
    expect(text).toContain('Use at least 8 characters.');

    fill(fixture, '', '', 'Secret1!', 'Different1!');
    submit(fixture);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'The passwords do not match.',
    );
    http.expectNone(`${api}/Auth/register`);
  });

  it('creates a patient and returns to login with the email prefilled', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = await create();

    fill(fixture, 'Mona Ali', 'mona@example.com', 'Secret1!');
    submit(fixture);

    const request = http.expectOne(`${api}/Auth/register`);

    expect(request.request.body).toEqual({
      fullName: 'Mona Ali',
      email: 'mona@example.com',
      password: 'Secret1!',
      role: 'Patient',
    });

    request.flush({ message: 'Patient registered successfully.' });

    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { email: 'mona@example.com', registered: '1' },
    });
  });

  it('shows a server validation error under the field it names', async () => {
    const fixture = await create();

    fill(fixture, 'Mona Ali', 'mona@example.com', 'Secret1!');
    submit(fixture);

    http.expectOne(`${api}/Auth/register`).flush(
      {
        title: 'The account could not be created.',
        errors: { Email: ['That email is already registered.'] },
      },
      { status: 400, statusText: 'Bad Request' },
    );

    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('That email is already registered.');
  });
});
