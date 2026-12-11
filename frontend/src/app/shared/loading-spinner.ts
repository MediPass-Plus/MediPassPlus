import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A small, accessible busy indicator for any screen that waits on the API (MP-56). */
@Component({
  selector: 'app-loading-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './loading-spinner.html',
  styleUrl: './loading-spinner.scss',
})
export class LoadingSpinner {
  readonly label = input('Loading');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
}
