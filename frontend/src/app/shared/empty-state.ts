import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The shared empty state, with a projected action such as "Upload a report" (MP-56). */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './empty-state.html',
  styleUrl: './empty-state.scss',
})
export class EmptyState {
  readonly title = input('Nothing here yet');
  readonly message = input('');
}
