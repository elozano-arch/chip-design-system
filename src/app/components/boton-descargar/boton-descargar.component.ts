import { Component, ElementRef, Input, Output, EventEmitter, inject } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { TooltipModule } from 'primeng/tooltip';
import { MenuItem } from 'primeng/api';
import { ExportacionService } from '../../services/exportacion.service';

/** Formatos del botón estándar de exportación (HU-FOR-006). */
export type DownloadFormatId = 'csv' | 'txt';

interface DownloadFormat {
  nombre: string;
  icon: string;
  format: DownloadFormatId;
  /** Línea corta siempre visible bajo el nombre: lo esencial sin hover (teclado, tablet). */
  resumen: string;
  /** Detalle del formato: tooltip del icono ⓘ y texto para lector de pantalla. */
  info: string;
}

/**
 * Botón "Exportar" estándar del DS: un trigger con chevron que abre el menú
 * de los dos formatos (CSV y TXT), cada uno con su texto de ayuda.
 * Todos los puntos de exportación lo usan sin variantes (HU-FOR-006): no hay
 * subconjuntos de formatos, ni Excel ni PDF.
 *
 * El label es "Exportar" y no "Descargar" por convención del DS: una descarga
 * que ofrece varios formatos es una exportación. "Descargar" queda para las
 * que tienen un comportamiento único y definido — una plantilla .html, un
 * archivo concreto —, que no usan este componente.
 *
 * Vive aquí y no en cada pantalla porque el catálogo de formatos y sus textos
 * de ayuda son los mismos en todas: duplicarlo es garantizar que se
 * desincronicen. Quien lo usa sólo decide qué hacer con el formato elegido.
 */
@Component({
  selector: 'app-boton-descargar',
  standalone: true,
  imports: [ButtonModule, MenuModule, TooltipModule],
  templateUrl: './boton-descargar.component.html',
  styleUrl: './boton-descargar.component.scss',
})
export class BotonDescargarComponent {
  @Input() label = 'Exportar';
  @Input() ariaLabel = 'Exportar en distintos formatos';
  /** `small` para toolbars densas; vacío para el tamaño normal. */
  @Input() size: 'small' | undefined;
  /** Inactivo cuando la vista no tiene información para exportar (u otra regla del punto). */
  @Input() disabled = false;
  /** Motivo de la inactividad, en el tooltip del botón. */
  @Input() disabledReason = 'No hay información para exportar';

  /**
   * Con una exportación en curso el botón no admite otra solicitud
   * (HU-FOR-006), en cualquier punto: el estado es común a toda la aplicación.
   */
  private readonly exportacion = inject(ExportacionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  get inactivo(): boolean { return this.disabled || this.exportacion.enCurso(); }
  get motivoInactivo(): string {
    return this.exportacion.enCurso() ? 'Hay una exportación en curso' : this.disabledReason;
  }

  /** Formato elegido en el menú. */
  @Output() formato = new EventEmitter<DownloadFormatId>();

  private readonly formatos: readonly DownloadFormat[] = [
    { nombre: 'CSV', icon: 'pi pi-file', format: 'csv',
      resumen: 'Hojas de cálculo',
      info: 'Valores separados por punto y coma, para trabajar la información en hojas de cálculo. Excel abre como máximo 1.048.576 filas; para volúmenes mayores, use TXT.' },
    { nombre: 'TXT', icon: 'pi pi-file', format: 'txt',
      resumen: 'Texto plano · volúmenes grandes',
      info: 'Texto plano con la estructura propia de la vista. Recomendado para volúmenes grandes.' },
  ];

  // PrimeNG pone `label` como aria-label del item: por eso el label lleva el
  // nombre, el resumen y el detalle (lo que lee el lector de pantalla), y la
  // plantilla pinta `data.nombre` y `data.resumen`. El texto de ayuda visual se enlaza con [pTooltip] sólo
  // sobre el icono ⓘ: si fuera del item entero, quedarían dos tooltips.
  readonly items: MenuItem[] = this.formatos.map(f => ({
    label: `${f.nombre}. ${f.resumen}. ${f.info}`,
    icon: f.icon,
    command: () => {
      this.exportacion.origen = this.host.nativeElement.querySelector('button');
      this.formato.emit(f.format);
    },
    data: { nombre: f.nombre, resumen: f.resumen, info: f.info },
  }));
}
