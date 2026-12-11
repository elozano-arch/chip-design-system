import { Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { BlockUIModule } from 'primeng/blockui';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { ExportacionService } from '../../services/exportacion.service';

/**
 * Capa de carga de la exportación (HU-FOR-006): bloquea la vista mientras el
 * archivo se genera, cuando la generación pasa de 2 s. Se pone una vez en
 * cada pantalla que exporta; el estado lo lleva `ExportacionService`.
 *
 * Bloqueo completo mientras la capa está activa (HU-FOR-006: no se admiten
 * otras acciones sobre la vista):
 * - PrimeNG pone la máscara en el <body>; la aplicación (`app-root`) queda
 *   `inert`, así que ni el ratón, ni el teclado, ni el cursor del lector de
 *   pantalla llegan a lo que está detrás.
 * - El foco pasa al panel de la capa, que lleva el texto: al recibir el foco
 *   el lector lo anuncia. Tab no sale del panel.
 * - Al retirarse la capa, el foco vuelve al botón Exportar (ExportacionService).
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

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private focoAnterior: HTMLElement | null = null;

  constructor() {
    // Se activa al mostrarse la capa y se libera al retirarse.
    effect(() => {
      const visible = this.exportacion.capaVisible();
      const panel = this.panel()?.nativeElement;
      if (visible && panel) this.bloquear(panel);
      if (!visible) this.liberar();
    });
  }

  private readonly retenerTab = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      this.panel()?.nativeElement.focus();
    }
  };

  private bloquear(panel: HTMLElement): void {
    if (this.focoAnterior) return; // ya bloqueado
    this.focoAnterior = document.activeElement as HTMLElement | null;
    document.querySelector('app-root')?.setAttribute('inert', '');
    document.addEventListener('keydown', this.retenerTab, true);
    panel.focus();
  }

  private liberar(): void {
    if (!this.focoAnterior) return;
    document.querySelector('app-root')?.removeAttribute('inert');
    document.removeEventListener('keydown', this.retenerTab, true);
    // El foco lo devuelve ExportacionService al botón que inició la exportación;
    // aquí solo se cubre el caso de que la capa se use sin ese botón.
    const foco = this.focoAnterior;
    this.focoAnterior = null;
    setTimeout(() => {
      const activo = document.activeElement;
      if ((!activo || activo === document.body) && foco.isConnected) foco.focus();
    });
  }

  readonly mensaje = computed(() => {
    const formato = this.exportacion.formato();
    return formato
      ? `Generando el archivo ${formato.toUpperCase()}. Espere a que termine.`
      : 'Generando el archivo. Espere a que termine.';
  });
}
