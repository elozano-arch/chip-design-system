import { Injectable, signal } from '@angular/core';
import type { DownloadFormatId } from '../components/boton-descargar/boton-descargar.component';

/** Duración simulada de la generación del archivo (solo demostración). */
export type EscenarioExportacion = 'rapida' | 'lenta' | 'error';
export type ResultadoExportacion = 'ok' | 'error';

/**
 * Exportación en curso, común a todos los puntos de exportación (HU-FOR-034).
 *
 * Cada punto llama a `exportar()` con el formato elegido en
 * `<app-boton-descargar>` y, con el resultado, muestra su propio mensaje final
 * (lo define la HU del punto). La capa de carga (`<app-capa-exportacion>`) y
 * el bloqueo de una segunda solicitud salen de aquí, para que no se armen
 * distinto en cada pantalla.
 *
 * Regla de la HU: la capa aparece solo si la generación tarda más de 2 s y
 * permanece hasta que termina con éxito o con error. Mientras hay una
 * exportación en curso no se admite otra.
 *
 * No hay backend: la duración y el resultado los elige el selector de
 * demostración (`<app-demo-exportacion>`).
 */
@Injectable({ providedIn: 'root' })
export class ExportacionService {
  /** Tiempo desde el que se muestra la capa de carga (HU-FOR-034). */
  static readonly UMBRAL_CAPA_MS = 2000;

  private readonly DURACION: Readonly<Record<EscenarioExportacion, number>> = {
    rapida: 1000,
    lenta: 5000,
    error: 4000,
  };

  readonly escenariosDemo: Array<{ label: string; value: EscenarioExportacion }> = [
    { label: 'Rápida (< 2 s) · sin capa de carga', value: 'rapida' },
    { label: 'Lenta (> 2 s) · capa de carga', value: 'lenta' },
    { label: 'Error al generar el archivo', value: 'error' },
  ];

  /** Escenario de la demostración; en producción lo determina el servidor. */
  readonly escenarioDemo = signal<EscenarioExportacion>('lenta');

  private readonly _enCurso = signal(false);
  private readonly _capaVisible = signal(false);
  private readonly _formato = signal<DownloadFormatId | null>(null);

  /**
   * Botón que inició la exportación: recibe de nuevo el foco al terminar
   * (la opción del menú que se eligió ya no existe).
   */
  origen: HTMLElement | null = null;

  /** Hay una exportación en curso: el botón estándar no admite otra. */
  readonly enCurso = this._enCurso.asReadonly();
  /** La generación superó el umbral: se muestra la capa de carga. */
  readonly capaVisible = this._capaVisible.asReadonly();
  readonly formato = this._formato.asReadonly();

  /**
   * El botón se inactiva mientras la exportación está en curso y el navegador
   * le quita el foco (queda en el <body>). Al terminar, el foco vuelve al botón
   * que la inició, haya habido capa o no, salvo que el usuario ya esté en otro
   * control.
   */
  private devolverFoco(): void {
    const origen = this.origen;
    this.origen = null;
    window.setTimeout(() => {
      const activo = document.activeElement;
      const sinFoco = !activo || activo === document.body;
      if (origen?.isConnected && sinFoco) origen.focus();
    });
  }

  /**
   * Genera el archivo en el formato elegido. Devuelve `null` si ya había una
   * exportación en curso (la solicitud no se admite).
   */
  exportar(formato: DownloadFormatId): Promise<ResultadoExportacion | null> {
    if (this._enCurso()) return Promise.resolve(null);

    const escenario = this.escenarioDemo();
    this._enCurso.set(true);
    this._formato.set(formato);

    const umbral = window.setTimeout(
      () => this._capaVisible.set(true), ExportacionService.UMBRAL_CAPA_MS);

    return new Promise(resolve => {
      window.setTimeout(() => {
        window.clearTimeout(umbral);
        this._capaVisible.set(false);
        this._enCurso.set(false);
        this._formato.set(null);
        this.devolverFoco();
        resolve(escenario === 'error' ? 'error' : 'ok');
      }, this.DURACION[escenario]);
    });
  }
}
