import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'design-system' },
  {
    path: 'design-system',
    loadComponent: () =>
      import('./design-system/design-system').then((module) => module.DesignSystem),
    title: 'MediPass+ design system',
  },
  { path: '**', redirectTo: 'design-system' },
];
