import { Routes } from '@angular/router';

import {
  adminGuard,
  authGuard,
  doctorGuard,
  guestGuard,
  patientGuard,
  staffGuard,
} from './auth/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'home',
    loadComponent: () => import('./home/home').then((module) => module.Home),
    title: 'MediPass+',
  },
  {
    path: 'login',
    loadComponent: () => import('./auth/login').then((module) => module.Login),
    canActivate: [guestGuard],
    title: 'Sign in - MediPass+',
  },
  {
    path: 'register',
    loadComponent: () => import('./auth/register').then((module) => module.Register),
    canActivate: [guestGuard],
    title: 'Create a patient account - MediPass+',
  },
  {
    path: 'profile',
    loadComponent: () => import('./auth/profile').then((module) => module.Profile),
    canActivate: [authGuard],
    title: 'Your profile - MediPass+',
  },
  {
    path: 'patient',
    loadComponent: () =>
      import('./shared/area-placeholder').then((module) => module.AreaPlaceholder),
    canActivate: [patientGuard],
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
    canActivate: [doctorGuard],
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
    canActivate: [staffGuard],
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
    canActivate: [adminGuard],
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
