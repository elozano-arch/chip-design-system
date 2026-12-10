import { Component, HostListener, ViewChild, OnDestroy, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { DividerModule } from 'primeng/divider';
import { MessageModule } from 'primeng/message';
import { CheckboxModule } from 'primeng/checkbox';
import { MenuModule } from 'primeng/menu';
import { ChipModule } from 'primeng/chip';
import { StepperModule } from 'primeng/stepper';
import { DialogModule } from 'primeng/dialog';
import { RadioButtonModule } from 'primeng/radiobutton';
import { PaginatorModule } from 'primeng/paginator';
import { TextareaModule } from 'primeng/textarea';
import { SkeletonModule } from 'primeng/skeleton';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { ProgressBarModule } from 'primeng/progressbar';
import { MessageService, MenuItem } from 'primeng/api';

import { SesionService } from '../../../services/sesion.service';
import { PERIODOS_FILTRO } from '../../../services/periodos';

import {
  EtapaId,
  EstadoId,
  EtapaProceso,
  EstadoProceso,
  ETAPAS_PROCESO,
  ESTADOS_PROCESO,
  SIN_REGISTRO_LABEL,
  SIN_REGISTRO_AYUDA,
  ESTADOS_POR_ETAPA,
  RespuestaCentral,
  TipoDeficiencia,
  DeficienciaEnvio,
  ProcesoDetalle,
  filasDeProceso,
  etapaDe,
  estadoDe,
  AccionFormulario,
  accionesDe,
  admiteAccion,
  tieneInformacion,
} from './catalogo-proceso';

import { AppBreadcrumbComponent } from '../../../components/app-breadcrumb/app-breadcrumb.component';
import { BotonDescargarComponent, DownloadFormatId } from '../../../components/boton-descargar/boton-descargar.component';
import { CapaExportacionComponent } from '../../../components/capa-exportacion/capa-exportacion.component';
import { ExportacionService, EscenarioExportacion } from '../../../services/exportacion.service';
import { MENSAJE_ERROR_EXPORTACION, registrosExportados } from './exportacion-formularios';
import { ProtocoloImportacionComponent } from './protocolo-importacion/protocolo-importacion.component';
import { RegistroManualComponent } from './registro-manual/registro-manual.component';
import {
  DeficienciasEnvioComponent,
  ComentarioGuardadoEvento,
} from './deficiencias-envio/deficiencias-envio.component';
import {
  DirectorioEntidadesComponent,
  Entidad,
} from '../../../components/directorio-entidades/directorio-entidades.component';

interface Formulario {
  id: number;
  codigo: string;
  nombre: string;
  tipo: string;
  categoria: string;
  periodo: string;
  anio: number;
  /** Etapa del proceso en que está el formulario — `tab_etapa_proceso`. */
  etapa: EtapaId;
  /**
   * Estado dentro de esa etapa — `tab_estado`, válido según `ESTADOS_POR_ETAPA`.
   * `null` = el formulario todavía no tiene registro (no se ha importado). No es
   * un estado del catálogo: la UI lo presenta como "Sin registro".
   */
  estado: EstadoId | null;
  ultimaModificacion: string;
}

/** Filtro de segmento de un formulario en Ver información (solo demostración). */
interface SegmentacionDemo {
  variable: string;
  opciones: { label: string; value: string; registros: boolean }[];
}

/** Formularios de la demostración que tienen segmentos, por nombre. */
const SEGMENTACION_DEMO: Record<string, SegmentacionDemo> = {
  'Flujo de Efectivo': {
    variable: 'Tipo de persona',
    opciones: [
      { label: 'Natural', value: 'Natural', registros: true },
      { label: 'Corriente', value: 'Corriente', registros: false },
    ],
  },
};

interface AccionPermiso {
  key: string;
  label: string;
  icon: string;
  enabled: boolean;
}

/**
 * Verificaciones previas de la importación. El front NO abre ni interpreta el
 * archivo: sólo revisa su tamaño y que el contexto no tenga otro proceso en
 * ejecución. Si alguna falla, el archivo no se transmite y se presenta UN SOLO
 * mensaje que relaciona la totalidad de las situaciones.
 *
 * La extensión no se verifica aquí: el explorador de archivos sólo deja
 * elegir .txt (`accept=".txt"` del input).
 *
 * Lo que depende del contenido —cabecera contra el contexto, formulario
 * duplicado, pertenencia a la categoría, formulario que no admite
 * importación— lo verifica el procesamiento asíncrono y se informa por correo.
 */
const TEXTO_SITUACION_IMPORT = {
  tamano: 'El archivo supera el tamaño máximo permitido de 5 MB',
  enProceso: 'El contexto se encuentra en procesamiento. Espere a que concluya para volver a cargar',
} as const;

/**
 * Estados que indican un proceso en ejecución sobre el formulario: mientras
 * alguno del contexto esté en uno de ellos, no se admite otra carga.
 */
const ESTADOS_EN_EJECUCION: readonly EstadoId[] = ['G', 'W', 'V'];

/**
 * Escenario de demostración de la consulta del listado (HU-FOR-002, escenarios
 * 8 y 9). Cada uno simula una duración y, con ella, la capa de carga que
 * corresponde:
 *   • instantanea → < 200 ms: ningún indicador.
 *   • corta       → 200 ms a 1 s: skeleton, sin texto.
 *   • media       → 1 a 5 s: spinner con texto descriptivo.
 *   • larga       → > 5 s: barra de progreso (simulada hasta 85 %).
 *   • error       → la consulta falla: mensaje + Reintentar, contexto intacto.
 */
type CargaListado = 'instantanea' | 'corta' | 'media' | 'larga' | 'error';

/** Capa que el listado muestra mientras se consulta. */
type EstadoListado = 'pendiente' | 'skeleton' | 'spinner' | 'progreso' | 'error' | 'listo';

/**
 * Comportamiento del envío de una categoría respecto a las entidades agregadas.
 *   noAplica    → no gestiona entidades (botón inactivo, envío directo)
 *   obligatoria → exige ≥1 entidad (bloquea si no hay)
 *   agregadora  → entidad agregadora (confirma responsabilidad si no hay)
 */
type ModoEntidades = 'noAplica' | 'obligatoria' | 'agregadora';

/** Entidad disponible para asignar a la categoría desde el modal "Entidades Agregadas". */
interface EntidadAgregada {
  id: string;
  nombre: string;
  nit: string;
}

/**
 * Tipo de usuario que determina cómo se resuelve la entidad del contexto (Paso 1):
 *   • 'L' (Local)       → opera una sola entidad: se carga por defecto, sin elegir.
 *   • 'A' (Agregadora)  ┐
 *   • 'C' (Consolidadora)│→ operan sobre varias entidades: deben elegir una desde
 *   • 'E' (Estratégico) ┘  el modal "Directorio de entidades".
 * En producción este valor vendría de la sesión/backend; aquí se mockea con un
 * selector de demostración para poder mostrar los escenarios en la pantalla demo.
 *   • 'L'          → entidad local activa, cargada por defecto.
 *   • 'L_INACTIVA' → entidad local inactiva (sin categorías activas) → alerta.
 *   • 'ACE'        → A/C/E: elige la entidad desde el directorio.
 */
type TipoUsuario = 'L' | 'L_INACTIVA' | 'ACE';


@Component({
  selector: 'app-formularios',
  standalone: true,
  imports: [
    CapaExportacionComponent,
    CommonModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    SelectModule,
    TableModule,
    TagModule,
    ToastModule,
    TooltipModule,
    IconFieldModule,
    InputIconModule,
    DividerModule,
    MessageModule,
    CheckboxModule,
    MenuModule,
    ChipModule,
    StepperModule,
    DialogModule,
    RadioButtonModule,
    PaginatorModule,
    TextareaModule,
    SkeletonModule,
    ProgressSpinnerModule,
    ProgressBarModule,
    AppBreadcrumbComponent,
    BotonDescargarComponent,
    DirectorioEntidadesComponent,
    ProtocoloImportacionComponent,
    RegistroManualComponent,
    DeficienciasEnvioComponent,
  ],
  providers: [MessageService],
  templateUrl: './formularios.component.html',
  styleUrl: './formularios.component.scss',
})
export class FormulariosComponent implements OnDestroy {
  @ViewChild('menuFormulario') menuFormulario: any;
  selectedFormularioForMenu: Formulario | null = null;

  constructor(
    private messageService: MessageService,
    private sesion: SesionService,
  ) {}

  /** Correo del usuario en sesión — es a donde llega el resultado de la importación. */
  get correoUsuario(): string {
    return this.sesion.usuario()?.correo ?? 'su correo registrado';
  }

  ngOnDestroy(): void {
    this.cancelarAvanceProceso();
    this.cancelarCargaListado();
  }

  /**
   * Paso actual del wizard — 3 pasos:
   *   0: Filtros (contexto + Consultar Envíos previos)
   *   1: Formularios (importar, exportar, validar, acciones, editar manual,
   *      generar protocolo — y, al abrir un formulario, registro manual)
   *   2: Envíos (Enviar Categoría + Entidades Agregadas + Enviar Adjunto)
   */
  wizardStep = 0;

  /** Panel "Consultar envíos" desplegable en el paso 1 (Contexto). */
  wizardConsultarEnviosAbierto = false;

  /** Panel "Importar" desplegable en el paso 1 (Contexto). */
  wizardImportarAbierto = false;

  /**
   * Permite navegar a un paso anterior (o al actual) haciendo clic en el indicador.
   * Hacia adelante solo se avanza con los botones del flujo (Siguiente / Abrir).
   * Esto evita saltar pasos sin haber completado los requisitos.
   */
  irAPaso(step: number) {
    if (step < 0 || step > this.wizardStep) return;
    // Al volver al paso de filtros se CONSERVA el contexto aplicado (acordeón
    // colapsado con sus chips) para no bloquear Consultar envíos e Importar.
    // Solo se cierran los paneles inline que pudieran estar abiertos.
    if (step === 0) {
      this.cerrarPanelesPaso1();
    }
    this.cerrarDetalle();
    this.cerrarProtocolo();
    this.wizardStep = step;
  }

  pasoNavegable(step: number): boolean {
    return step <= this.wizardStep;
  }

  /**
   * Toggle del panel "Consultar envíos" en el paso 1.
   * Ambos paneles del paso 1 son mutuamente excluyentes para que el usuario
   * vea una sola pieza de información a la vez (UX: foco).
   */
  toggleConsultarEnviosWizard() {
    this.wizardConsultarEnviosAbierto = !this.wizardConsultarEnviosAbierto;
    if (this.wizardConsultarEnviosAbierto) this.wizardImportarAbierto = false;
  }

  /** Toggle del panel "Importar" en el paso 1. */
  toggleImportarWizard() {
    this.wizardImportarAbierto = !this.wizardImportarAbierto;
    if (this.wizardImportarAbierto) this.wizardConsultarEnviosAbierto = false;
  }

  /** Cierra ambos paneles (al cambiar de paso). */
  private cerrarPanelesPaso1() {
    this.wizardConsultarEnviosAbierto = false;
    this.wizardImportarAbierto = false;
  }

  // Mock de envíos previos — tabla del paso 1 "Consultar envíos".
  enviosPrevios: Array<{
    numero: string;
    fecha: string;
    formularios: number;
    usuario: string;
    estado: 'Aceptado' | 'Rechazado' | 'En proceso' | 'Pendiente';
  }> = [
    { numero: '2024-1105', fecha: '05/11/2024', formularios: 4, usuario: 'olozada@cgn.gov.co', estado: 'Aceptado' },
    { numero: '2024-1028', fecha: '28/10/2024', formularios: 6, usuario: 'olozada@cgn.gov.co', estado: 'Rechazado' },
    { numero: '2024-1015', fecha: '15/10/2024', formularios: 6, usuario: 'jmgallo@cgn.gov.co', estado: 'Aceptado' },
    { numero: '2024-0930', fecha: '30/09/2024', formularios: 5, usuario: 'olozada@cgn.gov.co', estado: 'En proceso' },
    { numero: '2024-0915', fecha: '15/09/2024', formularios: 4, usuario: 'cplascu@cgn.gov.co', estado: 'Aceptado' },
  ];

  // ─────────────────────────────────────────────────────────────────────────
  // Vista "Ver información" (detalle del formulario). HU-FOR-002, nota 4: la
  // edición web está pendiente de definición, así que el alcance es sólo la
  // visualización de la información importada. El componente de registro
  // manual se abre en modo lectura; conserva su capacidad de edición para
  // cuando se defina. Cada concepto padre maneja su propio paginador de filas
  // y arriba hay un paginador global de columnas (periodos).
  // ─────────────────────────────────────────────────────────────────────────
  detalleAbierto: Formulario | null = null;

  abrirDetalle(form: Formulario) {
    this.controlEnvioAbierto = false;
    this.protocoloAbierto = null;
    this.detalleAbierto = form;
    this.detalleSegmento = null;
    // En el wizard de 3 pasos, abrir un formulario NO cambia de paso:
    // el registro manual vive dentro del paso "Formularios" (step 1).
    queueMicrotask(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /**
   * Validar el formulario abierto desde el detalle. Patrón UX: al ser el
   * "cierre" del trabajo en este formulario, lo pasamos a Validación local,
   * regresamos al listado (o al paso 2 en wizard) y mostramos toast para
   * que el usuario vea el estado actualizado y pueda elegir el siguiente.
   */
  validarFormularioActual() {
    if (!this.detalleAbierto) return;
    if (this.validacionBloqueada([this.detalleAbierto])) return;
    const id = this.detalleAbierto.id;
    const nombre = this.detalleAbierto.nombre;
    this._formulariosBase = this._formulariosBase.map(f => {
      if (f.id !== id) return f;
      const validado = { ...f, etapa: 2 as EtapaId, estado: 'A' as EstadoId };
      this.registrarProceso(validado, 2, 'A');
      return validado;
    });
    // Al re-validar tras un rechazo, el resultado del envío anterior deja de aplicar.
    this.categoriaEnviada = false;
    this.messageService.add({
      severity: 'success',
      summary: 'Formulario validado',
      detail: `"${nombre}" pasó a Validación local · Aceptado. Continúe con los demás formularios o envíe la categoría.`,
      life: 4500,
    });
    this.cerrarDetalle();
  }
  /** Exportar desde Ver información: sólo el formulario abierto (HU-FOR-006). */
  /** El formulario abierto en Ver información tiene información almacenada (HU-FOR-006, escenario 7). */
  get detalleTieneInformacion(): boolean {
    return !!this.detalleAbierto && tieneInformacion(this.detalleAbierto.etapa, this.detalleAbierto.estado);
  }

  readonly motivoSinInformacion = 'El formulario no tiene información almacenada para exportar';

  /**
   * Filtro de segmento de Ver información (HU-FOR-006, escenarios 8 y 9). Lo
   * define la HU de Ver información, aún sin elaborar: aquí es solo apoyo de
   * la demostración. Obligatorio para ver la información; se exporta solo el
   * segmento filtrado.
   */
  detalleSegmento: string | null = null;

  get detalleSegmentacion(): SegmentacionDemo | null {
    return this.detalleAbierto ? SEGMENTACION_DEMO[this.detalleAbierto.nombre] ?? null : null;
  }

  /** La opción elegida en el filtro de segmento tiene registros. */
  get detalleSegmentoConRegistros(): boolean {
    const seg = this.detalleSegmentacion;
    return !seg || seg.opciones.some(o => o.value === this.detalleSegmento && o.registros);
  }

  /** Exportar de Ver información: información almacenada y, con segmentos, un segmento con registros. */
  get detalleExportable(): boolean {
    return this.detalleTieneInformacion && this.detalleSegmentoConRegistros;
  }

  get motivoExportarDetalle(): string {
    if (!this.detalleTieneInformacion) return this.motivoSinInformacion;
    const seg = this.detalleSegmentacion;
    if (seg && !this.detalleSegmento) {
      return `Seleccione un ${seg.variable.toLowerCase()} para ver y exportar la información`;
    }
    return `El ${seg?.variable.toLowerCase()} seleccionado no tiene registros para exportar`;
  }

  exportarFormularioAbierto(formato: DownloadFormatId) {
    if (!this.detalleAbierto || !this.detalleExportable) return;
    if (this.detalleSegmentacion) {
      // HU-FOR-006, escenarios 10 y 11: con segmentos se elige qué exportar.
      this.eleccionFormato = formato;
      this.eleccionAlcance = null;
      this.eleccionVisible = true;
      return;
    }
    void this.exportarFormularios([this.detalleAbierto], formato);
  }

  /** Elección entre todo el formulario y el segmento filtrado (HU-FOR-006, escenarios 8, 10 y 11). */
  eleccionVisible = false;
  eleccionAlcance: 'todo' | 'segmento' | null = null;
  /** Formato elegido; el aviso de reemplazo solo aplica al TXT (el CSV no se importa). */
  eleccionFormato: DownloadFormatId | null = null;

  get etiquetaSegmento(): string {
    const seg = this.detalleSegmentacion;
    return seg ? `${seg.variable}: ${this.detalleSegmento}` : '';
  }

  confirmarEleccion() {
    if (!this.detalleAbierto || !this.eleccionAlcance || !this.eleccionFormato) return;
    const formato = this.eleccionFormato;
    const segmento = this.eleccionAlcance === 'segmento' ? this.etiquetaSegmento : undefined;
    this.cancelarEleccion();
    void this.exportarFormularios([this.detalleAbierto], formato, segmento);
  }

  cancelarEleccion() {
    this.eleccionVisible = false;
    this.eleccionAlcance = null;
    this.eleccionFormato = null;
  }

  readonly exportacion = inject(ExportacionService);

  /**
   * Exportación de formularios (HU-FOR-006, listado y Ver información): la
   * capa de carga y el bloqueo los da ExportacionService (HU-FOR-034); al
   * terminar, el mensaje indica el formato y cada formulario con su número de
   * registros.
   */
  private async exportarFormularios(forms: readonly Formulario[], formato: DownloadFormatId,
    segmento?: string): Promise<void> {
    const resultado = await this.exportacion.exportar(formato);
    if (resultado === 'ok') {
      const detalle = forms.map(f => segmento
        ? `${f.nombre} (${segmento}): ${Math.ceil(registrosExportados(f.nombre) * 0.6)} registros`
        : `${f.nombre}: ${registrosExportados(f.nombre)} registros`).join(' · ');
      this.messageService.add({ severity: 'success', summary: 'Exportación completada',
        detail: `El archivo ${formato.toUpperCase()} se generó correctamente. ${detalle}.`, life: 6000 });
    } else if (resultado === 'error') {
      this.messageService.add({ severity: 'error', summary: 'No se pudo completar la exportación',
        detail: MENSAJE_ERROR_EXPORTACION, life: 8000 });
    }
  }

  cerrarDetalle() {
    this.detalleAbierto = null;
    this.detalleSegmento = null;
    // En el wizard de 3 pasos, el listado y el registro manual viven en
    // el mismo paso (Formularios). Cerrar el detalle sólo limpia el estado;
    // el step se mantiene en 1.
  }

  // ──────────────────────────────────────────────────────────────────────
  // Resultado del último envío a validación central (simulación de demostración).
  // En producción este estado llega del backend tras "Enviar Categoría"; aquí se
  // elige desde "Control de envío" con un switch demo qué responderá la validación
  // central. Al pulsar "Enviar Categoría" se APLICA ese resultado:
  //   • rechazado → marca un formulario como "Rechazado por Deficiencia" (su motivo
  //                 se consulta en el listado, Sección 2 → "Ver motivo") y la
  //                 Sección 3 muestra el envío rechazado.
  //   • aceptado  → todos los formularios pasan a Envío / Enviado (4-S).
  //   • enProceso → todos quedan en Validación central / En validación (3-V).
  // La barra de envío lo refleja desde el estado de los formularios
  // (ver `estadoCategoria`).
  // ──────────────────────────────────────────────────────────────────────
  respuestaCentral: RespuestaCentral = 'aceptado';

  /** True una vez que se pulsó "Enviar Categoría" (para mostrar el resultado). */
  categoriaEnviada = false;

  readonly respuestaCentralOptions = [
    { label: 'En proceso', value: 'enProceso' },
    { label: 'Aceptado', value: 'aceptado' },
    { label: 'Rechazado por deficiencia', value: 'rechazado' },
  ];

  // ──────────────────────────────────────────────────────────────────────
  // Sub-vista "Generar protocolo de importación" — pertenece al Paso 2.
  // Se abre desde el menú ⋮ de cada fila (por formulario). El listado se
  // oculta y se vuelve con "Volver al listado". El contexto del wizard
  // (entidad/categoría/año/periodo) sigue visible en el context bar.
  // ──────────────────────────────────────────────────────────────────────
  protocoloAbierto: Formulario | null = null;

  abrirProtocolo(form: Formulario | null) {
    if (!form) return;
    this.cerrarDetalle();
    this.controlEnvioAbierto = false;
    this.protocoloAbierto = form;
    queueMicrotask(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  cerrarProtocolo() {
    this.protocoloAbierto = null;
  }

  /**
   * Menú ⋮ por fila. Se arma al abrirlo, con las acciones que la matriz
   * estado↔acción habilita para ese formulario (HU-FOR-002, escenario 3). Las
   * que no aplican no se muestran inhabilitadas: no se muestran.
   *
   * Exportar y Validar no entran: viven sólo en la barra de acciones, sobre
   * la selección. Repetirlas aquí duplicaba la misma acción en la misma
   * pantalla. La matriz las sigue usando para decidir qué filas se marcan.
   *
   * Orden: acción principal (Ver información), consulta (Historial) y, tras
   * el separador, el protocolo, que es el único que no depende de que haya
   * información.
   */
  menuFormularioItems: MenuItem[] = [];

  /** Definición de cada acción del menú; la matriz decide cuáles entran. */
  private readonly ACCIONES_MENU: ReadonlyArray<{
    accion: AccionFormulario;
    item: MenuItem;
    separadorAntes?: boolean;
  }> = [
    {
      accion: 'verInformacion',
      item: {
        label: 'Ver información',
        icon: 'pi pi-eye',
        command: () => { if (this.selectedFormularioForMenu) this.abrirDetalle(this.selectedFormularioForMenu); },
      },
    },
    {
      accion: 'historial',
      item: {
        label: 'Historial proceso',
        icon: 'pi pi-history',
        command: () => this.verControlEnvio(this.selectedFormularioForMenu),
      },
    },
    {
      accion: 'protocolo',
      separadorAntes: true,
      item: {
        label: 'Generar protocolo de importación',
        icon: 'pi pi-file-export',
        command: () => this.abrirProtocolo(this.selectedFormularioForMenu),
      },
    },
  ];

  abrirMenuFormulario(event: Event, form: Formulario) {
    this.selectedFormularioForMenu = form;
    this.menuFormularioItems = this.construirMenuFormulario(form);
    this.menuFormulario.toggle(event);
  }

  /** Acciones habilitadas para un formulario, según la matriz del catálogo. */
  accionesDe(form: Formulario): readonly AccionFormulario[] {
    return accionesDe(form.etapa, form.estado);
  }

  private construirMenuFormulario(form: Formulario): MenuItem[] {
    const habilitadas = this.accionesDe(form);
    const items: MenuItem[] = [];
    for (const def of this.ACCIONES_MENU) {
      if (!habilitadas.includes(def.accion)) continue;
      if (def.separadorAntes && items.length > 0) items.push({ separator: true });
      items.push(def.item);
    }
    return items;
  }

  /* ── Selección (HU-FOR-002, criterios 11 y 13) ────────────────────────── */

  /**
   * Una fila se puede marcar sólo si admite alguna acción que opere sobre la
   * selección (exportar o validar). `p-table` lo consulta por fila y también
   * al marcar todas con la casilla del encabezado.
   */
  readonly esSeleccionable = (row: { data: Formulario }): boolean =>
    this.admite(row.data, 'exportar') || this.admite(row.data, 'validar');

  admite(form: Formulario, accion: AccionFormulario): boolean {
    return admiteAccion(form.etapa, form.estado, accion);
  }

  /** Exportar: toda la selección debe tener información almacenada. */
  get canExport(): boolean {
    return this.selectedFormularios.length > 0
      && this.selectedFormularios.every(f => this.admite(f, 'exportar'));
  }

  /** Motivo por el que Exportar está inhabilitado; vacío cuando está activo. */
  get exportarTooltip(): string {
    if (this.selectedFormularios.length === 0) return 'Marque al menos un formulario para exportar';
    if (!this.canExport) return 'La selección incluye formularios sin información almacenada, que no admiten exportación';
    return '';
  }

  /** Motivo por el que Validar está inhabilitado; vacío cuando está activo. */
  get validarTooltip(): string {
    if (!this.hasPermission('validar')) return 'No tiene permiso para validar formularios';
    if (this.selectedFormularios.length === 0) return 'Marque al menos un formulario para validar';
    if (!this.canValidate) return 'La selección incluye formularios que no admiten validación en su estado actual';
    return '';
  }

  /**
   * Control de envío como PANTALLA dedicada (no toggle lateral): se abre desde
   * la acción ⋮ de una fila y reemplaza el listado, igual que las sub-vistas de
   * Registro manual / Protocolo. Se vuelve con "Volver al listado".
   */
  controlEnvioAbierto = false;

  /**
   * Formulario cuyas deficiencias se están viendo. Las dos entradas al control
   * de envío llevan aquí: la acción ⋮ de la fila y el tag "Deficiencia" de la
   * columna Estado. Su nombre encabeza el contexto de la pantalla.
   */
  controlEnvioFormulario: Formulario | null = null;

  /** Abre el historial de procesos del formulario (acción ⋮ de la fila). */
  verControlEnvio(form: Formulario | null = null): void {
    if (!this.filtersApplied) return;
    this.controlEnvioFormulario = form ?? this.selectedFormularioForMenu;
    this.refrescarDeficienciasVisibles();
    this.cerrarDetalle();
    this.cerrarProtocolo();
    this.controlEnvioAbierto = true;
    queueMicrotask(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  cerrarControlEnvio(): void {
    this.controlEnvioAbierto = false;
    this.controlEnvioFormulario = null;
    this.deficienciasVisibles = [];
  }

  /**
   * Procesos del formulario que NO generaron deficiencias. El histórico los
   * lista igual —aceptado, error técnico, todavía en curso—: son parte del
   * expediente aunque sus columnas de deficiencia vayan vacías.
   */
  private readonly procesosSinDeficiencia: readonly ProcesoDetalle[] = [
    { etapa: 1, idDetalleProceso: 4801, estado: 'A', fechaProceso: '11/03/2024 08:52', usuarioProceso: 'jmunoz', deficiencias: [] },
    { etapa: 1, idDetalleProceso: 4815, estado: 'E', fechaProceso: '11/03/2024 15:20', usuarioProceso: 'mrojas', deficiencias: [] },
    { etapa: 2, idDetalleProceso: 4820, estado: 'W', fechaProceso: '12/03/2024 09:07', usuarioProceso: 'jmunoz', deficiencias: [] },
  ];

  /**
   * ÚLTIMO proceso de importación, por tipo de error. Un proceso cierra con una
   * sola familia de códigos —o el archivo está mal formado (estructura) o le
   * falta información exigida por la categoría (completitud)—, y cada familia
   * cuelga de su propio detalle de proceso.
   *
   * Ninguna deficiencia de importación es permisible ni admite comentario: un
   * archivo mal formado no se justifica, se corrige y se vuelve a importar.
   */
  private readonly importacionPorTipo: Readonly<
    Record<TipoDeficiencia, ProcesoDetalle>
  > = {
    // ESTRUCTURA: el archivo no cumple el protocolo de importación.
    estructura: {
      etapa: 1, idDetalleProceso: 4831, estado: 'D',
      fechaProceso: '15/03/2024 16:38', usuarioProceso: 'lcastro',
      deficiencias: [
        { id: 1, codMensaje: 'EST-004', mensaje: 'Longitud de registro distinta a la declarada en el protocolo de importación.', mensajeAdicional: 'Registro 1.248: se esperaban 120 caracteres y se recibieron 134.', permisible: false, requiereComentario: false },
        { id: 2, codMensaje: 'EST-011', mensaje: 'Campo numérico con caracteres no válidos.', mensajeAdicional: 'Registro 87, variable SLDO_INC: se recibió "1.2O5", donde la letra O no es un dígito.', permisible: false, requiereComentario: false },
        { id: 3, codMensaje: 'EST-019', mensaje: 'Código de concepto inexistente en la lista de la categoría.', mensajeAdicional: 'Registro 302: el concepto 1.1.99 no pertenece a la lista de CGN2015_001.', permisible: false, requiereComentario: false },
        { id: 4, codMensaje: 'EST-023', mensaje: 'Registro duplicado para el mismo concepto y tercero.', mensajeAdicional: '', permisible: false, requiereComentario: false },
      ],
    },
    // COMPLETITUD: el archivo está bien formado, pero no trae todo lo que la
    // categoría exige.
    completitud: {
      etapa: 1, idDetalleProceso: 4832, estado: 'D',
      fechaProceso: '15/03/2024 16:38', usuarioProceso: 'lcastro',
      deficiencias: [
        { id: 1, codMensaje: 'COMP-002', mensaje: 'Concepto obligatorio de la categoría sin registro en el archivo.', mensajeAdicional: 'Faltan los conceptos 1.1.05, 2.4.01 y 3.1.10.', permisible: false, requiereComentario: false },
        { id: 2, codMensaje: 'COMP-014', mensaje: 'El archivo no incluye todos los periodos exigidos por la categoría.', mensajeAdicional: '', permisible: false, requiereComentario: false },
        { id: 3, codMensaje: 'COMP-021', mensaje: 'Registro sin el tercero obligatorio para el concepto reportado.', mensajeAdicional: '', permisible: false, requiereComentario: false },
        { id: 4, codMensaje: 'COMP-036', mensaje: 'Concepto informado sin la nota explicativa que exige la categoría.', mensajeAdicional: '', permisible: false, requiereComentario: false },
      ],
    },
  };

  /**
   * Procesos de validación del formulario. El consecutivo de la deficiencia
   * vuelve a empezar en 1 en cada etapa: es por etapa, no global.
   */
  private readonly procesosValidacion: readonly ProcesoDetalle[] = [
    {
      // Ronda anterior de validación central. Su deficiencia YA se justificó y
      // el comentario viajó con ese envío: es la fila que deja ver el modo
      // consulta —se lee, con la fecha en que se diligenció, y no se reescribe.
      etapa: 3, idDetalleProceso: 4818, estado: 'M',
      fechaProceso: '12/03/2024 16:05', usuarioProceso: 'jmunoz',
      deficiencias: [
        {
          id: 1, codMensaje: 'CEN-014',
          mensaje: 'Variación superior al 50% frente al periodo anterior.',
          mensajeAdicional: 'Concepto 1.1.20: pasó de 73.000.000 a 120.000.000, una variación de +64,4%.',
          permisible: true, requiereComentario: true,
          comentarioGuardado: 'La variación corresponde al traslado del convenio interadministrativo 2023-118, registrado en el periodo por instrucción de la Secretaría de Hacienda.',
          fechaComentario: '12/03/2024 17:20',
        },
      ],
    },
    {
      etapa: 2, idDetalleProceso: 4822, estado: 'D',
      fechaProceso: '13/03/2024 10:44', usuarioProceso: 'mrojas',
      deficiencias: [
        { id: 1, codMensaje: 'VAL-001', mensaje: 'El total de débitos no coincide con el total de créditos del formulario.', mensajeAdicional: 'Débitos 4.812.900.400 · Créditos 4.812.899.100 · Diferencia 1.300.', permisible: false, requiereComentario: false },
        { id: 2, codMensaje: 'VAL-032', mensaje: 'Concepto obligatorio sin valor diligenciado.', mensajeAdicional: '', permisible: false, requiereComentario: false },
        { id: 3, codMensaje: 'VAL-045', mensaje: 'Saldo negativo en una cuenta que no admite naturaleza contraria.', mensajeAdicional: '', permisible: true, requiereComentario: false },
        { id: 4, codMensaje: 'VAL-051', mensaje: 'El saldo inicial no coincide con el saldo final del periodo anterior.', mensajeAdicional: '', permisible: false, requiereComentario: false },
      ],
    },
    {
      etapa: 3, idDetalleProceso: 4823, estado: 'M',
      fechaProceso: '14/03/2024 11:27', usuarioProceso: 'mrojas',
      deficiencias: [
        { id: 1, codMensaje: 'CEN-014', mensaje: 'Variación superior al 50% frente al periodo anterior.', mensajeAdicional: 'Concepto 1.1.20: pasó de 120.000.000 a 410.000.000, una variación de +241,7%.', permisible: true, requiereComentario: true },
        { id: 2, codMensaje: 'CEN-027', mensaje: 'Operación recíproca sin contraparte reportada por la entidad par.', mensajeAdicional: 'El tercero 899999068, por 85.400.000, no aparece en el reporte de la entidad recíproca.', permisible: true, requiereComentario: true },
        { id: 3, codMensaje: 'CEN-063', mensaje: 'Valor reportado en cero en un concepto con movimiento en el periodo anterior.', mensajeAdicional: '', permisible: true, requiereComentario: true },
        { id: 4, codMensaje: 'CEN-078', mensaje: 'Tercero reportado sin identificación válida.', mensajeAdicional: '', permisible: true, requiereComentario: true },
        { id: 5, codMensaje: 'CEN-084', mensaje: 'Cuenta reportada que no aplica para la naturaleza jurídica de la entidad.', mensajeAdicional: '', permisible: true, requiereComentario: true },
        { id: 6, codMensaje: 'CEN-092', mensaje: 'Depreciación acumulada mayor al valor bruto del activo.', mensajeAdicional: '', permisible: false, requiereComentario: false },
        { id: 7, codMensaje: 'CEN-105', mensaje: 'Concepto informado sin nota explicativa asociada.', mensajeAdicional: '', permisible: true, requiereComentario: true },
      ],
    },
  ];

  /**
   * Deficiencias por formulario (id → filas). Se crean la primera vez que se
   * abre el control de envío de ese formulario y se conservan, de modo que el
   * getter devuelve SIEMPRE el mismo array: si recreara la lista en cada ciclo
   * de detección de cambios, la tabla y los comentarios se reiniciarían solos.
   */
  private readonly deficienciasPorFormulario = new Map<number, DeficienciaEnvio[]>();

  /**
   * Tipo de error con el que cerró el último proceso de importación de cada
   * formulario. Lo asigna el resultado de la importación; sin entrada aquí, el
   * formulario no tiene deficiencias de importación.
   */
  private readonly tipoDeficienciaPorFormulario = new Map<number, TipoDeficiencia>();

  /** Deficiencias del formulario abierto en el control de envío. */
  get deficienciasEnvio(): DeficienciaEnvio[] {
    const form = this.controlEnvioFormulario;
    return form ? this.expedienteDe(form) : [];
  }

  /**
   * Expediente (filas) de un formulario. Se arma la primera vez y se conserva:
   * los comentarios se guardan sobre estas filas, así que rehacerlas los
   * borraría.
   */
  private expedienteDe(form: Formulario): DeficienciaEnvio[] {
    const existentes = this.deficienciasPorFormulario.get(form.id);
    if (existentes) return existentes;
    const filas = this.construirExpediente(form).flatMap(filasDeProceso);
    this.deficienciasPorFormulario.set(form.id, filas);
    return filas;
  }

  /**
   * Procesos que el formulario generó en esta sesión del demo: cada validación
   * (y cada modificación) crea uno nuevo (HU-FOR-033, criterio 6). Se suman al
   * expediente mock; en producción los registra el backend.
   */
  private readonly procesosNuevos = new Map<number, ProcesoDetalle[]>();
  /** Consecutivo de los procesos nuevos: siguen a los del mock (≤ 4832). */
  private siguienteIdProceso = 4900;

  /**
   * Registra un proceso nuevo en el expediente del formulario. Si el
   * expediente ya estaba armado, se le agregan las filas (sin rehacerlo, para
   * no perder comentarios); el arreglo se reemplaza para que el árbol se
   * reconstruya. Los procesos anteriores quedan en consulta: sólo el último
   * admite comentario.
   */
  private registrarProceso(form: Formulario, etapa: EtapaId, estado: EstadoId): void {
    const proceso: ProcesoDetalle = {
      etapa,
      idDetalleProceso: this.siguienteIdProceso++,
      estado,
      fechaProceso: this.ahoraProceso(),
      usuarioProceso: this.sesion.usuario()?.correo?.split('@')[0] ?? 'usuario',
      deficiencias: [],
    };
    this.procesosNuevos.set(form.id, [...(this.procesosNuevos.get(form.id) ?? []), proceso]);
    const cache = this.deficienciasPorFormulario.get(form.id);
    if (cache) {
      this.deficienciasPorFormulario.set(form.id, [...cache, ...filasDeProceso(proceso)]);
    }
  }

  /** dd/mm/aaaa hh:mm, el formato de fecha del expediente. */
  private ahoraProceso(): string {
    const f = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()}`
      + ` ${dos(f.getHours())}:${dos(f.getMinutes())}`;
  }

  /** Id del último proceso del formulario en la etapa en que se encuentra. */
  private ultimoProcesoDe(form: Formulario): number {
    const filas = this.expedienteDe(form);
    const enEtapa = filas.filter(d => d.etapa === form.etapa);
    return (enEtapa.length ? enEtapa : filas)
      .reduce((max, d) => Math.max(max, d.idDetalleProceso), 0);
  }

  /**
   * Deficiencias del último proceso que exigen comentario y siguen sin él.
   * Sólo cuenta en Requiere comentario: en otro estado no hay nada pendiente.
   */
  comentariosPendientes(form: Formulario): number {
    if (form.estado !== 'M') return 0;
    const ultimo = this.ultimoProcesoDe(form);
    return this.expedienteDe(form).filter(d =>
      d.idDetalleProceso === ultimo && d.requiereComentario && !d.comentarioGuardado,
    ).length;
  }

  /**
   * Comentarios ya diligenciados en el último proceso. Son los que una
   * modificación obliga a diligenciar de nuevo (criterio 7). Sólo mira
   * expedientes ya armados: un comentario sólo se escribe desde el historial,
   * que es el que arma el expediente.
   */
  comentariosDiligenciados(form: Formulario): number {
    const filas = this.deficienciasPorFormulario.get(form.id);
    if (!filas) return 0;
    const ultimo = filas.reduce((max, d) => Math.max(max, d.idDetalleProceso), 0);
    return filas.filter(d =>
      d.idDetalleProceso === ultimo && d.requiereComentario && !!d.comentarioGuardado,
    ).length;
  }

  /**
   * Respuesta del "servicio" al guardar un comentario (HU-FOR-033, criterios
   * 1, 3 y 4): si el proceso ya no tiene pendientes, pasa de Requiere
   * comentario a Aceptado, sin ejecutar validaciones. La interfaz sólo refleja
   * el resultado; aquí se simula lo que decide el backend.
   */
  onComentarioGuardado(evento: ComentarioGuardadoEvento): void {
    const form = this.controlEnvioFormulario;
    if (!form || evento.pendientes > 0) return;

    // El proceso cierra: sus filas pasan a Aceptado y conservan sus comentarios.
    this.expedienteDe(form)
      .filter(d => d.idDetalleProceso === evento.idDetalleProceso)
      .forEach(d => { d.estado = 'A'; });

    const actualizado: Formulario = { ...form, estado: 'A' };
    this._formulariosBase = this._formulariosBase.map(f => f.id === form.id ? actualizado : f);
    this.controlEnvioFormulario = actualizado;
  }

  /**
   * Arma el expediente de un formulario: todos sus registros de detalle, en
   * orden cronológico (el id del detalle crece con el tiempo). Los procesos que
   * cerraron sin deficiencia van igual — el histórico los lista con las
   * columnas de deficiencia vacías.
   *
   * Un formulario sin registro en el detalle no tiene proceso alguno: devuelve
   * lista vacía y la vista muestra su estado vacío.
   */
  private construirExpediente(form: Formulario): readonly ProcesoDetalle[] {
    if (form.estado === null) return [];
    const tipo = this.tipoDeficienciaPorFormulario.get(form.id);
    const procesos: ProcesoDetalle[] = [...this.procesosSinDeficiencia];
    // Los procesos de validación sólo entran si el formulario llegó a
    // validarse: uno que cerró la importación con deficiencia (etapa 1) nunca
    // pasó de ahí, y colgarle deficiencias de validación central sería mentir.
    if (this.tieneDeficiencias(form) && form.etapa >= 2) procesos.push(...this.procesosValidacion);
    if (tipo) procesos.push(this.importacionPorTipo[tipo]);
    procesos.push(...(this.procesosNuevos.get(form.id) ?? []));
    return procesos.sort((a, b) => a.idDetalleProceso - b.idDetalleProceso);
  }

  // ── Panel de demostración ─────────────────────────────────────────────────
  // Un solo formato —qué acción se simula y con qué caso— y un panel por
  // contexto: el panel vive donde se ve su efecto. Meterlos todos en el paso
  // Envíos dejaba las simulaciones del control de envío y de la importación
  // fuera de la vista donde se notan, y había que volver atrás para cambiarlas.
  // En producción nada de esto existe: el caso lo determina el backend.

  /** Acción simulada en el paso Envíos (el control de envío tiene la suya). */
  private demoAccionEnvio: 'entidades' | 'envio' | 'adjunto' = 'entidades';

  /** Acción activa del panel de demostración. */
  get demoAccion(): 'importar' | 'entidades' | 'envio' | 'adjunto' {
    return this.demoAccionEnvio;
  }
  set demoAccion(valor: 'importar' | 'entidades' | 'envio' | 'adjunto') {
    if (valor !== 'importar') this.demoAccionEnvio = valor;
  }

  /** Acciones simulables desde el paso Envíos: las que deciden el envío. */
  readonly demoAccionOptions = [
    { label: 'Entidades agregadas', value: 'entidades' },
    { label: 'Enviar categoría', value: 'envio' },
    { label: 'Enviar adjunto', value: 'adjunto' },
  ];

  /** Acción simulada en el listado (paso 2): mismo formato que la de Envíos. */
  demoListadoAccion: 'flujo' | 'exportar' = 'exportar';

  readonly demoListadoAccionOptions = [
    { label: 'Flujo completo', value: 'flujo' },
    { label: 'Exportar', value: 'exportar' },
  ];

  private readonly demoFlujoOptions = [
    { label: 'Dejar todos los formularios en 2-A', value: 'todos2A' },
  ];

  /** Casos de la acción activa (arrays estables, no copias). */
  get demoListadoCasoOptions(): { label: string; value: string }[] {
    return this.demoListadoAccion === 'flujo' ? this.demoFlujoOptions : this.exportacion.escenariosDemo;
  }

  /**
   * Flujo completo no guarda caso: queda sin valor para que elegirlo de nuevo
   * vuelva a aplicarse. Exportar lee y escribe el escenario de ExportacionService.
   */
  get demoListadoCaso(): string | null {
    return this.demoListadoAccion === 'flujo' ? null : this.exportacion.escenarioDemo();
  }
  set demoListadoCaso(valor: string | null) {
    if (!valor) return;
    if (this.demoListadoAccion === 'flujo') this.aplicarDemoFlujo();
    else this.exportacion.escenarioDemo.set(valor as EscenarioExportacion);
  }

  /**
   * Flujo completo (sólo demostración, sección 2): deja todos los formularios
   * en 2-A y el envío aceptado, para recorrer envío → adjunto → reimportación
   * → reenvío sin corregir uno por uno los formularios con deficiencias.
   */
  aplicarDemoFlujo(): void {
    this._formulariosBase = this._formulariosBase.map(f => ({
      ...f, etapa: 2 as EtapaId, estado: 'A' as EstadoId,
    }));
    this.selectedFormularios = [];
    this.categoriaEnviada = false;
    this.respuestaCentral = 'aceptado';
    this.trabajoEnCurso = false;
    this.adjuntoActual = null;
    this.adjuntoConfigurado = true;
    this.permisoAdjunto = true;
    // Sin situación elegida: así cualquiera de la lista vuelve a aplicarse
    // (el p-select no avisa si se elige el valor que ya tiene).
    this.demoAdjunto = null;
    this.demoResultadoCarga = 'exitoso';
    this.messageService.add({
      severity: 'info',
      summary: 'Demostración',
      detail: 'Todos los formularios quedaron validados. Ya puede enviar la categoría.',
      life: 4000,
    });
  }

  /** Casos de la acción activa. Devuelve el array existente, no una copia:
      recrearlo en cada ciclo obligaría al p-select a repintar su lista. */
  get demoCasoOptions(): { label: string; value: string }[] {
    switch (this.demoAccion) {
      case 'entidades': return this.modoEntidadesOptions;
      case 'importar': return this.escenarioImportOptions;
      case 'adjunto': return this.demoAdjuntoOptions;
      default: return this.respuestaCentralOptions;
    }
  }

  /** El caso activo se lee y se escribe sobre el estado real de cada acción. */
  get demoCaso(): string | null {
    switch (this.demoAccion) {
      case 'entidades': return this.demoModoEntidades;
      case 'importar': return this.escenarioImport;
      case 'adjunto': return this.demoAdjunto;
      default: return this.respuestaCentral;
    }
  }
  set demoCaso(valor: string | null) {
    switch (this.demoAccion) {
      case 'entidades':
        this.demoModoEntidades = valor as typeof this.demoModoEntidades;
        break;
      case 'importar':
        this.escenarioImport = valor as typeof this.escenarioImport;
        // El escenario cambia el contexto simulado: el diálogo de importación
        // descarta lo diligenciado, igual que cuando el switch vivía dentro.
        this.onEscenarioImportChange();
        break;
      case 'adjunto':
        this.demoAdjunto = valor as typeof this.demoAdjunto;
        this.onDemoAdjuntoChange();
        break;
      default:
        this.respuestaCentral = valor as typeof this.respuestaCentral;
        break;
    }
  }

  /**
   * Expediente que ve el árbol. Se cachea en un campo, en vez de enlazar el
   * getter, para que el árbol no se reconstruya en cada ciclo de detección.
   */
  deficienciasVisibles: DeficienciaEnvio[] = [];

  /**
   * Último proceso de la etapa del formulario abierto (0 = ninguno). Es el
   * único que admite comentario (HU-FOR-033, criterio 2).
   */
  get ultimoProcesoId(): number {
    const form = this.controlEnvioFormulario;
    return form ? this.ultimoProcesoDe(form) : 0;
  }


  /** Toma el expediente del formulario abierto. */
  private refrescarDeficienciasVisibles(): void {
    this.deficienciasVisibles = this.deficienciasEnvio;
  }

  /**
   * Resumen del expediente. Cuenta deficiencias, no filas: las de los
   * procesos que cerraron sin ninguna no suman.
   */
  get resumenDeficiencias(): string {
    const total = this.deficienciasVisibles.filter(d => d.id !== null).length;
    const plural = total === 1 ? 'deficiencia' : 'deficiencias';
    const procesos = new Set(this.deficienciasEnvio.map(d => d.idDetalleProceso)).size;
    return `${procesos} proceso(s) · ${total} ${plural}`;
  }

  // ── Estados con hallazgos ─────────────────────────────────────────────────
  // El estado de la grilla es información, no navegación: al detalle se llega
  // por la acción "Historial proceso" del menú de la fila, que es la única
  // puerta. Un tag clicable duplicaba el acceso y hacía creer que cada estado
  // llevaba a un sitio distinto.

  /**
   * True si el formulario tiene deficiencias en su expediente. Son dos estados,
   * no uno: Deficiencia (D) —el hallazgo obliga a corregir y reimportar— y
   * Requiere comentario (M) —el hallazgo es permisible y se resuelve
   * justificándolo—. Los dos cuelgan procesos de validación del expediente.
   */
  tieneDeficiencias(form: Formulario): boolean {
    return form.estado === 'D' || form.estado === 'M';
  }

  // ── Tipo de usuario (mock de demostración) ──
  // Dispara los dos eventos de resolución de entidad del Paso 1.
  readonly entidadLocalPorDefecto: Entidad = {
    codigo: '110100000', nit: '830.000.000-0',
    razonSocial: 'Contaduría General de la Nación',
    departamento: 'Bogotá D.C.', municipio: 'Bogotá D.C.', estado: 'Activo',
  };
  /** Entidad local inactiva (mock) — escenario "sin categorías activas". */
  readonly entidadLocalInactiva: Entidad = {
    codigo: '210111076', nit: '800.345.678-3',
    razonSocial: 'Municipio de Puerto Nariño',
    departamento: 'Amazonas', municipio: 'Puerto Nariño', estado: 'Inactivo',
  };
  tiposUsuarioOptions = [
    { label: 'Tipo L · Entidad local (carga automática)', value: 'L' },
    { label: 'Tipo L · Entidad inactiva (sin categorías activas)', value: 'L_INACTIVA' },
    { label: 'Tipo A, C y E · Selecciona del directorio', value: 'ACE' },
  ];
  tipoUsuario: TipoUsuario = 'L';

  get esTipoLocal(): boolean {
    return this.tipoUsuario === 'L' || this.tipoUsuario === 'L_INACTIVA';
  }

  /** True cuando la entidad seleccionada está inactiva (no opera ninguna categoría). */
  get entidadInactiva(): boolean {
    return this.filterEntidad?.estado === 'Inactivo';
  }

  // ── Filtros ──
  filterEntidad: Entidad | null = this.entidadLocalPorDefecto;
  selectedCategoria = '';
  selectedAnio = '';
  selectedPeriodo = '';
  filtersApplied = false;
  filtersCollapsed = false;

  // ── Cascada de filtros: Entidad → Categoría → Año → Periodo ──────────────
  // El contexto se arma en ese orden y cada eslabón depende del anterior: las
  // categorías las habilita la entidad, los años dependen de la categoría y los
  // periodos del año. Sin la cascada se puede armar un contexto imposible —una
  // categoría que la entidad no reporta, o un periodo inexistente para el año—
  // y el error sólo aparecería al aplicar. Cada lista se habilita cuando la
  // anterior tiene valor, y cambiar un eslabón limpia los que cuelgan de él.

  /** La categoría la habilita una entidad activa: la inactiva no reporta ninguna. */
  get categoriaHabilitada(): boolean {
    return !!this.filterEntidad && !this.entidadInactiva;
  }

  get anioHabilitado(): boolean {
    return this.categoriaHabilitada && !!this.selectedCategoria;
  }

  get periodoHabilitado(): boolean {
    return this.anioHabilitado && !!this.selectedAnio;
  }

  /**
   * Por qué está bloqueada la lista. Sólo lo explica el PRIMER eslabón que
   * falta —el siguiente paso accionable—: si aún no hay entidad, año y periodo
   * no repiten el aviso, que ya se está dando arriba.
   *
   * Va como texto visible bajo el campo, no como tooltip: en tablet no hay
   * hover y un select deshabilitado no dispara el suyo.
   */
  get ayudaCategoria(): string {
    // La entidad inactiva ya tiene su propia alerta arriba; no se duplica.
    if (this.categoriaHabilitada || this.entidadInactiva) return '';
    return 'Seleccione una entidad primero';
  }

  get ayudaAnio(): string {
    return !this.anioHabilitado && this.categoriaHabilitada
      ? 'Seleccione una categoría primero' : '';
  }

  get ayudaPeriodo(): string {
    return !this.periodoHabilitado && this.anioHabilitado
      ? 'Seleccione un año primero' : '';
  }

  /**
   * Cambiar la categoría invalida el año y el periodo elegidos para la anterior
   * — y también las entidades agregadas: se asignan POR categoría, así que
   * arrastrarlas enviaría la categoría nueva con las entidades de la anterior.
   */
  onCategoriaChange() {
    this.selectedAnio = '';
    this.selectedPeriodo = '';
    this.selectedEntidades = [];
    this.onFiltroModificado();
  }

  /** Cambiar el año invalida el periodo elegido para el anterior. */
  onAnioChange() {
    this.selectedPeriodo = '';
    this.onFiltroModificado();
  }

  /** Etiqueta visible de la entidad seleccionada (código - razón social). */
  get entidadLabel(): string {
    return this.filterEntidad
      ? `${this.filterEntidad.codigo} - ${this.filterEntidad.razonSocial}`
      : '';
  }

  // ──────────────────────────────────────────────────────────────────────
  // Directorio de entidades — selección ÚNICA mediante el componente
  // compartido `app-directorio-entidades` (mismo estándar que Levantamiento
  // de Restricciones). El usuario A/C/E lo abre desde el campo Entidad.
  // ──────────────────────────────────────────────────────────────────────
  mostrarDirectorioEntidades = false;

  /**
   * Resuelve la entidad según el tipo de usuario (mock de los dos eventos).
   * Cambiar de contexto de entidad invalida cualquier filtro ya aplicado.
   */
  onTipoUsuarioChange() {
    this.resetContextoEntidad();
    this.mostrarDirectorioEntidades = false;
    if (this.tipoUsuario === 'L') {
      // Evento 1 — Local: la entidad se carga por defecto, sin modal.
      this.filterEntidad = this.entidadLocalPorDefecto;
    } else if (this.tipoUsuario === 'L_INACTIVA') {
      // Escenario — Local con entidad inactiva: carga la entidad inactiva (dispara alerta).
      this.filterEntidad = this.entidadLocalInactiva;
    } else {
      // Evento 2 — A/C/E: el usuario abre el directorio desde el campo Entidad.
      this.filterEntidad = null;
    }
  }

  abrirDirectorioEntidades() {
    // El usuario local no elige entidad: la suya viene cargada por defecto.
    if (this.esTipoLocal) return;
    this.mostrarDirectorioEntidades = true;
  }

  onEntidadSeleccionada(e: Entidad) {
    this.filterEntidad = e;
    // Cambiar la entidad del contexto invalida los filtros aplicados.
    this.resetContextoEntidad();
    this.messageService.add({
      severity: 'success',
      summary: 'Entidad seleccionada',
      detail: this.entidadLabel,
      life: 3000,
    });
  }

  limpiarEntidad() {
    this.filterEntidad = null;
    this.resetContextoEntidad();
  }

  /**
   * Reinicia el contexto dependiente cuando cambia la entidad — también al
   * cambiar de tipo de usuario, que resuelve otra entidad. Categoría, año y
   * periodo cuelgan de ella: conservarlos dejaría el contexto de la entidad
   * anterior sobre una entidad nueva.
   */
  private resetContextoEntidad() {
    this.selectedCategoria = '';
    this.selectedAnio = '';
    this.selectedPeriodo = '';
    this.selectedEntidades = [];
    this.filtersApplied = false;
    this.filtersCollapsed = false;
    this.cancelarCargaListado();
    this.cerrarControlEnvio();
    this.showImportDialog = false;
    this.cerrarPanelesPaso1();
  }

  /**
   * `modoEntidades` define cómo se comporta el envío de la categoría frente a
   * las entidades agregadas (3 escenarios):
   *   • 'noAplica'    → la categoría no gestiona entidades agregadas. El botón
   *                     "Entidades agregadas" queda inactivo y el envío procede
   *                     sin validar entidades.
   *   • 'obligatoria' → exige al menos una entidad. Si no hay, el envío se
   *                     bloquea con un mensaje (Alerta 1).
   *   • 'agregadora'  → entidad agregadora: si no hay entidades configuradas,
   *                     el envío se confirma con asunción de responsabilidad
   *                     (Alerta 2). Ver enviarCategoria().
   * Sin valor explícito se asume 'noAplica'.
   */
  categoriaOptions: { label: string; value: string; modoEntidades?: ModoEntidades }[] = [
    { label: 'Seleccione categoría', value: '' },
    { label: 'INFORMACIÓN CONTABLE PÚBLICA CONVERGENCIA', value: 'ICP', modoEntidades: 'agregadora' },
    { label: 'INFORMACIÓN PRESUPUESTAL', value: 'IP', modoEntidades: 'obligatoria' },
    { label: 'INFORMACIÓN FINANCIERA', value: 'IF', modoEntidades: 'noAplica' },
    { label: 'CONTROL INTERNO CONTABLE', value: 'CIC', modoEntidades: 'obligatoria' },
    { label: 'CGR PRESUPUESTAL', value: 'CGR', modoEntidades: 'agregadora' },
    { label: 'FUT GASTOS DE FUNCIONAMIENTO', value: 'FUT_GF', modoEntidades: 'noAplica' },
    { label: 'FUT GASTOS DE INVERSIÓN', value: 'FUT_GI', modoEntidades: 'noAplica' },
    { label: 'FUT INGRESOS', value: 'FUT_ING', modoEntidades: 'noAplica' },
  ];

  anioOptions = [
    { label: 'Seleccione año', value: '' },
    { label: '2026', value: '2026' },
    { label: '2025', value: '2025' },
    { label: '2024', value: '2024' },
    { label: '2023', value: '2023' },
    { label: '2022', value: '2022' },
  ];

  /** Catálogo compartido: la etiqueta es el rango de meses. Ver periodos.ts. */
  periodoOptions = PERIODOS_FILTRO;

  // ──────────────────────────────────────────────────────────────────────
  // Acciones — agrupadas según el modelo de CRIS:
  //  • Globales (sobre toda la categoría): Importar, Enviar Adjunto,
  //    Entidades Agregadas, Generar protocolo, Exportar, Consultar Envíos.
  //  • Sobre seleccionados (1+ formularios marcados): Validar.
  //  • Terminal: Enviar Categoría — habilitada solo cuando TODOS los
  //    formularios del listado están validados localmente (etapa 2 / estado A).
  // ──────────────────────────────────────────────────────────────────────
  accionesGlobales: AccionPermiso[] = [
    { key: 'importar', label: 'Importar', icon: 'pi pi-upload', enabled: true },
    { key: 'enviarAdjunto', label: 'Enviar Adjunto', icon: 'pi pi-paperclip', enabled: true },
    { key: 'entidadesAgregadas', label: 'Entidades Agregadas', icon: 'pi pi-sitemap', enabled: true },
    { key: 'exportar', label: 'Exportar', icon: 'pi pi-download', enabled: true },
    { key: 'consultarEnvios', label: 'Consultar Envíos', icon: 'pi pi-inbox', enabled: true },
  ];

  accionesSeleccion: AccionPermiso[] = [
    { key: 'validar', label: 'Validar selección', icon: 'pi pi-check-circle', enabled: true },
  ];

  /**
   * Acciones dentro de Ver información. Exportar desde aquí es un permiso
   * distinto del Exportar del listado (opción hija de Ver información).
   */
  accionesVerInformacion: AccionPermiso[] = [
    { key: 'exportarInformacion', label: 'Exportar información', icon: 'pi pi-download', enabled: true },
  ];

  /** Compatibilidad: lista plana usada en lugares que aún la consumen. */
  get acciones(): AccionPermiso[] {
    return [...this.accionesGlobales, ...this.accionesSeleccion, ...this.accionesVerInformacion];
  }

  // ── Panel contextual activo ──
  activePanel: string | null = null;
  selectedFormularios: Formulario[] = [];

  // ── Importar (acción transversal de los 3 pasos) ──
  //
  // La importación sólo admite TXT (plano, según el protocolo de importación) y
  // es asíncrona. El front no lee el archivo: verifica su tamaño y lo transmite
  // (la extensión la restringe el explorador). Todas las confirmaciones ocurren
  // ANTES de transmitir, para que un archivo de hasta 5 MB no viaje para después
  // cancelarse. El diálogo recorre:
  //   1. 'seleccion'     → se elige el archivo
  //   ·  'rechazado'     → tamaño o contexto en proceso: un solo mensaje con
  //                        todas las situaciones; no se transmite
  //   2. 'confirmacion'  → SÓLO si el contexto tiene formularios con información
  //                        registrada: advertencia de reemplazo
  //   3. 'justificacion' → SÓLO si la categoría ya fue enviada: motivo y
  //                        justificación del reenvío
  //   4. 'iniciado'      → la carga fue recibida y será procesada; el resultado
  //                        llega por correo y queda en el historial del proceso
  /** Tamaño máximo del archivo de importación, en MB. */
  private readonly MAX_IMPORT_MB = 5;

  /** Archivo elegido. Se conserva hasta transmitirlo o descartarlo. */
  private importFile: File | null = null;
  importFileName = '';
  /** Situaciones de las verificaciones previas (vacío = el archivo pasó). */
  situacionesImport: string[] = [];
  /** El usuario ya aceptó la advertencia de reemplazo de esta carga. */
  private reemplazoConfirmado = false;
  /** Momento del diálogo de importación. */
  importPaso: 'seleccion' | 'justificacion' | 'confirmacion' | 'iniciado' | 'rechazado' = 'seleccion';

  /* ── Justificación del reenvío ─────────────────────────────────────────
     Si la categoría ya se envió a la CGN, volver a importar modifica
     información YA REPORTADA. No se bloquea, pero exige motivo Y justificación
     escrita: los dos campos son obligatorios. Se piden con el archivo ya
     cargado y verificado — lo que se justifica es un reenvío real, no la
     intención de hacerlo.
     El envío es, junto con la validación central, lo único que se razona
     por categoría; el resto del flujo es del contexto. */
  readonly REENVIO_JUSTIFICACION_MAX = 500;
  readonly reenvioMotivoOptions = [
    { label: 'Por error en el reporte de información', value: 'error' },
    { label: 'Solicitud de requerimiento por parte de la CGN', value: 'requerimiento' },
    { label: 'Conciliación de saldos pendientes', value: 'conciliacion' },
    { label: 'Otra', value: 'otra' },
  ];
  reenvioMotivo: string | null = null;
  reenvioJustificacion = '';
  reenvioMotivoError = '';
  reenvioJustificacionError = '';

  /** El reenvío de esta importación ya quedó justificado: no se vuelve a pedir. */
  reenvioJustificado = false;

  /** True si la categoría ya fue enviada a validación central. */
  get categoriaYaEnviada(): boolean {
    if (this.escenarioImport === 'reenvio') return true;
    return this.categoriaEnviada
      || this.filteredFormularios.some(f => this.esEnviado(f));
  }

  /** Diálogo de importación, accesible desde el botón transversal. */
  showImportDialog = false;

  /** Abre el diálogo de importación (gateado por el contexto del Paso 1). */
  abrirImportDialog() {
    if (!this.filtersApplied) return;
    this.resetImportDialog();
    this.showImportDialog = true;
  }

  /**
   * El switch de demostración cambia el contexto simulado, así que rehace la
   * validación en el acto — que es lo que hará el sistema real al aplicar los
   * filtros. Lo ya diligenciado se descarta: corresponde a otro escenario.
   */
  onEscenarioImportChange(): void {
    // El rechazo y las confirmaciones son de la carga en curso: con otro
    // escenario ya no aplican y el diálogo vuelve a la selección.
    if (this.importPaso !== 'iniciado') this.importPaso = 'seleccion';
    this.situacionesImport = [];
    this.reemplazoConfirmado = false;
    this.reenvioJustificado = false;
    this.reenvioMotivo = null;
    this.reenvioJustificacion = '';
    this.reenvioMotivoError = '';
    this.reenvioJustificacionError = '';
  }

  cerrarImportDialog() {
    this.showImportDialog = false;
    this.resetImportDialog();
  }

  private resetImportDialog() {
    this.importFile = null;
    this.importFileName = '';
    this.situacionesImport = [];
    this.reemplazoConfirmado = false;
    this.importPaso = 'seleccion';
    this.reenvioJustificado = false;
    this.reenvioMotivo = null;
    this.reenvioJustificacion = '';
    this.reenvioMotivoError = '';
    this.reenvioJustificacionError = '';
  }

  /**
   * Escenario de importación (SÓLO demostración). En producción esto no existe:
   * que haya o no información previa lo decide el estado del contexto. Como el
   * demo arranca con formularios ya importados, sin este switch nunca se vería
   * el mensaje de importación limpia.
   *   'auto'    → según los datos (lo que hará el sistema real)
   *   'limpio'  → fuerza "sin información previa": importación de primera vez
   *   'reenvio' → fuerza "categoría ya enviada": pide justificar el reenvío
   *   'enProceso' → fuerza "el contexto tiene un proceso en ejecución". Sin
   *                 esto habría que cargar dos veces seguidas para verlo.
   *   'rechazo'   → fuerza las dos verificaciones previas a la vez —archivo de
   *                 más de 5 MB y contexto en proceso—, para ver el mensaje
   *                 único con todas las situaciones sin buscar un archivo grande.
   */
  escenarioImport: 'auto' | 'limpio' | 'reenvio' | 'enProceso' | 'rechazo' = 'auto';
  readonly escenarioImportOptions = [
    { label: 'Con información en el contexto · reimportación', value: 'auto' },
    { label: 'Sin información en el contexto · importación limpia', value: 'limpio' },
    { label: 'Categoría ya enviada · reenvío', value: 'reenvio' },
    { label: 'Contexto con un proceso en ejecución', value: 'enProceso' },
    { label: 'Archivo que no pasa las verificaciones previas', value: 'rechazo' },
  ];

  /** True si algún formulario del contexto tiene un proceso en ejecución. */
  get contextoEnProceso(): boolean {
    if (this.escenarioImport === 'enProceso' || this.escenarioImport === 'rechazo') return true;
    return this.filteredFormularios
      .some(f => f.estado !== null && ESTADOS_EN_EJECUCION.includes(f.estado));
  }

  /**
   * Verificaciones previas a transmitir. Devuelve TODAS las situaciones que no
   * se cumplen —no se detiene en la primera—, para que el usuario corrija de
   * una vez. El contenido del archivo no se lee.
   */
  private verificarArchivoImport(archivo: File): string[] {
    const situaciones: string[] = [];
    const superaTamano = this.escenarioImport === 'rechazo'
      || archivo.size > this.MAX_IMPORT_MB * 1024 * 1024;
    if (superaTamano) {
      situaciones.push(TEXTO_SITUACION_IMPORT.tamano);
    }
    if (this.contextoEnProceso) {
      situaciones.push(TEXTO_SITUACION_IMPORT.enProceso);
    }
    return situaciones;
  }

  /**
   * Formularios del CONTEXTO seleccionado (entidad · año · periodo) que ya
   * cuentan con información registrada. Es lo que el sistema consulta antes de
   * transmitir: la relación es de los formularios con información en el
   * contexto, no de los que trae el archivo — el archivo no se lee. Si hay al
   * menos uno, se presenta la advertencia de reemplazo.
   *
   * Enviada la categoría la lista queda vacía: el envío cierra el proceso y no
   * deja información local que reemplazar. El reenvío, entonces, no reimporta
   * nada — arranca una importación limpia, sin aviso de reemplazo.
   *
   * Ojo con el alcance: importación y validación local son del contexto, no de
   * la categoría. La categoría sólo entra en la validación central y el envío.
   */
  get formulariosAReimportar(): Formulario[] {
    if (this.escenarioImport === 'limpio') return [];
    if (this.categoriaYaEnviada) return [];
    return this.filteredFormularios.filter(f => f.estado !== null);
  }

  /**
   * Comentarios ya diligenciados en los formularios que la carga reemplazaría
   * (HU-FOR-033, criterio 7). `null` si no hay ninguno: la advertencia de
   * reemplazo se presenta sin esa línea.
   */
  get comentariosEnReimportacion(): { total: number; formularios: string } | null {
    const con = this.formulariosAReimportar
      .map(f => ({ f, n: this.comentariosDiligenciados(f) }))
      .filter(x => x.n > 0);
    if (con.length === 0) return null;
    return {
      total: con.reduce((s, x) => s + x.n, 0),
      formularios: con.map(x => x.f.nombre).join(', '),
    };
  }

  /**
   * Guarda el archivo elegido, sin verificarlo todavía: extensión, tamaño y
   * proceso en ejecución se revisan juntos al pulsar Importar, para presentar
   * todas las situaciones en un solo mensaje. El input se limpia para poder
   * volver a elegir el mismo archivo tras corregirlo.
   */
  seleccionarArchivoImport(event: Event) {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = '';
    this.importFile = archivo;
    this.importFileName = archivo?.name ?? '';
  }

  hasPermission(key: string): boolean {
    return this.acciones.find(a => a.key === key)?.enabled ?? false;
  }

  executeAction(key: string) {
    const accion = this.acciones.find(a => a.key === key);
    if (!accion) return;

    // Sin permisos → advertencia
    if (!accion.enabled) {
      this.messageService.add({
        severity: 'error',
        summary: 'CHIP - Acceso Denegado',
        detail: `No tiene permisos para "${accion.label}". Contacte al administrador de seguridad.`,
        life: 5000,
      });
      return;
    }

    // Validar requiere selección
    if (key === 'validar' && this.selectedFormularios.length === 0) {
      this.messageService.add({ severity: 'warn', summary: 'Selección requerida', detail: 'Debe seleccionar al menos un formulario para validar.' });
      return;
    }

    // Toggle panel contextual
    if (['importar', 'consultarEnvios', 'validar'].includes(key)) {
      this.activePanel = this.activePanel === key ? null : key;
      return;
    }

    // Entidades Agregadas — abre modal de selección múltiple
    if (key === 'entidadesAgregadas') {
      this.abrirEntidadesModal();
      return;
    }
    if (key === 'enviarAdjunto') {
      this.abrirAdjuntoDialog();
      return;
    }
  }

  // ── Enviar adjunto (HU-FOR-019 v2) ────────────────────────────────────────
  // El adjunto es el soporte del último envío del contexto. Ciclo:
  //  • Se habilita cuando el último envío finalizó y no hay trabajo en curso.
  //  • Se puede enviar N veces: cada archivo reemplaza al anterior, con
  //    confirmación.
  //  • Aceptar la justificación de reenvío (reimportar o editar) inicia un
  //    trabajo en curso: el adjunto se bloquea y deja de mostrarse hasta que
  //    ese trabajo se envíe. Al enviarlo, el ciclo arranca de cero con el envío
  //    nuevo; el adjunto anterior no se traslada (se consulta en el histórico).
  //  • Si la categoría y el periodo no tienen adjunto habilitado, la opción no
  //    se muestra. Si lo tienen pero no se cumplen las condiciones, se muestra
  //    inactiva con el motivo en texto visible.

  /** Única extensión admitida por el adjunto. */
  private readonly EXTENSION_ADJUNTO = '.pdf';
  /** Tamaño máximo del adjunto, en MB. */
  readonly MAX_ADJUNTO_MB = 20;

  /** Nombre configurado para el adjunto de la categoría (demo). */
  private readonly NOMBRE_ADJUNTO_CATEGORIA = 'Soporte del envío de la categoría';

  /**
   * Situación de partida del adjunto (demo). Cada una deja la pantalla en un
   * estado real —listado, barra de envío y botón— y desde ahí el flujo sigue
   * con las acciones reales: si se envía la categoría, el adjunto se habilita.
   */
  demoAdjunto: 'sinEnvio' | 'sinAdjunto' | 'conAdjunto' | 'enCurso'
    | 'noHabilitado' | 'sinPermiso' | null = null;

  readonly demoAdjuntoOptions = [
    { label: 'Categoría sin enviar', value: 'sinEnvio' },
    { label: 'Categoría enviada sin adjunto', value: 'sinAdjunto' },
    { label: 'Categoría enviada con adjunto', value: 'conAdjunto' },
    { label: 'Reimportación aceptada después del envío', value: 'enCurso' },
    { label: 'Periodo sin adjunto habilitado', value: 'noHabilitado' },
    { label: 'Usuario sin permiso de adjunto', value: 'sinPermiso' },
  ];

  /**
   * Resultado simulado de la carga en el servidor. Las verificaciones de PDF
   * real, contenido ejecutable y cifrado las hace el servidor; la de tamaño se
   * repite aquí para verla sin un archivo de más de 20 MB.
   */
  demoResultadoCarga: 'exitoso' | 'lento' | 'formato' | 'tamano' | 'vacio' | 'noPermitido' | 'condiciones'
    | 'errorTecnico' | 'concurrencia' = 'exitoso';

  /**
   * Agrupado por el momento en que salta la alerta: formato y tamaño los
   * avisa el navegador al elegir el archivo (el explorador filtra .pdf, pero
   * el usuario puede cambiar el filtro a "Todos los archivos"); el resto, el
   * servidor al enviar.
   */
  readonly demoResultadoCargaOptions = [
    { label: 'Sin alertas', items: [
      { label: 'Exitoso', value: 'exitoso' },
      { label: 'Exitoso con demora (más de 2 s)', value: 'lento' },
    ] },
    { label: 'Al elegir el archivo', items: [
      { label: 'Formato distinto de PDF', value: 'formato' },
      { label: 'Supera 20 MB', value: 'tamano' },
      { label: 'Archivo vacío (0 KB)', value: 'vacio' },
    ] },
    { label: 'Al enviar', items: [
      { label: 'PDF no permitido (falso, ejecutable o cifrado)', value: 'noPermitido' },
      { label: 'Error técnico al guardar', value: 'errorTecnico' },
      { label: 'Otro usuario cargó un adjunto', value: 'concurrencia' },
      { label: 'Se inició un trabajo en curso', value: 'condiciones' },
    ] },
  ];

  /**
   * Con adjunto previo las validaciones del archivo son las mismas que sin él
   * (ya se prueban en "Categoría enviada sin adjunto"); lo único que cambia es
   * el reemplazo y el mensaje del error técnico.
   */
  private readonly demoResultadoReemplazoOptions = [
    { label: 'Al reemplazar', items: [
      { label: 'Exitoso (reemplaza el adjunto)', value: 'exitoso' },
      { label: 'Error técnico (conserva el anterior)', value: 'errorTecnico' },
    ] },
  ];

  /** Resultados que aplican al estado actual del envío. */
  get demoResultadoOpciones() {
    return this.adjuntoActual && !this.adjuntoConcurrencia
      ? this.demoResultadoReemplazoOptions
      : this.demoResultadoCargaOptions;
  }

  /**
   * Un solo mensaje para PDF falso, con contenido ejecutable o cifrado: al
   * usuario le basta saber que el archivo no se admite, y no se le detalla
   * qué control lo detectó.
   */
  private readonly MENSAJE_PDF_NO_PERMITIDO =
    'El archivo no es un PDF válido o no está permitido por políticas de seguridad. '
    + 'Verifique el documento e intente nuevamente.';

  /** El servidor avisó que otro usuario cargó un adjunto mientras tanto. */
  adjuntoConcurrencia = false;

  /** Carga en curso (capa de carga del diálogo). */
  cargandoAdjunto = false;

  /**
   * Hay trabajo en curso después de un envío: la entidad aceptó la
   * justificación de reenvío y reimportó. Lo limpia el envío siguiente.
   */
  trabajoEnCurso = false;

  /** Adjunto del último envío (null = el envío no tiene adjunto). */
  adjuntoActual: { nombre: string; fecha: Date; archivo: File | null } | null = null;

  showAdjuntoDialog = false;
  adjuntoFile: File | null = null;
  adjuntoFileName = '';
  /** Tamaño del archivo elegido, ya legible ("4,2 MB"). */
  adjuntoFileSize = '';
  /** Motivo del rechazo del archivo o de la operación. */
  adjuntoFileError = '';

  /** Por qué el resultado de la carga no aplica en el caso actual (demo). */
  get demoNotaResultadoCarga(): string {
    if (!this.tienePermisoAdjunto) return 'El usuario no tiene permiso: no hay carga que simular.';
    if (!this.adjuntoHabilitadoCategoria) return 'La categoría y el periodo no tienen adjunto habilitado: no hay carga que simular.';
    if (this.hayTrabajoEnCurso) return 'Hay trabajo en curso: envíe la categoría para habilitar la carga.';
    return 'Envíe la categoría para habilitar la carga (en la sección 2, "Flujo completo" deja todo listo).';
  }

  /** Cambio de caso en la demostración: ajusta el adjunto simulado. */
  onDemoAdjuntoChange(): void {
    const caso = this.demoAdjunto;
    this.adjuntoConfigurado = caso !== 'noHabilitado';
    this.permisoAdjunto = caso !== 'sinPermiso';
    const enviada = caso !== 'sinEnvio' && caso !== 'enCurso';
    // Sin enviar y reimportación: todo validado (2-A), listo para enviar.
    // Enviada: todo en Envío (4-S).
    this._formulariosBase = this._formulariosBase.map(f => enviada
      ? { ...f, etapa: 4 as EtapaId, estado: 'S' as EstadoId }
      : { ...f, etapa: 2 as EtapaId, estado: 'A' as EstadoId });
    this.selectedFormularios = [];
    this.respuestaCentral = 'aceptado';
    this.categoriaEnviada = enviada;
    // La reimportación con justificación aceptada abre trabajo en curso y el
    // adjunto del envío anterior deja de mostrarse.
    this.trabajoEnCurso = caso === 'enCurso';
    this.demoResultadoCarga = 'exitoso';
    this.adjuntoActual = caso === 'conAdjunto' || caso === 'sinPermiso'
      ? { nombre: this.NOMBRE_ADJUNTO_CATEGORIA, fecha: new Date(), archivo: null }
      : null;
  }

  /** La categoría y el periodo tienen el adjunto habilitado en su configuración. */
  get adjuntoHabilitadoCategoria(): boolean {
    return this.adjuntoConfigurado;
  }

  /** Configuración del periodo y permiso del rol (los fija la situación demo). */
  private adjuntoConfigurado = true;
  private permisoAdjunto = true;

  /**
   * La pantalla se alejó de la situación elegida (envió, cargó o reimportó):
   * la lista vuelve a "Selecciona un caso" para que elegir de nuevo la misma
   * situación la vuelva a aplicar.
   */
  private soltarSituacionAdjunto(): void {
    this.demoAdjunto = null;
  }

  /** El contexto tiene un envío finalizado al que asociar el adjunto. */
  /** Sólo un envío exitoso habilita el adjunto (no uno rechazado ni en proceso). */
  private get hayEnvioFinalizado(): boolean {
    return this.categoriaEnviada && this.respuestaCentral === 'aceptado';
  }

  get hayTrabajoEnCurso(): boolean {
    return this.trabajoEnCurso;
  }

  /** El rol del usuario tiene el permiso de enviar (y consultar) el adjunto. */
  get tienePermisoAdjunto(): boolean {
    return this.permisoAdjunto;
  }

  /**
   * El envío quedó cerrado (4-S) y no hay trabajo en curso. En CHIP 2.0 un
   * envío finalizado es definitivo: la barra dice "enviada", no "aceptada".
   * Los resultados "en proceso" y "rechazado" de la demo son del modelo
   * anterior y conservan su presentación.
   */
  get envioCerrado(): boolean {
    return !this.hayTrabajoEnCurso && this.hayEnvioFinalizado;
  }

  get puedeEnviarAdjunto(): boolean {
    return this.tienePermisoAdjunto && this.adjuntoHabilitadoCategoria
      && this.hayEnvioFinalizado && !this.hayTrabajoEnCurso;
  }

  /** Motivo visible cuando la opción está inactiva (null si está activa). */
  get motivoAdjuntoInactivo(): string | null {
    if (this.puedeEnviarAdjunto || !this.adjuntoHabilitadoCategoria || !this.tienePermisoAdjunto) return null;
    if (this.hayTrabajoEnCurso) return 'Se habilita cuando se envíe el trabajo en curso.';
    return 'Se habilita al enviar la categoría.';
  }

  abrirAdjuntoDialog() {
    if (!this.puedeEnviarAdjunto) return;
    this.resetAdjuntoDialog();
    this.adjuntoConcurrencia = false;
    this.showAdjuntoDialog = true;
    if (this.demoSimulaArchivo) this.procesarArchivoAdjunto(this.archivoDemoAdjunto());
  }

  /**
   * Demostración: con un resultado distinto de "Exitoso" el diálogo se abre
   * con un archivo simulado ya elegido, para ver la alerta sin buscar un
   * archivo real. Las alertas de elección salen de inmediato; las del
   * servidor, al enviar. "Exitoso" conserva el selector real.
   */
  private get demoSimulaArchivo(): boolean {
    return this.demoResultadoCarga !== 'exitoso';
  }

  /** Cambio del resultado simulado: abre el diálogo para verlo de una vez. */
  onDemoResultadoChange(): void {
    if (this.demoSimulaArchivo && this.puedeEnviarAdjunto && !this.showAdjuntoDialog) this.abrirAdjuntoDialog();
  }

  /** PDF simulado de 2 MB (el contenido no importa en la demostración). */
  private archivoDemoAdjunto(): File {
    return new File([new Uint8Array(2 * 1024 * 1024)], 'soporte-envio.pdf', { type: 'application/pdf' });
  }

  /**
   * Escape del diálogo de adjunto. El diálogo no usa closeOnEscape porque
   * PrimeNG fija ese comportamiento al abrirse y no lo cambia cuando arranca
   * la carga: durante la carga Escape no debe cerrar.
   */
  @HostListener('document:keydown.escape')
  onEscapeAdjunto() {
    if (this.showAdjuntoDialog) this.cerrarAdjuntoDialog();
  }

  cerrarAdjuntoDialog() {
    if (this.cargandoAdjunto) return;
    this.showAdjuntoDialog = false;
    this.resetAdjuntoDialog();
  }

  private resetAdjuntoDialog() {
    this.adjuntoFile = null;
    this.adjuntoFileName = '';
    this.adjuntoFileSize = '';
    this.adjuntoFileError = '';
  }

  /**
   * Verifica extensión y tamaño al elegir el archivo, no al enviar: el error se
   * ve donde se cometió y el input se limpia para poder reintentar con el mismo
   * archivo. Que sea un PDF real, sin contenido ejecutable ni contraseña, lo
   * verifica el servidor al recibirlo.
   */
  seleccionarArchivoAdjunto(event: Event) {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;
    if (!this.procesarArchivoAdjunto(archivo)) input.value = '';
  }

  /** Aplica las verificaciones al archivo elegido; false si lo rechaza. */
  private procesarArchivoAdjunto(archivo: File): boolean {
    this.resetAdjuntoDialog();

    // Demostración: simula el archivo inválido sin tener que buscar uno real.
    const base = archivo.name.replace(/\.[^.]+$/, '');
    const nombre = this.demoResultadoCarga === 'formato' ? `${base}.docx` : archivo.name;
    const mb = this.demoResultadoCarga === 'tamano' ? 24.6 : archivo.size / (1024 * 1024);

    if (!nombre.toLowerCase().endsWith(this.EXTENSION_ADJUNTO)) {
      this.adjuntoFileError =
        `"${nombre}" no es un archivo PDF. El adjunto solo admite documentos .pdf.`;
      return false;
    }

    if (archivo.size === 0 || this.demoResultadoCarga === 'vacio') {
      this.adjuntoFileError =
        `"${archivo.name}" está vacío (0 KB). Seleccione un documento PDF con contenido.`;
      return false;
    }

    if (mb > this.MAX_ADJUNTO_MB) {
      this.adjuntoFileError =
        `"${archivo.name}" pesa ${this.formatearMb(mb)} y el máximo permitido es `
        + `${this.MAX_ADJUNTO_MB} MB. Reduzca el tamaño del documento e intente nuevamente.`;
      return false;
    }

    this.adjuntoFile = archivo;
    this.adjuntoFileName = archivo.name;
    this.adjuntoFileSize = this.formatearMb(mb);
    return true;
  }

  /** Tamaño en MB con un decimal y coma decimal (es-CO). */
  private formatearMb(mb: number): string {
    return `${mb.toFixed(1).replace('.', ',')} MB`;
  }

  /**
   * Envía el adjunto. Si el envío ya tiene uno, el diálogo lo avisa antes y
   * enviar es reemplazar: no hay un paso de confirmación aparte.
   */
  confirmarAdjunto() {
    if (!this.adjuntoFileName || this.cargandoAdjunto || !this.puedeEnviarAdjunto) return;
    switch (this.demoResultadoCarga) {
      case 'noPermitido':
        this.adjuntoFileError = this.MENSAJE_PDF_NO_PERMITIDO;
        return;
      case 'condiciones':
        // Al guardar se verifican de nuevo las condiciones: mientras el
        // usuario cargaba, la entidad aceptó la justificación de reenvío.
        this.trabajoEnCurso = true;
        this.adjuntoActual = null;
        this.adjuntoFileError = 'No se guardó el adjunto: se inició un trabajo en curso para esta categoría. '
          + 'El adjunto se habilita cuando se envíe el trabajo en curso.';
        return;
      case 'errorTecnico':
        this.adjuntoFileError = this.adjuntoActual
          ? 'No se pudo guardar el adjunto por un error técnico. El adjunto anterior se conserva. Intente nuevamente.'
          : 'No se pudo guardar el adjunto por un error técnico. Intente nuevamente.';
        return;
      case 'concurrencia':
        // Otro usuario cargó un adjunto mientras éste elegía el suyo: no se
        // guarda todavía; el diálogo muestra el aviso de reemplazo con el
        // adjunto nuevo y el usuario decide si envía.
        if (!this.adjuntoConcurrencia) {
          this.adjuntoConcurrencia = true;
          this.adjuntoActual = { nombre: this.NOMBRE_ADJUNTO_CATEGORIA, fecha: new Date(), archivo: null };
          return;
        }
        break;
      case 'lento':
        this.cargandoAdjunto = true;
        setTimeout(() => {
          this.cargandoAdjunto = false;
          this.guardarAdjunto();
        }, 3000);
        return;
    }
    this.guardarAdjunto();
  }

  private guardarAdjunto() {
    const reemplazo = !!this.adjuntoActual;
    this.soltarSituacionAdjunto();
    // Con adjunto la lista sólo ofrece Exitoso y Error técnico: se vuelve a
    // Exitoso para no dejar seleccionado un resultado que ya no está.
    this.demoResultadoCarga = 'exitoso';
    this.adjuntoConcurrencia = false;
    this.adjuntoActual = {
      nombre: this.NOMBRE_ADJUNTO_CATEGORIA,
      fecha: new Date(),
      archivo: this.adjuntoFile,
    };
    this.cerrarAdjuntoDialog();
    this.messageService.add({
      severity: 'success',
      summary: reemplazo ? 'Adjunto actualizado' : 'Adjunto recibido',
      detail: 'Se envió la confirmación de recepción a su correo.',
      life: 5000,
    });
  }

  // ── Correos simulados (sólo demostración) ─────────────────────────────────
  // Vista previa de los correos del envío y del adjunto con los datos del
  // contexto. Las plantillas son las de la pantalla Correos.

  private readonly sanitizer = inject(DomSanitizer);

  showCorreoDialog = false;
  correoTitulo = '';
  correoHtml: SafeHtml | null = null;

  async verCorreoDemo(tipo: 'envio' | 'adjunto') {
    const archivo = tipo === 'envio'
      ? 'assets/correos/envio-finalizado-adjunto.html'
      : 'assets/correos/adjunto-recibido.html';
    let html: string;
    try {
      html = await (await fetch(archivo)).text();
    } catch {
      this.messageService.add({ severity: 'error', summary: 'Correo', detail: 'No se pudo cargar la plantilla.', life: 4000 });
      return;
    }
    // Secciones: la del adjunto sólo si la categoría lo admite; la de
    // formularios se repite por cada formulario del listado.
    html = html.replace(/\{\{#adjunto_habilitado\}\}([\s\S]*?)\{\{\/adjunto_habilitado\}\}/g,
      (_m, cuerpo: string) => this.adjuntoHabilitadoCategoria ? cuerpo : '');
    html = html.replace(/\{\{#formularios_exitosos\}\}([\s\S]*?)\{\{\/formularios_exitosos\}\}/g,
      (_m, cuerpo: string) => this.filteredFormularios
        .map(f => cuerpo.replace(/\{\{nombre\}\}/g, f.nombre)).join(''));
    const fecha = (this.adjuntoActual?.fecha ?? new Date()).toLocaleString('es-CO');
    const valores: Record<string, string> = {
      nombre_usuario: this.sesion.usuario()?.nombreCompleto ?? 'Usuario de la entidad',
      entidad: this.entidadLabel,
      categoria: this.categoriaLabel,
      periodo: `${this.periodoLabel} ${this.selectedAnio}`.trim(),
      numero_envio: 'ENV-2026-000123',
      fecha_hora: fecha,
      total_formularios: String(this.filteredFormularios.length),
      nombre_adjunto: this.NOMBRE_ADJUNTO_CATEGORIA,
      url_envio: '#',
    };
    html = html.replace(/\{\{(\w+)\}\}/g, (m, clave: string) => valores[clave] ?? m);
    this.correoTitulo = tipo === 'envio' ? 'Correo: categoría enviada' : 'Correo: adjunto recibido';
    // Plantilla propia del proyecto, rellenada con datos de la demostración.
    this.correoHtml = this.sanitizer.bypassSecurityTrustHtml(html);
    this.showCorreoDialog = true;
  }

  /** Abre el adjunto en el visor de PDF nativo del navegador. */
  verAdjunto() {
    const archivo = this.adjuntoActual?.archivo;
    if (!archivo) {
      // Adjunto simulado: no hay archivo real que abrir en la demostración.
      this.messageService.add({
        severity: 'info',
        summary: 'Ver adjunto',
        detail: 'En el sistema el archivo se abre en el visor de PDF del navegador.',
        life: 4000,
      });
      return;
    }
    const url = URL.createObjectURL(archivo);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /**
   * Envío final de la categoría — solo habilitado cuando todos los
   * formularios del listado están validados localmente. Reflejo del
   * flujo descrito por CRIS: validación local → envío central.
   */
  get todosValidados(): boolean {
    const lista = this.filteredFormularios;
    return lista.length > 0 && lista.every(f => this.esValidadoLocal(f));
  }

  /**
   * Listo para enviar: Aceptado (A) en Validación local (2) o en Validación
   * central (3). El 3·A es el que cierra un proceso de Requiere comentario de
   * la validación central al diligenciar el último comentario (HU-FOR-033,
   * criterio 1): se envía sin volver a validar.
   */
  private esValidadoLocal(form: Formulario): boolean {
    return (form.etapa === 2 || form.etapa === 3) && form.estado === 'A';
  }

  /**
   * Estado general de la categoría para la barra de envío. Resume el par
   * etapa/estado de todos los formularios con un orden de prioridad (gana el
   * primero que aplique). Es de la HU del envío, no de HU-FOR-019: aquí sólo
   * se anticipa en el design. El adjunto no se menciona; su indicador es la
   * línea de la categoría enviada.
   */
  get estadoCategoria(): { clase: string; icon: string; titulo: string; detalle: string } {
    const lista = this.filteredFormularios;
    const hay = (pred: (f: Formulario) => boolean) => lista.some(pred);
    if (this.envioCerrado) {
      return { clase: 'form-send-bar--aceptado', icon: 'pi-check-circle',
        titulo: 'Categoría enviada', detalle: 'El envío finalizó.' };
    }
    if (hay(f => f.estado !== null && ESTADOS_EN_EJECUCION.includes(f.estado))) {
      return { clase: 'form-send-bar--proceso', icon: 'pi-hourglass',
        titulo: 'Categoría en proceso', detalle: 'Hay formularios en importación o validación.' };
    }
    if (hay(f => f.estado === 'E')) {
      return { clase: 'form-send-bar--rechazado', icon: 'pi-times-circle',
        titulo: 'Categoría con error técnico', detalle: 'Revise en el listado los formularios con error técnico.' };
    }
    if (hay(f => f.estado === 'D')) {
      return { clase: 'form-send-bar--rechazado', icon: 'pi-times-circle',
        titulo: hay(f => f.estado === 'D' && f.etapa === 3) ? 'Envío con deficiencias' : 'Categoría con deficiencias',
        detalle: 'Revise en el listado los formularios con deficiencia.' };
    }
    if (hay(f => f.estado === 'M')) {
      return { clase: 'form-send-bar--aviso', icon: 'pi-comment',
        titulo: 'Envío con comentarios pendientes', detalle: 'Diligencie los comentarios requeridos en el listado.' };
    }
    if (!this.todosValidados) {
      return { clase: '', icon: 'pi-info-circle',
        titulo: 'Categoría con formularios sin validar', detalle: 'Valide los formularios pendientes antes de enviar.' };
    }
    if (this.faltanEntidadesAgregadas) {
      return { clase: 'form-send-bar--aviso', icon: 'pi-exclamation-triangle',
        titulo: 'Falta seleccionar entidades agregadas', detalle: 'Esta categoría exige al menos una entidad para enviarse.' };
    }
    return { clase: 'form-send-bar--ready', icon: 'pi-send',
      titulo: 'Categoría lista para enviar', detalle: 'Al enviar se ejecutan las validaciones centrales.' };
  }

  /** Enviado a validación central: etapa Envío (4) + estado Enviado (S). */
  private esEnviado(form: Formulario): boolean {
    return form.etapa === 4 && form.estado === 'S';
  }

  /** Etiqueta legible del periodo seleccionado (para el contexto de la pantalla). */
  get periodoLabel(): string {
    return this.periodoOptions.find(o => o.value === this.selectedPeriodo)?.label ?? '';
  }

  /** Diálogo de confirmación "entidad agregadora sin entidades" (Alerta 2). */
  showAgregadoraDialog = false;

  /**
   * Forzar el modo de entidades agregadas (SÓLO demostración). En producción no
   * existe: el modo lo trae la categoría. Aquí evita tener que cambiar de
   * categoría —y con ella todo el contexto— para ver los tres caminos del
   * envío. 'auto' devuelve el mando a la categoría.
   */
  demoModoEntidades: ModoEntidades | 'auto' = 'auto';

  readonly modoEntidadesOptions = [
    { label: 'Según la categoría seleccionada', value: 'auto' },
    { label: 'No gestiona entidades agregadas · envía directo', value: 'noAplica' },
    { label: 'Exige al menos una entidad · bloquea el envío', value: 'obligatoria' },
    { label: 'Entidad agregadora · confirma responsabilidad', value: 'agregadora' },
  ];

  /** Modo de entidades agregadas de la categoría seleccionada (default noAplica). */
  get modoEntidades(): ModoEntidades {
    if (this.demoModoEntidades !== 'auto') return this.demoModoEntidades;
    return this.categoriaOptions.find(o => o.value === this.selectedCategoria)?.modoEntidades
      ?? 'noAplica';
  }

  /** True cuando la categoría gestiona entidades agregadas (habilita el botón). */
  get entidadesAgregadasHabilitado(): boolean {
    return this.modoEntidades !== 'noAplica';
  }

  /** True si la categoría seleccionada corresponde a una entidad agregadora. */
  get categoriaEsAgregadora(): boolean {
    return this.modoEntidades === 'agregadora';
  }

  /** Etiqueta legible de la categoría seleccionada (para mensajes/diálogos). */
  get categoriaLabel(): string {
    return this.categoriaOptions.find(o => o.value === this.selectedCategoria)?.label
      ?? 'la categoría';
  }

  /**
   * True cuando la categoría exige entidades agregadas y todavía no hay
   * ninguna. Es una condición previa al envío, no el resultado de una acción:
   * por eso se muestra fija en la barra de envío —con el botón que la resuelve—
   * y no en un toast que el usuario puede perderse.
   */
  get faltanEntidadesAgregadas(): boolean {
    return this.entidadesAgregadasHabilitado
      && !this.categoriaEsAgregadora
      && this.selectedEntidades.length === 0;
  }

  enviarCategoria() {
    // Guarda defensiva, sin aviso: el botón está deshabilitado en este caso y
    // la barra de envío ya dice qué falta. Un toast aquí no lo vería nadie.
    if (!this.todosValidados) return;

    // La categoría gestiona entidades agregadas y no hay ninguna configurada →
    // dos escenarios según el modo. Las categorías 'noAplica' se saltan esta
    // validación y envían directo.
    if (this.entidadesAgregadasHabilitado && this.selectedEntidades.length === 0) {
      if (this.categoriaEsAgregadora) {
        // Alerta 2: entidad agregadora — confirma asunción de responsabilidad.
        this.showAgregadoraDialog = true;
      }
      // Modo 'obligatoria': el bloqueo ya está visible en la barra de envío,
      // con su botón, y "Enviar Categoría" está deshabilitado. Repetirlo en un
      // toast sería avisar de algo que el usuario ya tiene delante.
      return;
    }

    this.procederEnvioCategoria();
  }

  /** Confirmación del diálogo de entidad agregadora (Alerta 2). */
  confirmarEnvioAgregadora() {
    this.showAgregadoraDialog = false;
    this.procederEnvioCategoria();
  }

  /** Cancela el diálogo de entidad agregadora sin enviar. */
  cancelarEnvioAgregadora() {
    this.showAgregadoraDialog = false;
  }

  /** Envío efectivo de la categoría — aplica el resultado simulado (switch demo). */
  private procederEnvioCategoria() {
    this.soltarSituacionAdjunto();
    this.categoriaEnviada = true;
    // Envío nuevo: arranca el ciclo del adjunto, sin el adjunto anterior.
    this.trabajoEnCurso = false;
    this.adjuntoActual = null;

    if (this.respuestaCentral === 'rechazado') {
      // Rechazo por deficiencia: UN formulario vuelve con etapa Validación
      // central (3) y estado Deficiencia (D); los demás quedan como estaban,
      // para poder reenviar tras corregirlo. El motivo se consulta en ese
      // formulario desde el listado (Sección 2 → "Ver motivo").
      let marcado = false;
      this._formulariosBase = this._formulariosBase.map(f => {
        if (!marcado) {
          marcado = true;
          return { ...f, etapa: 3 as EtapaId, estado: 'D' as EstadoId };
        }
        return f;
      });
      this.messageService.add({
        severity: 'error',
        summary: 'Envío rechazado por deficiencia',
        detail: 'Revise los formularios rechazados en el listado y corrija el motivo.',
        life: 6000,
      });
      return;
    }

    // Aceptado: todos pasan a Envío (4) / Enviado (S). En proceso: quedan en
    // Validación central (3) / En validación (V) hasta que llegue el resultado.
    const enProceso = this.respuestaCentral === 'enProceso';
    this._formulariosBase = this._formulariosBase.map(f => ({
      ...f,
      etapa: (enProceso ? 3 : 4) as EtapaId,
      estado: (enProceso ? 'V' : 'S') as EstadoId,
    }));
    this.messageService.add({
      severity: this.respuestaCentral === 'aceptado' ? 'success' : 'info',
      summary: 'Categoría enviada',
      detail: this.respuestaCentral === 'aceptado'
        ? 'El envío finalizó.'
        : 'La categoría fue enviada y está en validación central. Recibirá el resultado en Consultar envíos.',
      life: 5000,
    });
  }

  closePanel() {
    this.activePanel = null;
  }

  /**
   * Botón "Importar" / "Continuar". Avanza el flujo en el orden acordado, y
   * todo ocurre ANTES de transmitir el archivo:
   *   1. verificaciones previas (extensión, tamaño, proceso en ejecución)
   *   2. advertencia de reemplazo, si el contexto tiene información registrada
   *   3. motivo y justificación, si la categoría ya fue enviada
   *   4. transmisión y creación del proceso
   */
  confirmImport() {
    if (this.importPaso === 'iniciado' || !this.importFile) return;

    if (this.importPaso === 'seleccion') {
      this.situacionesImport = this.verificarArchivoImport(this.importFile);
      if (this.situacionesImport.length > 0) {
        this.importPaso = 'rechazado';
        return;
      }
    }

    // El paso en el que se pulsó el botón es el que queda confirmado.
    if (this.importPaso === 'confirmacion') this.reemplazoConfirmado = true;
    if (this.importPaso === 'justificacion') {
      if (!this.validarJustificacionReenvio()) return;
      this.reenvioJustificado = true;
    }

    if (!this.reemplazoConfirmado && this.formulariosAReimportar.length > 0) {
      this.importPaso = 'confirmacion';
      return;
    }
    if (this.categoriaYaEnviada && !this.reenvioJustificado) {
      this.importPaso = 'justificacion';
      return;
    }
    this.iniciarProcesoImportacion();
  }

  /**
   * Motivo y justificación son obligatorios los dos. El tope de caracteres lo
   * impone además el maxlength del textarea: esto es el cinturón por si el
   * valor llegara por otra vía.
   */
  private validarJustificacionReenvio(): boolean {
    this.reenvioMotivoError = '';
    this.reenvioJustificacionError = '';

    if (!this.reenvioMotivo) {
      this.reenvioMotivoError = 'Seleccione el motivo del reenvío.';
    }
    const detalle = this.reenvioJustificacion.trim();
    if (!detalle) {
      this.reenvioJustificacionError = 'Describa la justificación del reenvío.';
    } else if (detalle.length > this.REENVIO_JUSTIFICACION_MAX) {
      this.reenvioJustificacionError =
        `La justificación no puede superar los ${this.REENVIO_JUSTIFICACION_MAX} caracteres.`;
    }

    const valido = !this.reenvioMotivoError && !this.reenvioJustificacionError;
    if (!valido) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Justificación incompleta',
        detail: 'Diligencie el motivo y la justificación del reenvío para continuar.',
        life: 4500,
      });
    }
    return valido;
  }

  /** "Cancelar" en la justificación: vuelve a la selección de archivo sin
      transmitir nada. Lo diligenciado y la confirmación del reemplazo se
      descartan: acompañan a la carga que se vaya a transmitir. */
  cancelarReenvio() {
    this.reenvioMotivo = null;
    this.reenvioJustificacion = '';
    this.reenvioMotivoError = '';
    this.reenvioJustificacionError = '';
    this.reemplazoConfirmado = false;
    this.importPaso = 'seleccion';
  }

  /**
   * "Cancelar" en la advertencia de reemplazo: el archivo no se transmite y no
   * queda registro de la operación. Vuelve a la selección.
   */
  cancelarReimportacion() {
    this.reemplazoConfirmado = false;
    this.importPaso = 'seleccion';
  }

  /**
   * "Cargar otro archivo" tras un rechazo. El archivo anterior se descarta: hay
   * que corregirlo y volver a elegirlo. No se transmite nada hasta que la
   * totalidad de las situaciones esté corregida.
   */
  volverACargarArchivo() {
    this.importFile = null;
    this.importFileName = '';
    this.situacionesImport = [];
    this.importPaso = 'seleccion';
  }

  /**
   * Arranca el proceso. No se cierra el diálogo — se reemplaza su cuerpo por la
   * alerta, porque el usuario tiene que enterarse de que el proceso ya arrancó
   * y de que el resultado NO llega a esta pantalla sino a su correo.
   */
  private iniciarProcesoImportacion() {
    this.soltarSituacionAdjunto();
    // Reimportar después de un envío (con la justificación aceptada) abre un
    // trabajo en curso: el adjunto queda bloqueado hasta enviarlo.
    if (this.reenvioJustificado) {
      this.trabajoEnCurso = true;
      this.adjuntoActual = null;
    }
    // Todo el contexto vuelve a la etapa Importación y arranca en Importando
    // (G), sea una carga limpia o una reimportación: el catálogo ya no
    // distingue la reimportación con un estado propio.
    this._formulariosBase = this._formulariosBase.map(f => ({
      ...f,
      etapa: 1 as EtapaId,
      estado: 'G' as EstadoId,
    }));
    this.selectedFormularios = [];
    this.categoriaEnviada = false;
    this.programarAvanceProceso();

    this.importPaso = 'iniciado';
    this.activePanel = null;
    this.messageService.add({
      severity: 'info',
      summary: 'Carga recibida',
      detail: `"${this.importFileName}" fue recibido y será procesado. El resultado llegará a ${this.correoUsuario}.`,
      life: 6000,
    });
  }

  // ── Avance del proceso de importación (simulación de demostración) ────────
  // En producción el proceso corre en el servidor y el resultado llega por
  // correo; aquí se anima la secuencia real de estados para que la pantalla
  // muestre por dónde va cada formulario:
  //   Importando → En espera → Validando → Aceptado/Deficiencia
  // Todo ocurre dentro de la etapa 1 (Importación), sea carga limpia o
  // reimportación.

  /** Duración de cada paso de la secuencia, en ms. */
  private readonly PASO_PROCESO_MS = 2200;

  /** Temporizadores en curso: se cancelan al reimportar, al filtrar y al destruir. */
  private timersProceso: number[] = [];

  /**
   * Con qué cierra el archivo demo cada formulario (id → tipo de error). Los
   * que no aparecen aquí terminan Aceptados. Se deja uno de cada familia para
   * poder comparar los dos juegos de códigos en el control de envío.
   */
  private readonly RESULTADO_IMPORTACION: Readonly<Record<number, TipoDeficiencia>> = {
    2: 'estructura',   // Balance General
    3: 'completitud',  // Estado de Resultados
  };

  /** Encadena los pasos restantes de la secuencia a partir del estado inicial. */
  private programarAvanceProceso(): void {
    this.cancelarAvanceProceso();
    const pasos: Array<() => void> = [];
    pasos.push(() => this.aplicarEstadoATodos('W'));
    pasos.push(() => this.aplicarEstadoATodos('V'));
    pasos.push(() => this.aplicarResultadoImportacion());

    pasos.forEach((paso, i) => {
      this.timersProceso.push(
        window.setTimeout(paso, this.PASO_PROCESO_MS * (i + 1)),
      );
    });
  }

  private cancelarAvanceProceso(): void {
    this.timersProceso.forEach(id => window.clearTimeout(id));
    this.timersProceso = [];
  }

  /** Mueve todo el contexto al mismo estado dentro de la etapa Importación. */
  private aplicarEstadoATodos(estado: EstadoId): void {
    this._formulariosBase = this._formulariosBase.map(f => ({
      ...f, etapa: 1 as EtapaId, estado,
    }));
  }

  /**
   * Cierra el proceso: reparte Aceptado / Deficiencia y deja registrado con qué
   * familia de códigos falló cada formulario. Las deficiencias cacheadas se
   * descartan: son de un proceso que ya no es el último.
   */
  private aplicarResultadoImportacion(): void {
    let conDeficiencia = 0;
    this._formulariosBase = this._formulariosBase.map(f => {
      const tipo = this.RESULTADO_IMPORTACION[f.id];
      this.deficienciasPorFormulario.delete(f.id);
      if (tipo) {
        this.tipoDeficienciaPorFormulario.set(f.id, tipo);
        conDeficiencia++;
        return { ...f, etapa: 1 as EtapaId, estado: 'D' as EstadoId };
      }
      this.tipoDeficienciaPorFormulario.delete(f.id);
      return { ...f, etapa: 1 as EtapaId, estado: 'A' as EstadoId };
    });
    // Si el control de envío está abierto, que muestre ya el proceso nuevo.
    this.refrescarDeficienciasVisibles();

    const aceptados = this._formulariosBase.length - conDeficiencia;
    this.messageService.add({
      severity: conDeficiencia ? 'warn' : 'success',
      summary: 'Proceso de importación finalizado',
      detail: `${aceptados} formulario(s) aceptados y ${conDeficiencia} con deficiencias. `
        + 'Abra el estado "Deficiencia" para ver los mensajes del proceso.',
      life: 7000,
    });
  }

  /** Formato elegido en el botón estándar de exportación (HU-FOR-034). */
  confirmExport(formato: DownloadFormatId) {
    void this.exportarFormularios([...this.selectedFormularios], formato);
  }

  /**
   * HU-FOR-033, criterio 5: en Requiere comentario no se ejecuta una
   * validación nueva. Si algún formulario de la lista tiene comentarios
   * pendientes, se informa cuántos y en cuáles, y devuelve true (bloqueada).
   * Se consulta la versión vigente de cada formulario: la de la selección
   * puede ser anterior a que cerrara su proceso.
   */
  private validacionBloqueada(forms: Formulario[]): boolean {
    const vigentes = forms.map(s => this._formulariosBase.find(f => f.id === s.id) ?? s);
    const conPendientes = vigentes
      .map(f => ({ f, n: this.comentariosPendientes(f) }))
      .filter(x => x.n > 0);
    if (conPendientes.length === 0) return false;

    const total = conPendientes.reduce((s, x) => s + x.n, 0);
    const detalle = conPendientes.map(x => `${x.f.nombre} (${x.n})`).join(', ');
    this.messageService.add({
      severity: 'warn',
      summary: 'La validación no se ejecutó',
      detail: `${total} ${total === 1 ? 'comentario pendiente' : 'comentarios pendientes'}: ${detalle}. `
        + 'Diligéncielos en Historial proceso.',
      life: 7000,
    });
    return true;
  }

  confirmValidation() {
    if (this.validacionBloqueada(this.selectedFormularios)) return;
    const count = this.selectedFormularios.length;
    // Los seleccionados avanzan a etapa Validación local (2) / estado Aceptado (A).
    // Incluye los que están "Sin registro": si la categoría no exige archivo,
    // se validan igual y la entidad los presenta vacíos.
    const seleccionadosIds = new Set(this.selectedFormularios.map(f => f.id));
    this._formulariosBase = this._formulariosBase.map(f => {
      if (!seleccionadosIds.has(f.id)) return f;
      const validado = { ...f, etapa: 2 as EtapaId, estado: 'A' as EstadoId };
      // Cada validación genera un proceso nuevo (criterio 6). Uno sin registro
      // no tiene expediente previo: su primer proceso es éste.
      this.registrarProceso(validado, 2, 'A');
      return validado;
    });
    this.selectedFormularios = [];
    this.activePanel = null;
    // Al re-validar tras un rechazo, el resultado del envío anterior deja de aplicar.
    this.categoriaEnviada = false;

    // Mensaje contextual: si todos quedaron validados, el botón "Siguiente"
    // se habilita y se invita a continuar al paso Envíos.
    if (this.todosValidados) {
      this.messageService.add({
        severity: 'success',
        summary: 'Todos los formularios validados',
        detail: `${count} formulario(s) pasaron a Validación local · Aceptado. Puede continuar al paso Envíos.`,
        life: 5000,
      });
    } else {
      const pendientes = this.filteredFormularios.filter(f => !this.esValidadoLocal(f)).length;
      this.messageService.add({
        severity: 'success',
        summary: 'Validación exitosa',
        detail: `${count} formulario(s) validado(s). Quedan ${pendientes} pendiente(s) por validar antes de avanzar a Envíos.`,
        life: 4500,
      });
    }
  }

  /** Validar: toda la selección debe admitir la acción en su estado actual. */
  get canValidate(): boolean {
    return this.hasPermission('validar')
      && this.selectedFormularios.length > 0
      && this.selectedFormularios.every(f => this.admite(f, 'validar'));
  }

  /**
   * Plantillas de formularios — el listado real se genera dinámicamente en
   * `filteredFormularios` según los filtros aplicados. Esto evita que el demo
   * salga vacío para combinaciones que no estén "cableadas" en el mock.
   */
  private readonly plantillasFormulario: Array<{
    nombre: string;
    etapa: EtapaId;
    estado: EstadoId | null;
    /**
     * Con qué familia de códigos cerró su importación. Sólo para el formulario
     * que arranca con deficiencias de importación: sin esto habría que simular
     * una importación para poder ver los códigos EST-/COMP- en el control de
     * envío, y el demo empezaría sin un ejemplo de esa etapa.
     */
    deficienciaImportacion?: TipoDeficiencia;
  }> = [
    // El orden sigue el ciclo de vida, para que el listado del demo muestre de
    // arriba a abajo todos los casos que la columna Estado sabe representar.
    //
    // Sin registro: está en la etapa 1 pero todavía no se ha importado. Puede
    // validarse igual si la categoría no exige archivo (se presenta vacío).
    { nombre: 'Notas a los Estados Financieros', etapa: 1, estado: null },
    // Importados sin validar: la importación quedó Aceptada, falta validar local.
    { nombre: 'Balance General', etapa: 1, estado: 'A' },
    { nombre: 'Estado de Resultados', etapa: 1, estado: 'A' },
    { nombre: 'Flujo de Efectivo', etapa: 1, estado: 'A' },
    // La importación cerró con deficiencias: el archivo no cumple el protocolo
    // y hay que corregirlo y volver a importar. No se justifica ni se envía.
    { nombre: 'Situación Financiera y Económica', etapa: 1, estado: 'D',
      deficienciaImportacion: 'estructura' },
    // Ya validado localmente.
    { nombre: 'Estado de Cambios en el Patrimonio', etapa: 2, estado: 'A' },
    // Devuelto por la validación central con deficiencias permisibles: no hay
    // nada que corregir en el archivo, hay que justificar cada hallazgo. Por eso
    // queda en Requiere comentario (M) y no en Deficiencia (D) — su último
    // proceso (4823) es justamente el que exige comentario.
    { nombre: 'Información Complementaria', etapa: 3, estado: 'M' },
  ];

  searchFormulario = '';

  // ── Filtros ──
  get canApplyFilters(): boolean {
    return !!this.filterEntidad && !this.entidadInactiva
      && !!this.selectedCategoria && !!this.selectedAnio && !!this.selectedPeriodo;
  }

  /**
   * Listado filtrado — backing field cacheado para evitar recomputar y
   * recrear arrays en cada ciclo de Angular (eso colgaba la UI al
   * cambiar filtros, porque cada CD veía un array "nuevo").
   */
  private _formulariosBase: Formulario[] = [];
  get filteredFormularios(): Formulario[] {
    if (!this.filtersApplied) return [];
    const q = this.searchFormulario.trim().toLowerCase();
    if (!q) return this._formulariosBase;
    return this._formulariosBase.filter(
      f => f.nombre.toLowerCase().includes(q) || f.codigo.toLowerCase().includes(q),
    );
  }

  /** Recalcula el listado base a partir de los filtros aplicados. */
  private recomputarFormulariosBase() {
    // Contexto nuevo: se abandona el proceso en curso y su expediente.
    this.cancelarAvanceProceso();
    this.deficienciasPorFormulario.clear();
    this.tipoDeficienciaPorFormulario.clear();
    this.procesosNuevos.clear();
    const periodoLabel = this.selectedPeriodo || 'T1';
    const anioNum = this.selectedAnio ? +this.selectedAnio : 2024;
    const catCode = this.selectedCategoria || 'ICP';

    this._formulariosBase = this.plantillasFormulario.map((plantilla, idx) => ({
      id: idx + 1,
      codigo: `CGN-${catCode}-${String(idx + 1).padStart(2, '0')}`,
      nombre: plantilla.nombre,
      tipo: 'Formulario',
      categoria: catCode,
      periodo: periodoLabel,
      anio: anioNum,
      etapa: plantilla.etapa,
      estado: plantilla.estado,
      ultimaModificacion: `0${(idx % 9) + 1}/${(idx % 12) + 1}/${anioNum}`,
    }));

    // Los formularios que arrancan con la importación fallida registran su
    // familia de códigos, igual que lo haría el resultado de una importación.
    this.plantillasFormulario.forEach((plantilla, idx) => {
      if (plantilla.deficienciaImportacion) {
        this.tipoDeficienciaPorFormulario.set(idx + 1, plantilla.deficienciaImportacion);
      }
    });

    // Contexto nuevo: aún no se ha enviado.
    this.categoriaEnviada = false;
  }

  applyFilters() {
    if (!this.canApplyFilters) {
      this.messageService.add({ severity: 'warn', summary: 'Filtros requeridos', detail: 'Debe seleccionar Entidad, Categoría, Año y Periodo.' });
      return;
    }
    this.filtersApplied = true;
    // Al aplicar, el acordeón de filtros se colapsa a su resumen de chips.
    this.filtersCollapsed = true;
    this.consultarListado();
  }

  // ── Consulta del listado: capas de carga y error (HU-FOR-002, esc. 8 y 9) ──
  // En producción la duración la pone el servidor; aquí la elige el selector
  // de demostración del Paso 1 para poder ver cada capa. La sección 2 sólo
  // presenta la tabla cuando la consulta terminó (`listadoListo`).

  readonly cargaListadoOptions: Array<{ label: string; value: CargaListado }> = [
    { label: 'Instantánea (< 200 ms) · sin indicador', value: 'instantanea' },
    { label: 'Corta (200 ms a 1 s) · skeleton', value: 'corta' },
    { label: 'Media (1 a 5 s) · spinner con texto', value: 'media' },
    { label: 'Larga (> 5 s) · barra de progreso', value: 'larga' },
    { label: 'Error en la consulta · reintentar', value: 'error' },
  ];
  demoCargaListado: CargaListado = 'corta';

  estadoListado: EstadoListado = 'pendiente';
  /** Avance de la barra (0 a 100) en la carga larga. */
  progresoListado = 0;
  private timersListado: number[] = [];

  /** Duración simulada de cada escenario, en ms. */
  private readonly DURACION_CARGA: Readonly<Record<CargaListado, number>> = {
    instantanea: 120,
    corta: 700,
    media: 3000,
    larga: 7000,
    error: 700,
  };

  /** Tope de la barra mientras el servidor no confirma el fin de la operación. */
  private readonly PROGRESO_MAX_SIMULADO = 85;

  /** True cuando la consulta terminó bien y el listado se puede presentar. */
  get listadoListo(): boolean {
    return this.filtersApplied && this.estadoListado === 'listo';
  }

  /**
   * Lanza la consulta del listado para el contexto aplicado. `forzarExito`
   * se usa al reintentar tras un error: en la demo el reintento sale bien,
   * para que se vea que el contexto se conservó y el listado llegó.
   */
  private consultarListado(forzarExito = false): void {
    this.cancelarCargaListado();
    this.selectedFormularios = [];
    // Mientras se consulta no hay listado: lo anterior era de otro contexto.
    this._formulariosBase = [];
    const escenario: CargaListado =
      forzarExito && this.demoCargaListado === 'error' ? 'corta' : this.demoCargaListado;
    const duracion = this.DURACION_CARGA[escenario];

    switch (escenario) {
      case 'instantanea': this.estadoListado = 'pendiente'; break;
      case 'corta':
      case 'error': this.estadoListado = 'skeleton'; break;
      case 'media': this.estadoListado = 'spinner'; break;
      case 'larga':
        this.estadoListado = 'progreso';
        this.progresoListado = 0;
        this.programarProgresoSimulado(duracion);
        break;
    }

    this.timersListado.push(window.setTimeout(() => {
      if (escenario === 'error') {
        this.estadoListado = 'error';
        return;
      }
      this.progresoListado = 100;
      this.recomputarFormulariosBase();
      this.estadoListado = 'listo';
    }, duracion));
  }

  /**
   * Barra de progreso sin avance real del servidor: sube de forma continua
   * hasta el 85 % y ahí espera la confirmación para completar.
   */
  private programarProgresoSimulado(duracion: number): void {
    const pasos = 20;
    const intervalo = Math.round((duracion * 0.7) / pasos);
    for (let i = 1; i <= pasos; i++) {
      this.timersListado.push(window.setTimeout(() => {
        this.progresoListado = Math.min(
          this.PROGRESO_MAX_SIMULADO,
          Math.round((this.PROGRESO_MAX_SIMULADO * i) / pasos),
        );
      }, intervalo * i));
    }
  }

  /** Reintenta la consulta con el mismo contexto (escenario 8). */
  reintentarConsulta(): void {
    this.consultarListado(true);
  }

  /** Cancela una consulta en curso y deja el listado sin presentar. */
  private cancelarCargaListado(): void {
    this.timersListado.forEach(id => window.clearTimeout(id));
    this.timersListado = [];
    this.estadoListado = 'pendiente';
    this.progresoListado = 0;
  }

  /**
   * Al modificar cualquier filtro tras haberlos aplicado, el contexto deja de
   * ser válido: Consultar envíos, Importar y Siguiente vuelven a inactivarse
   * (gateados por `filtersApplied`) y se cierran los paneles abiertos.
   */
  onFiltroModificado() {
    if (this.filtersApplied) {
      this.filtersApplied = false;
      this.cancelarCargaListado();
      this.cerrarControlEnvio();
      this.showImportDialog = false;
      this.categoriaEnviada = false;
      this.cerrarPanelesPaso1();
    }
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.filterEntidad) count++;
    if (this.selectedCategoria) count++;
    if (this.selectedAnio) count++;
    if (this.selectedPeriodo) count++;
    return count;
  }

  get activeFilters(): { label: string; field: string }[] {
    const filters: { label: string; field: string }[] = [];
    if (this.selectedCategoria) {
      const cat = this.categoriaOptions.find(o => o.value === this.selectedCategoria);
      filters.push({ label: `Categoría: ${cat?.label || this.selectedCategoria}`, field: 'selectedCategoria' });
    }
    if (this.selectedAnio) filters.push({ label: `Año: ${this.selectedAnio}`, field: 'selectedAnio' });
    if (this.selectedPeriodo) {
      const per = this.periodoOptions.find(o => o.value === this.selectedPeriodo);
      filters.push({ label: `Periodo: ${per?.label || this.selectedPeriodo}`, field: 'selectedPeriodo' });
    }
    return filters;
  }

  removeFilter(field: string) {
    (this as any)[field] = '';
    this.filtersApplied = false;
  }

  clearFilters() {
    this.selectedCategoria = '';
    this.selectedAnio = '';
    this.selectedPeriodo = '';
    this.selectedEntidades = [];
    this.filtersApplied = false;
    this.filtersCollapsed = false;
    this.searchFormulario = '';
    this.cancelarCargaListado();
    this.cerrarControlEnvio();
    this.showImportDialog = false;
    this.categoriaEnviada = false;
    this.cerrarPanelesPaso1();
  }

  // ──────────────────────────────────────────────────────────────────────
  // Modal "Entidades Agregadas" — selección múltiple para asignar entidades
  // destino a la categoría. Lista virtualizada con buscador y select-all.
  // Ubicado en el paso "Envíos" del wizard. La selección persiste entre
  // aperturas dentro de la misma sesión del componente.
  // ──────────────────────────────────────────────────────────────────────
  showEntidadesModal = false;
  entidadesBusqueda = '';

  /**
   * Entidades ASIGNADAS a la categoría — lo que se envía. Sólo cambia al
   * confirmar el modal; se limpia con la categoría y con el contexto, porque
   * la asignación es de esa categoría y no del usuario.
   */
  selectedEntidades: EntidadAgregada[] = [];

  /**
   * Selección EN EDICIÓN dentro del modal. La tabla escribe aquí y no sobre la
   * asignación: así "Cancelar" cancela de verdad —antes la tabla ya había
   * escrito el cambio y cerrar sin aceptar lo dejaba aplicado— y al reabrir se
   * parte de lo asignado, que es lo que el usuario espera ver marcado.
   */
  entidadesBorrador: EntidadAgregada[] = [];

  /** Catálogo mock de entidades disponibles (~300, combinatorias tipo×municipio). */
  readonly entidadesDisponibles: EntidadAgregada[] = this.generarEntidadesMock();

  abrirEntidadesModal() {
    this.entidadesBusqueda = '';
    // Se parte de lo ya asignado: reabrir muestra la selección vigente.
    this.entidadesBorrador = [...this.selectedEntidades];
    this.showEntidadesModal = true;
  }

  /** Cancelar / Esc / ✕ — descarta la edición y deja la asignación como estaba. */
  cerrarEntidadesModal() {
    this.entidadesBusqueda = '';
    this.entidadesBorrador = [];
    this.showEntidadesModal = false;
  }

  /** Filtrado por código, NIT o razón social — los 3 campos visibles en la tabla. */
  get entidadesFiltradas(): EntidadAgregada[] {
    const q = this.entidadesBusqueda.trim().toLowerCase();
    if (!q) return this.entidadesDisponibles;
    return this.entidadesDisponibles.filter(e =>
      e.id.toLowerCase().includes(q)
      || e.nit.toLowerCase().includes(q)
      || e.nombre.toLowerCase().includes(q),
    );
  }

  /** True cuando todas las entidades filtradas están marcadas en el borrador. */
  get allFilteredSelected(): boolean {
    const filtradas = this.entidadesFiltradas;
    if (filtradas.length === 0) return false;
    const seleccionadasIds = new Set(this.entidadesBorrador.map(e => e.id));
    return filtradas.every(e => seleccionadasIds.has(e.id));
  }

  /** Toggle del checkbox "Seleccionar todas" — aplica sólo a las filtradas. */
  toggleAllEntidades() {
    const filtradas = this.entidadesFiltradas;
    if (filtradas.length === 0) return;
    if (this.allFilteredSelected) {
      const filtradasIds = new Set(filtradas.map(e => e.id));
      this.entidadesBorrador = this.entidadesBorrador.filter(e => !filtradasIds.has(e.id));
    } else {
      const seleccionadasIds = new Set(this.entidadesBorrador.map(e => e.id));
      const nuevas = filtradas.filter(e => !seleccionadasIds.has(e.id));
      this.entidadesBorrador = [...this.entidadesBorrador, ...nuevas];
    }
  }

  /**
   * "Asignar" es lo único que toca la asignación real. Se habilita también con
   * cero seleccionadas cuando ya había asignación: es la única forma de
   * quitarlas, y sin eso la asignación sería irreversible.
   */
  get puedeConfirmarEntidades(): boolean {
    return this.entidadesBorrador.length > 0 || this.selectedEntidades.length > 0;
  }

  confirmarAsignacionEntidades() {
    if (!this.puedeConfirmarEntidades) return;
    this.selectedEntidades = [...this.entidadesBorrador];
    const count = this.selectedEntidades.length;
    this.showEntidadesModal = false;
    this.entidadesBusqueda = '';
    this.entidadesBorrador = [];
    this.messageService.add({
      severity: count > 0 ? 'success' : 'info',
      summary: count > 0 ? 'Entidades asignadas' : 'Sin entidades asignadas',
      detail: count > 0
        ? `${count} entidad${count === 1 ? '' : 'es'} asignada${count === 1 ? '' : 's'} a la categoría.`
        : 'Se quitaron todas las entidades agregadas de la categoría.',
      life: 3500,
    });
  }

  /**
   * Genera el catálogo mock combinando tipos de entidad con municipios.
   * 15 tipos × 20 municipios ≈ 300 entidades — suficiente para demostrar
   * virtualización del listado sin inflar el bundle.
   */
  private generarEntidadesMock(): EntidadAgregada[] {
    const tipos = [
      'Alcaldía Municipal de',
      'Gobernación de',
      'Hospital Regional de',
      'Instituto de Desarrollo de',
      'Universidad Pública de',
      'Empresa de Servicios Públicos de',
      'Secretaría de Salud de',
      'Secretaría de Educación de',
      'Personería Municipal de',
      'Contraloría Departamental de',
      'Cámara de Comercio de',
      'Empresa Social del Estado de',
      'Corporación Autónoma Regional de',
      'Instituto de Cultura y Turismo de',
      'Caja de Compensación Familiar de',
    ];
    const municipios = [
      'Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Cartagena',
      'Cúcuta', 'Bucaramanga', 'Pereira', 'Manizales', 'Ibagué',
      'Santa Marta', 'Villavicencio', 'Pasto', 'Neiva', 'Armenia',
      'Popayán', 'Tunja', 'Sincelejo', 'Riohacha', 'Quibdó',
    ];
    const lista: EntidadAgregada[] = [];
    let counter = 1;
    for (const tipo of tipos) {
      for (const muni of municipios) {
        lista.push({
          id: `ENT-${String(counter).padStart(4, '0')}`,
          nombre: `${tipo} ${muni}`,
          nit: this.generarNit(counter),
        });
        counter++;
      }
    }
    return lista;
  }

  /** NIT mock con formato 800.xxx.xxx-d, dígito de verificación pseudo-aleatorio. */
  private generarNit(seed: number): string {
    const base = 800000000 + seed * 13;
    const s = String(base);
    const dv = seed % 10;
    return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${dv}`;
  }

  /* ── Catálogo etapa/estado — accesores para el listado ────────────────── */

  /** Presentación (no estado) de un formulario todavía sin registro. */
  readonly sinRegistroLabel = SIN_REGISTRO_LABEL;
  readonly sinRegistroAyuda = SIN_REGISTRO_AYUDA;

  /* Accesores del catálogo, expuestos como campos para poder llamarlos
     desde la plantilla. */
  readonly etapaDe = etapaDe;
  readonly estadoDe = estadoDe;

  /**
   * Tooltip del tag de estado: código y nombre exactos del catálogo, más la
   * descripción cuando aporta algo distinto al nombre. El dato esencial ya
   * está visible en el tag; esto es sólo la referencia al modelo de datos.
   */
  estadoTooltip(id: EstadoId): string {
    const estado = this.estadoDe(id);
    const base = `${estado.id} · ${estado.nombre}`;
    return estado.descripcion === estado.nombre
      ? base
      : `${base} — ${estado.descripcion}`;
  }
}
