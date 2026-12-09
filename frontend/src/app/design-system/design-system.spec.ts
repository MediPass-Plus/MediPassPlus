import { TestBed } from '@angular/core/testing';

import { ToastService } from '../shared/toast.service';
import { DesignSystem } from './design-system';

describe('DesignSystem', () => {
  let toast: ToastService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DesignSystem],
    }).compileComponents();

    toast = TestBed.inject(ToastService);
  });

  afterEach(() => toast.clear());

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

  it('renders the shared components and opens the confirmation dialog', async () => {
    const fixture = TestBed.createComponent(DesignSystem);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(compiled.querySelectorAll('button'));

    expect(compiled.querySelector('app-loading-spinner')).not.toBeNull();
    expect(compiled.querySelector('app-empty-state')).not.toBeNull();

    buttons.find((button) => button.textContent?.includes('Open confirmation'))?.click();
    await fixture.whenStable();

    expect(compiled.querySelector('.dialog')?.textContent).toContain('End access?');

    buttons.find((button) => button.textContent?.includes('Show a toast'))?.click();

    expect(toast.toasts()).toHaveLength(1);
    expect(toast.toasts()[0].message).toBe('This is a shared toast.');
  });
});
