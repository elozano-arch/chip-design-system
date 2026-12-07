/**
 * Catálogo del proceso de formularios — espejo del modelo de datos del backend.
 * Vive aparte porque lo comparten la pantalla de formularios y la tabla de
 * deficiencias del control de envío.
 */

/** Severity admitida por los `p-tag` del panel de estado. */
export type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary';

/* ═══════════════════════════════════════════════════════════════════════
   Etapa y estado del proceso — espejo del modelo de datos del backend.
   Tres tablas replicadas aquí como catálogo del demo:
     • tab_etapa_proceso  → id_etapa_proceso 1..4 (fase del flujo)
     • tab_estado         → id_estado (char) + nombre + descripción
     • cruce etapa↔estado → qué estados son válidos en cada etapa
   El listado de formularios muestra el par: la etapa dice en qué fase del
   flujo va el formulario y el estado qué pasó dentro de esa fase.
   ═══════════════════════════════════════════════════════════════════════ */

/** `tab_etapa_proceso.id_etapa_proceso`. */
export type EtapaId = 1 | 2 | 3 | 4;

/** `tab_estado.id_estado`. */
export type EstadoId = 'V' | 'M' | 'D' | 'A' | 'E' | 'G' | 'W' | 'S' | 'U';

export interface EtapaProceso {
  id: EtapaId;
  /** `tab_etapa_proceso.nombre`, tal cual está en BD. */
  nombre: string;
  /** Etiqueta legible para la UI (la de BD viene en snake_case). */
  label: string;
  /**
   * Código de dos letras para la celda "Etapa/est." del control de envío, que
   * presenta el par como `IM/A`. El código del estado no se define aquí: ya es
   * `id_estado` (la letra del catálogo).
   */
  codigo: string;
  icon: string;
}

export interface EstadoProceso {
  id: EstadoId;
  /** `tab_estado.nombre`, tal cual está en BD. */
  nombre: string;
  /** `tab_estado.descripcion`, tal cual está en BD. */
  descripcion: string;
  /** Etiqueta legible para el `p-tag` (la de BD viene en mayúsculas). */
  label: string;
  severity: TagSeverity;
}

export const ETAPAS_PROCESO: readonly EtapaProceso[] = [
  { id: 1, nombre: 'Importacion',        label: 'Importación',        codigo: 'IM', icon: 'pi pi-file-import' },
  { id: 2, nombre: 'Validacion_Local',   label: 'Validación local',   codigo: 'VL', icon: 'pi pi-check-square' },
  { id: 3, nombre: 'Validacion_Central', label: 'Validación central', codigo: 'VC', icon: 'pi pi-building' },
  { id: 4, nombre: 'Envio',              label: 'Envío',              codigo: 'EN', icon: 'pi pi-send' },
];

export const ESTADOS_PROCESO: readonly EstadoProceso[] = [
  { id: 'V', nombre: 'VALIDACION',          descripcion: 'PROCESO EN VALIDACION',           label: 'En validación',       severity: 'info' },
  { id: 'M', nombre: 'REQUIERE_COMENTARIO', descripcion: 'DEFICIENCIA REQUIERE COMENTARIO', label: 'Requiere comentario', severity: 'warn' },
  { id: 'D', nombre: 'DEFICIENCIA',         descripcion: 'ERROR DE DEFICIENCIA',            label: 'Deficiencia',         severity: 'danger' },
  { id: 'A', nombre: 'ACEPTADO',            descripcion: 'ACEPTADO',                        label: 'Aceptado',            severity: 'success' },
  { id: 'E', nombre: 'ERROR_TECNICO',       descripcion: 'ERROR TECNICO',                   label: 'Error técnico',       severity: 'danger' },
  { id: 'G', nombre: 'CARGA_ARCHIVO',       descripcion: 'CARGANDO ARCHIVO',                label: 'Importando',          severity: 'info' },
  { id: 'W', nombre: 'EN ESPERA',           descripcion: 'PROCESO EN ESPERA',               label: 'En espera',           severity: 'warn' },
  { id: 'S', nombre: 'ENVIADO',             descripcion: 'PROCESO ENVIADO A CENTRAL',       label: 'Enviado',             severity: 'info' },
  // Gris neutro: la información cambió y queda a la espera de una validación
  // nueva. No es un error ni un resultado; el ámbar ya lo usan W y M.
  { id: 'U', nombre: 'MODIFICADO',          descripcion: 'INFORMACION MODIFICADA',          label: 'Modificado',          severity: 'secondary' },
];

/**
 * "Sin registro" NO es un estado del catálogo: es una presentación. Se muestra
 * cuando el formulario no tiene registro en el detalle, para comunicar que
 * todavía no se ha importado. Las columnas Etapa y Estado van sin contenido y
 * la indicación se pinta como texto neutro, no como `p-tag` — un tag lo haría
 * parecer un estado más.
 *
 * IMPORTANTE — un formulario sin registro SÍ se puede seleccionar y validar:
 * cuando la categoría no exige archivo, pasa a validado y la entidad lo
 * presenta vacío. No bloquear su checkbox ni el botón "Validar formulario".
 * Lo que NO admite es exportar ni ver información: no hay nada almacenado.
 */
export const SIN_REGISTRO_LABEL = 'Sin registro';
export const SIN_REGISTRO_AYUDA =
  'El formulario aún no se ha importado. Si la categoría no exige archivo, '
  + 'puede validarse y presentarse vacío.';

/**
 * Estados válidos en cada etapa — cruce etapa↔estado del modelo. Ningún
 * formulario puede quedar en un par (etapa, estado) fuera de esta matriz.
 */
export const ESTADOS_POR_ETAPA: Readonly<Record<EtapaId, readonly EstadoId[]>> = {
  1: ['A', 'D', 'E', 'G', 'V', 'W'],
  // Modificado (U) sólo existe en Validación local: modificar un formulario
  // que ya estaba en Validación central lo devuelve aquí.
  2: ['A', 'D', 'M', 'U', 'V', 'W'],
  3: ['A', 'D', 'M', 'V', 'W'],
  4: ['E', 'S', 'W'],
};

/* ═══════════════════════════════════════════════════════════════════════
   Matriz estado ↔ acción — HU-FOR-002, escenario 3.
   Las acciones del menú ⋮ de cada fila se derivan de la etapa y el estado del
   registro de detalle más reciente. Ningún componente decide por su cuenta
   qué habilitar: todos consultan `accionesDe`.
   ═══════════════════════════════════════════════════════════════════════ */

/** Acciones que un formulario puede habilitar desde el listado. */
export type AccionFormulario =
  | 'exportar'
  | 'validar'
  | 'historial'
  | 'protocolo'
  | 'verInformacion';

/** Acciones que exigen información almacenada (HU-FOR-002, criterios 13 y 17). */
const ACCIONES_CON_INFORMACION: readonly AccionFormulario[] =
  ['exportar', 'validar', 'historial', 'protocolo', 'verInformacion'];

/** Acciones de un formulario en proceso o con deficiencias: sólo consulta. */
const ACCIONES_SOLO_CONSULTA: readonly AccionFormulario[] = ['historial', 'protocolo'];

/**
 * Sin registro: el protocolo siempre, y validar por la regla de la categoría
 * sin archivo (ver `SIN_REGISTRO_AYUDA`). Sin historial: no hay proceso que
 * consultar.
 *
 * Ver información también: es la entrada a la edición de un formulario vacío.
 * Anticipa un cambio pendiente de HU-FOR-002 Listado de formularios (su matriz
 * vigente no lo habilita); en Ver información, Exportar queda inactivo mientras
 * no haya información almacenada (HU-FOR-006, escenario 7).
 */
const ACCIONES_SIN_REGISTRO: readonly AccionFormulario[] = ['validar', 'protocolo', 'verInformacion'];

/**
 * True cuando el formulario conserva información almacenada. Un error técnico
 * en la etapa de importación deja el formulario sin información (criterio 12);
 * en las etapas posteriores la conserva.
 */
export function tieneInformacion(etapa: EtapaId, estado: EstadoId | null): boolean {
  if (estado === null) return false;
  if (estado === 'E') return etapa !== 1;
  return true;
}

/**
 * Acciones habilitadas para el par (etapa, estado), según la matriz de la HU:
 *   • sin registro                          → protocolo (+ validar, regla DS)
 *   • en espera / en validación / importando→ historial, protocolo
 *   • con deficiencias                      → historial, protocolo
 *   • error técnico en importación          → historial, protocolo
 *   • aceptado / requiere comentario /
 *     modificado / error técnico posterior  → exportar, validar, historial,
 *                                             protocolo, ver información
 *   • enviado                               → historial, protocolo
 *
 * Requiere comentario admite Validar en la matriz, pero la validación no se
 * ejecuta mientras queden comentarios pendientes (HU-FOR-033, criterio 5): lo
 * decide la pantalla al pulsar, para poder informar cuántos faltan.
 */
export function accionesDe(etapa: EtapaId, estado: EstadoId | null): readonly AccionFormulario[] {
  if (estado === null) return ACCIONES_SIN_REGISTRO;
  switch (estado) {
    case 'A':
    case 'M':
    case 'U':
      return ACCIONES_CON_INFORMACION;
    case 'E':
      return etapa === 1 ? ACCIONES_SOLO_CONSULTA : ACCIONES_CON_INFORMACION;
    default:
      return ACCIONES_SOLO_CONSULTA;
  }
}

/** Atajo: ¿el par (etapa, estado) habilita la acción? */
export function admiteAccion(etapa: EtapaId, estado: EstadoId | null, accion: AccionFormulario): boolean {
  return accionesDe(etapa, estado).includes(accion);
}

/**
 * Resultado de la validación central de la categoría (simulación demo).
 *   ninguna    → aún no enviado / sin respuesta
 *   enProceso  → enviado, en validación central
 *   aceptado   → aceptado por la CGN
 *   rechazado  → rechazado por deficiencia
 */
export type RespuestaCentral = 'ninguna' | 'enProceso' | 'aceptado' | 'rechazado';

/**
 * Naturaleza del error con el que cierra un proceso de importación. Cada tipo
 * tiene su propia familia de códigos de mensaje, y un mismo proceso no mezcla
 * las dos: o el archivo está mal formado (estructura) o le falta información
 * exigida por la categoría (completitud).
 *   • estructura  → `EST-###`  (longitud, tipo de dato, concepto inexistente…)
 *   • completitud → `COMP-###` (concepto obligatorio ausente, periodo incompleto…)
 */
export type TipoDeficiencia = 'estructura' | 'completitud';

/**
 * Mensaje de deficiencia tal como lo devuelve una verificación. El `id` es
 * consecutivo DENTRO de la etapa, no global: dos etapas distintas pueden tener
 * ambas un id 1.
 *
 * `permisible` indica que la categoría se puede enviar aun con la deficiencia
 * presente; `requiereComentario` obliga a justificarla y es lo único que
 * habilita la caja de comentario de esa fila. Las deficiencias de importación
 * llevan los dos en `false`: un archivo mal formado no se justifica, se corrige.
 *
 * El texto que ve el usuario son DOS campos del modelo, no uno:
 *   • `mensaje`          → `deficiencia.mensaje`, la descripción del catálogo.
 *     Es igual en todas las veces que se dispara la regla.
 *   • `mensajeAdicional` → `control_deficiencia.mensj_adicional`, el dato
 *     concreto que la regla inyecta al invocarse (registro, concepto, cifras).
 *     Vacío cuando la regla no aporta detalle.
 */
export interface MensajeDeficiencia {
  id: number;
  codMensaje: string;
  mensaje: string;
  mensajeAdicional: string;
  permisible: boolean;
  requiereComentario: boolean;
  /**
   * Comentario ya registrado sobre la deficiencia — `control_deficiencia`
   * guarda el texto y su fecha en la misma fila. Sólo lo traen las de procesos
   * anteriores, que es donde el comentario ya viajó con el envío y por eso se
   * presenta en consulta.
   */
  comentarioGuardado?: string;
  fechaComentario?: string;
}

/**
 * Un registro del detalle del proceso. Es la unidad del control de envío: el
 * histórico lista TODOS los procesos del formulario, hayan generado
 * deficiencias o no — un proceso aceptado, uno con error técnico y uno en
 * curso son parte del expediente igual que uno que falló.
 */
export interface ProcesoDetalle {
  etapa: EtapaId;
  idDetalleProceso: number;
  /** Estado con que cerró el registro de detalle — `tab_estado`. */
  estado: EstadoId;
  /** Cuándo corrió el proceso — `ce_proceso.fecha_inicial`. */
  fechaProceso: string;
  /** Quien ejecutó el proceso. No es el autor del comentario. */
  usuarioProceso: string;
  /** Vacío = el proceso no generó deficiencias. */
  deficiencias: readonly MensajeDeficiencia[];
}

/**
 * Fila de la tabla del control de envío: los datos del registro de detalle más
 * los de la deficiencia. Cuando el proceso no generó ninguna, `id` es `null` y
 * las columnas de deficiencia van vacías.
 */
export interface DeficienciaEnvio {
  etapa: EtapaId;
  idDetalleProceso: number;
  estado: EstadoId;
  fechaProceso: string;
  usuarioProceso: string;
  /** `null` = el proceso no generó deficiencia. */
  id: number | null;
  codMensaje: string;
  /** Descripción del catálogo. Es la que va en la grilla. */
  mensaje: string;
  /** Detalle que inyecta la regla. Vacío si no aporta ninguno. */
  mensajeAdicional: string;
  permisible: boolean;
  requiereComentario: boolean;
  /**
   * Texto en edición de la variante "en la grilla". La variante "en modal"
   * no lo usa: allí el borrador vive en el componente, para que cancelar no
   * deje rastro en la fila.
   */
  comentario: string;
  /** Error de validación bajo la caja, sólo en la variante "en la grilla". */
  comentarioError: string;
  /** Justificación confirmada, la escriba quien la escriba. */
  comentarioGuardado: string;
  /** Fecha en que se guardó la justificación (vacío = todavía sin justificar). */
  fechaComentario: string;
}

/**
 * Aplana un proceso en filas de tabla. Sin deficiencias devuelve una sola fila
 * con los datos del proceso, que es como el histórico deja ver los procesos
 * que terminaron bien.
 */
export function filasDeProceso(proceso: ProcesoDetalle): DeficienciaEnvio[] {
  const cabecera = {
    etapa: proceso.etapa,
    idDetalleProceso: proceso.idDetalleProceso,
    estado: proceso.estado,
    fechaProceso: proceso.fechaProceso,
    usuarioProceso: proceso.usuarioProceso,
  };
  const vacios = {
    comentario: '', comentarioError: '', comentarioGuardado: '', fechaComentario: '',
  };
  if (proceso.deficiencias.length === 0) {
    return [{
      ...cabecera, ...vacios,
      id: null, codMensaje: '', mensaje: '', mensajeAdicional: '',
      permisible: false, requiereComentario: false,
    }];
  }
  // El comentario ya registrado entra como GUARDADO, no como borrador: la fila
  // lo presenta en consulta y `comentario` queda vacío para que "hay cambios
  // por guardar" siga midiendo lo que el usuario escribe ahora.
  return proceso.deficiencias.map(d => ({
    ...cabecera,
    ...vacios,
    ...d,
    comentarioGuardado: d.comentarioGuardado ?? '',
    fechaComentario: d.fechaComentario ?? '',
  }));
}

/** Fila de `tab_etapa_proceso` que corresponde a una etapa. */
export function etapaDe(id: EtapaId): EtapaProceso {
  return ETAPAS_PROCESO.find(e => e.id === id) ?? ETAPAS_PROCESO[0];
}

/** Fila de `tab_estado` que corresponde a un estado. */
export function estadoDe(id: EstadoId): EstadoProceso {
  return ESTADOS_PROCESO.find(e => e.id === id) ?? ESTADOS_PROCESO[0];
}

