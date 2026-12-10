import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The route scaffold F1 ships for every role area; the feature ticket replaces it (MP-56). */
@Component({
  selector: 'app-area-placeholder',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-placeholder.html',
  styleUrl: './area-placeholder.scss',
})
export class AreaPlaceholder {
  readonly eyebrow = input('MediPass+');
  readonly title = input('Area');
  readonly message = input('');
}
