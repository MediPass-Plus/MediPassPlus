import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { App } from './app';
import { ApiService } from './core/api.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get: () => of({}) } },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders the shell and every role route', async () => {
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const nav = compiled.querySelector('.app-nav');

    expect(compiled.querySelector('.app-brand')?.textContent).toContain('MediPass+');
    expect(nav?.textContent).toContain('Home');
    expect(nav?.textContent).toContain('Patient');
    expect(nav?.textContent).toContain('Doctor');
    expect(nav?.textContent).toContain('Staff');
    expect(nav?.textContent).toContain('Admin');
    expect(nav?.textContent).toContain('Design system');
    expect(compiled.querySelector('app-toast-host')).not.toBeNull();
    expect(compiled.querySelector('.app-footer')?.textContent).toContain(
      'Privacy-first medical history',
    );
    expect(compiled.querySelector('.skip-link')?.getAttribute('href')).toBe('#main-content');
  });
});
