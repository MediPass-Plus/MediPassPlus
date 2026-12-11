import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EmptyState } from './empty-state';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state title="No reports yet" message="Upload a report to see it here.">
      <button type="button">Upload</button>
    </app-empty-state>
  `,
})
class Host {}

describe('EmptyState', () => {
  it('renders the copy and projects the action', async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();

    const fixture = TestBed.createComponent(Host);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.empty-state__title')?.textContent).toContain('No reports yet');
    expect(compiled.textContent).toContain('Upload a report to see it here.');
    expect(compiled.querySelector('.empty-state__action button')?.textContent).toContain('Upload');
  });
});
