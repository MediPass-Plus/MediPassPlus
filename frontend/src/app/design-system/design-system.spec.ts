import { TestBed } from '@angular/core/testing';

import { DesignSystem } from './design-system';

describe('DesignSystem', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DesignSystem],
    }).compileComponents();
  });

  it('renders the identity reference', async () => {
    const fixture = TestBed.createComponent(DesignSystem);
    const component = fixture.componentInstance;

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain('Design system');
    expect(compiled.querySelectorAll('.swatch')).toHaveLength(component.colorTokens.length);
    expect(compiled.querySelector('.mp-button')?.textContent).toContain('Primary action');
    expect(compiled.querySelector('.mp-table')).not.toBeNull();
  });
});
