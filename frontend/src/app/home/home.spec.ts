import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Home } from './home';

describe('Home', () => {
  it('links to every role area and the design system', async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(Home);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const hrefs = Array.from(compiled.querySelectorAll('a')).map((link) =>
      link.getAttribute('href'),
    );

    expect(hrefs).toContain('/patient');
    expect(hrefs).toContain('/doctor');
    expect(hrefs).toContain('/staff');
    expect(hrefs).toContain('/admin');
    expect(hrefs).toContain('/design-system');
  });
});
