import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'home',
    loadComponent: () => import('./home/home').then((module) => module.Home),
    title: 'MediPass+',
  },
  {
    path: 'patient',
    loadComponent: () =>
      import('./shared/area-placeholder').then((module) => module.AreaPlaceholder),
    data: {
      eyebrow: 'Patient area',
      title: 'Your medical record',
      message: 'Appointments, medical history and reports will live here.',
    },
    title: 'Patient area - MediPass+',
  },
  {
    path: 'doctor',
    loadComponent: () =>
      import('./shared/area-placeholder').then((module) => module.AreaPlaceholder),
    data: {
      eyebrow: 'Doctor area',
      title: 'Today and the visit workspace',
      message: 'The daily schedule and the visit-access screens will live here.',
    },
    title: 'Doctor area - MediPass+',
  },
  {
    path: 'staff',
    loadComponent: () =>
      import('./shared/area-placeholder').then((module) => module.AreaPlaceholder),
    data: {
      eyebrow: 'Staff area',
      title: 'Clinic operations',
      message: 'The clinic schedule, slots and check-in screens will live here.',
    },
    title: 'Staff area - MediPass+',
  },
  {
    path: 'admin',
    loadComponent: () =>
      import('./shared/area-placeholder').then((module) => module.AreaPlaceholder),
    data: {
      eyebrow: 'Admin area',
      title: 'Platform administration',
      message: 'Accounts, clinics and the counts dashboard will live here.',
    },
    title: 'Admin area - MediPass+',
  },
  {
    path: 'design-system',
    loadComponent: () =>
      import('./design-system/design-system').then((module) => module.DesignSystem),
    title: 'MediPass+ design system',
  },
  { path: '**', redirectTo: 'home' },
];
