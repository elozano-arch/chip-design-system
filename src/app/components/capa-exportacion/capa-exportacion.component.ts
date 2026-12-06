import { Component, computed, inject } from '@angular/core';
import { BlockUIModule } from 'primeng/blockui';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { ExportacionService } from '../../services/exportacion.service';

/**
 * Capa de carga de la exportación (HU-FOR-006): bloquea la vista mientras el
 * archivo se genera, cuando la generación pasa de 2 s. Se pone una vez en
 * cada pantalla que exporta; el estado lo lleva `ExportacionService`.
 *
 * El texto se anuncia al lector de pantalla con una región `role="status"`
 * que existe desde el inicio (si naciera con la capa, el anuncio se pierde),
 * como el patrón de carga del listado de formularios.
 */
@Component({
  selector: 'app-capa-exportacion',
  standalone: true,
  imports: [BlockUIModule, ProgressSpinnerModule],
  templateUrl: './capa-exportacion.component.html',
  styleUrl: './capa-exportacion.component.scss',
})
export class CapaExportacionComponent {
  readonly exportacion = inject(ExportacionService);

  readonly mensaje = computed(() => {
    const formato = this.exportacion.formato();
    return formato
      ? `Generando el archivo ${formato.toUpperCase()}. Espere a que termine.`
      : 'Generando el archivo. Espere a que termine.';
  });
}
