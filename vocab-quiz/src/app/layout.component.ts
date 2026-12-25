import { Component, ChangeDetectionStrategy } from '@angular/core';
import { HeaderComponent } from './header.component';
import { RouterOutlet } from '@angular/router';
import { MatDialogModule } from '@angular/material/dialog';

@Component({
  selector: 'app-layout',
  imports: [HeaderComponent, RouterOutlet, MatDialogModule],
  templateUrl: './layout.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './layout.component.scss'
})
export class LayoutComponent {

}
