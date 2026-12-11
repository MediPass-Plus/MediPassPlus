import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AreaPlaceholder } from './area-placeholder';

describe('AreaPlaceholder', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AreaPlaceholder],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders the route data', async () => {
    const fixture = TestBed.createComponent(AreaPlaceholder);

    fixture.componentRef.setInput('eyebrow', 'Doctor area');
    fixture.componentRef.setInput('title', 'Today');
    fixture.componentRef.setInput('message', 'The doctor screen will replace this scaffold.');

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.mp-eyebrow')?.textContent).toContain('Doctor area');
    expect(compiled.querySelector('h1')?.textContent).toContain('Today');
    expect(compiled.textContent).toContain('The doctor screen will replace this scaffold.');
  });
});
