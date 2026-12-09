import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The reference page for the MediPass+ visual identity (ADR-0016).
 *
 * It renders the tokens and shared classes that every product screen must reuse. It carries synthetic
 * example data only; no real patient data belongs on this page.
 */
@Component({
  selector: 'app-design-system',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './design-system.scss',
  templateUrl: './design-system.html',
})
export class DesignSystem {
  readonly colorTokens = [
    { name: 'Primary', value: '#1a56db' },
    { name: 'Primary hover', value: '#1548b8' },
    { name: 'Text', value: '#111827' },
    { name: 'Text muted', value: '#4b5563' },
    { name: 'Border', value: '#d7dbe0' },
    { name: 'Success', value: '#d1fadf' },
    { name: 'Danger', value: '#fee4e2' },
    { name: 'Warning', value: '#fef3c7' },
    { name: 'Info', value: '#e0f2fe' },
  ] as const;

  readonly spacingTokens = [
    { name: 'space-1', value: '0.25rem' },
    { name: 'space-2', value: '0.5rem' },
    { name: 'space-3', value: '0.75rem' },
    { name: 'space-4', value: '1rem' },
    { name: 'space-6', value: '1.5rem' },
    { name: 'space-8', value: '2rem' },
    { name: 'space-12', value: '3rem' },
  ] as const;
}
