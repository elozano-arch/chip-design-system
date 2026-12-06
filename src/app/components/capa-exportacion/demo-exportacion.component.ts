import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ExportacionService } from '../../services/exportacion.service';

/**
 * Selector de demostración: duración y resultado de la exportación. Se pone
 * en el panel de demostración de la pantalla que exporta. No va a producción.
 */
@Component({
  selector: 'app-demo-exportacion',
  standalone: true,
  imports: [FormsModule, SelectModule],
  template: `
    <label [for]="inputId">Exportación</label>
    <p-select [inputId]="inputId" [options]="exportacion.escenariosDemo"
      [ngModel]="exportacion.escenarioDemo()"
      (ngModelChange)="exportacion.escenarioDemo.set($event)"
      appendTo="body" />
  `,
  host: { class: 'demo-exportacion' },
  styles: [`
    :host { display: flex; flex-direction: column; gap: 4px; }
    label { font-size: 12px; color: var(--chip-grey-700); }
  `],
})
export class DemoExportacionComponent {
  readonly exportacion = inject(ExportacionService);
  private static contador = 0;
  /** Id único por instancia: puede haber más de un selector en el DS. */
  readonly inputId = `demo-exportacion-${++DemoExportacionComponent.contador}`;
}
