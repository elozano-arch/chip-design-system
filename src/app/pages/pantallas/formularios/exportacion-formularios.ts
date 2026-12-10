/**
 * Apoyo de la exportación de formularios en la demostración (HU-FOR-034 y
 * HU-FOR-037). No hay backend: el número de registros es un valor fijo por
 * formulario, para que el mensaje final se vea como en producción.
 */

/** Mensaje de error general de la exportación (HU-FOR-006). */
export const MENSAJE_ERROR_EXPORTACION =
  'Ocurrió un error durante la generación del archivo. Verifique la información seleccionada e intente nuevamente. '
  + 'Si el problema persiste, contacte al administrador del sistema.';

/** Registros simulados de un formulario: determinístico por nombre. */
export function registrosExportados(nombre: string): number {
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return 5 + (h % 240);
}

/** Registros simulados de un segmento: menos que los del formulario completo. */
export function registrosSegmento(nombre: string): number {
  return Math.ceil(registrosExportados(nombre) * 0.6);
}

/**
 * Filtro de segmento de un formulario (solo demostración): obligatorio para
 * ver la información en Ver información (HU-FOR-034) y en el detalle de
 * Histórico de envíos (HU-FOR-037).
 */
export interface SegmentacionDemo {
  variable: string;
  opciones: { label: string; value: string; registros: boolean }[];
}

/** Formularios de la demostración que tienen segmentos, por nombre. */
export const SEGMENTACION_DEMO: Record<string, SegmentacionDemo> = {
  'Flujo de Efectivo': {
    variable: 'Tipo de persona',
    opciones: [
      { label: 'Natural', value: 'Natural', registros: true },
      { label: 'Corriente', value: 'Corriente', registros: false },
    ],
  },
};
