import { TestBed } from '@angular/core/testing';

import { LoadingSpinner } from './loading-spinner';

describe('LoadingSpinner', () => {
  it('renders the label and size', async () => {
    await TestBed.configureTestingModule({ imports: [LoadingSpinner] }).compileComponents();

    const fixture = TestBed.createComponent(LoadingSpinner);
    fixture.componentRef.setInput('label', 'Loading the record');
    fixture.componentRef.setInput('size', 'sm');

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const spinner = compiled.querySelector('.spinner');

    expect(spinner?.classList.contains('spinner--sm')).toBe(true);
    expect(compiled.querySelector('.mp-visually-hidden')?.textContent).toContain(
      'Loading the record',
    );
    expect(spinner?.getAttribute('role')).toBe('status');
  });
});
