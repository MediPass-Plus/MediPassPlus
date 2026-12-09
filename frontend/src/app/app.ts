import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { ApiStatus } from './shared/api-status';
import { ToastHost } from './shared/toast-host';

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ApiStatus, ToastHost],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {}
