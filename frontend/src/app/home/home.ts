import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The role-area landing page for the F1 shell (MP-56). */
@Component({
  selector: 'app-home',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly areas = [
    {
      path: '/patient',
      role: 'Patient',
      title: 'Patient area',
      description: 'Appointments, medical history and reports.',
    },
    {
      path: '/doctor',
      role: 'Doctor',
      title: 'Doctor area',
      description: 'The daily schedule and the visit workspace.',
    },
    {
      path: '/staff',
      role: 'Staff',
      title: 'Staff area',
      description: 'Clinic schedule, slots and check-in.',
    },
    {
      path: '/admin',
      role: 'Admin',
      title: 'Admin area',
      description: 'Accounts, clinics and the counts dashboard.',
    },
  ] as const;
}
