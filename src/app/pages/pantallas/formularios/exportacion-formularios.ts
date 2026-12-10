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
