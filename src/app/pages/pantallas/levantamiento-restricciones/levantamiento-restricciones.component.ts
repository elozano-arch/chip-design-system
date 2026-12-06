import { Component, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { SelectModule } from 'primeng/select';
import { ListboxModule } from 'primeng/listbox';
import { ChipModule } from 'primeng/chip';
import { TooltipModule } from 'primeng/tooltip';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { MessageModule } from 'primeng/message';
import { DialogModule } from 'primeng/dialog';
import { MessageService } from 'primeng/api';

import { AppBreadcrumbComponent } from '../../../components/app-breadcrumb/app-breadcrumb.component';
import { SesionService } from '../../../services/sesion.service';
import {
  DirectorioEntidadesComponent,
  Entidad,
} from '../../../components/directorio-entidades/directorio-entidades.component';
import {
  OpcionPeriodo,
  Periodicidad,
  etiquetaPeriodo,
  periodosDe,
} from '../../../services/periodos';

interface Categoria {
  id: string;
  nombre: string;
  /** Cada categoría reporta con su propia periodicidad. */
  tipoPeriodo: Periodicidad;
}

interface Mensaje {
  id: string;
  codigo: string;
  descripcion: string;
}

type Tipo = 'local' | 'central';

/** Tipo de usuario CHIP: Central, Estratégico, Local, Analista. */
type TipoUsuario = 'C' | 'E' | 'L' | 'A';

/** Deriva el tipo de usuario del tipo de la entidad en sesión. */
function tipoUsuarioDe(tipoEntidad: string | undefined): TipoUsuario {
  const t = (tipoEntidad ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  switch (t) {
    case 'central': return 'C';
    case 'estrategico': return 'E';
    case 'local': return 'L';
    default: return 'A';
  }
}

/** Sólo los usuarios Central y Estratégico tienen categorías habilitadas. */
const TIPOS_USUARIO_CON_CATEGORIAS: readonly TipoUsuario[] = ['C', 'E'];

/** Niveles de la cascada: limpiar uno limpia todo lo que depende de él. */
type NivelFiltro = 'entidad' | 'categoria' | 'anio';

/**
 * Clasificación registrada de una consulta (entidad + categoría + año +
 * período + tipo). Es lo que "está en el sistema": sólo cambia al aplicar.
 */
interface Registro {
  noPermisibles: Mensaje[];
  permisibles: Mensaje[];
  /** Mensajes con movimientos registrados por levantamiento (badge "Modificado"). */
  modificados: Set<string>;
}

/**
 * Mock del error al aplicar: si entre los traslados está este mensaje, el
 * registro falla. Permite mostrar el estado de error en el demo sin controles
 * extra en la pantalla.
 */
const CODIGO_MOCK_ERROR = '8120-COD-10';

/** Plantilla del correo a la entidad (la misma de Pantallas > Plantillas de correo). */
const PLANTILLA_CORREO = 'assets/correos/levantamiento-restricciones.html';

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Llena la plantilla con la sintaxis que reemplaza el backend: {{variable}} y
 * secciones repetibles {{#lista}}…{{/lista}}. Sólo para el mock del demo.
 */
function llenarPlantilla(
  html: string,
  variables: Record<string, string>,
  secciones: Record<string, Record<string, string>[]>,
): string {
  const conSecciones = html.replace(
    /\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g,
    (_, nombre: string, bloque: string) => (secciones[nombre] ?? [])
      .map(item => bloque.replace(/\{\{(\w+)\}\}/g, (m, k: string) => k in item ? escaparHtml(item[k]) : m))
      .join(''),
  );
  return conSecciones.replace(/\{\{(\w+)\}\}/g, (m, k: string) => k in variables ? escaparHtml(variables[k]) : m);
}

@Component({
  selector: 'app-levantamiento-restricciones',
  standalone: true,
  imports: [
    CommonModule, FormsModule,
    ButtonModule, InputTextModule, IconFieldModule, InputIconModule,
    SelectModule, ListboxModule, ChipModule, TooltipModule,
    TagModule, ToastModule, MessageModule, DialogModule,
    AppBreadcrumbComponent, DirectorioEntidadesComponent,
  ],
  providers: [MessageService],
  templateUrl: './levantamiento-restricciones.component.html',
  styleUrl: './levantamiento-restricciones.component.scss',
})
export class LevantamientoRestriccionesComponent {
  constructor(
    private messageService: MessageService,
    private sesion: SesionService,
    private http: HttpClient,
    private sanitizer: DomSanitizer,
  ) {}

  // ───────────────────────────────────────────────
  // Estado del panel de filtros
  // Orden y cascada (HU-ET-022):
  //   Entidad → Categoría → Año → Período → Tipo deficiencia
  //   Categoría        depende de Entidad
  //   Año              depende de Entidad + Categoría
  //   Período          depende de Entidad + Categoría + Año
  //   Tipo deficiencia depende sólo de Categoría
  // ───────────────────────────────────────────────
  filtersCollapsed = false;

  filterEntidad: Entidad | null = null;
  filterCategoria: string | null = null;
  filterAnio: string | null = null;
  filterPeriodo: string | null = null;
  filterTipo: Tipo | null = null;

  /** Snapshot de filtros aplicados en la última consulta (para chips y resumen). */
  filtrosAplicados: {
    entidad: Entidad;
    categoria: Categoria;
    anio: string;
    periodo: string;
    tipo: Tipo;
  } | null = null;

  mostrarDirectorioEntidades = false;

  /** Se activa al pulsar "Aplicar filtros" con obligatorios vacíos. */
  intentoAplicar = false;

  /** Mock: categorías configuradas, cada una con su periodicidad de reporte. */
  readonly categorias: Categoria[] = [
    { id: 'gob', nombre: 'Entidades de Gobierno', tipoPeriodo: 'trimestral' },
    { id: 'emp', nombre: 'Empresas Públicas', tipoPeriodo: 'trimestral' },
    { id: 'liq', nombre: 'Entidades en Liquidación', tipoPeriodo: 'semestral' },
    { id: 'uni', nombre: 'Entes Universitarios Autónomos', tipoPeriodo: 'mensual' },
    { id: 'cgr', nombre: 'CGR Personal y Costos', tipoPeriodo: 'anual' },
  ];

  private readonly TIPO_DEFICIENCIA_OPTIONS = [
    { label: 'Local', value: 'local' as Tipo },
    { label: 'Central', value: 'central' as Tipo },
  ];

  // Opciones de los filtros dependientes: vacías hasta que su(s) padre(s) tengan valor.
  categoriaOptions: { label: string; value: string }[] = [];
  anioOptions: { label: string; value: string }[] = [];
  periodoOptions: OpcionPeriodo[] = [];
  tipoOptions: { label: string; value: Tipo }[] = [];

  // ─── Perfil del usuario ───
  get tipoUsuario(): TipoUsuario {
    return tipoUsuarioDe(this.sesion.usuario()?.entidad.tipo);
  }

  /** Categorías habilitadas para el usuario en sesión (sólo Central y Estratégico). */
  get categoriasHabilitadas(): Categoria[] {
    return TIPOS_USUARIO_CON_CATEGORIAS.includes(this.tipoUsuario) ? this.categorias : [];
  }

  get sinCategoriasHabilitadas(): boolean {
    return this.categoriasHabilitadas.length === 0;
  }

  // ─── Habilitación por dependencias ───
  get categoriaHabilitada(): boolean {
    return !!this.filterEntidad;
  }

  get anioHabilitado(): boolean {
    return !!(this.filterEntidad && this.filterCategoria);
  }

  get periodoHabilitado(): boolean {
    return !!(this.filterEntidad && this.filterCategoria && this.filterAnio);
  }

  get tipoHabilitado(): boolean {
    return !!this.filterCategoria;
  }

  private get categoriaSeleccionada(): Categoria | undefined {
    return this.categorias.find(c => c.id === this.filterCategoria);
  }

  /** Placeholder del período: indica la periodicidad de la categoría. */
  get periodoPlaceholder(): string {
    const cat = this.categoriaSeleccionada;
    if (!this.periodoHabilitado || !cat) return 'Complete los filtros previos';
    return `Seleccione el período (${cat.tipoPeriodo})`;
  }

  /**
   * Limpia y deshabilita los filtros que dependen del nivel indicado.
   * entidad → categoría, año, período, tipo
   * categoría → año, período, tipo
   * año → período
   */
  private limpiarDependientesDe(nivel: NivelFiltro) {
    if (nivel === 'entidad') {
      this.filterCategoria = null;
      this.categoriaOptions = [];
    }
    if (nivel === 'entidad' || nivel === 'categoria') {
      this.filterAnio = null;
      this.anioOptions = [];
      this.filterTipo = null;
      this.tipoOptions = [];
    }
    this.filterPeriodo = null;
    this.periodoOptions = [];
  }

  // ─── Carga de opciones (sólo con el padre diligenciado) ───
  private cargarCategorias() {
    if (!this.filterEntidad) return;
    this.categoriaOptions = this.categoriasHabilitadas.map(c => ({ label: c.nombre, value: c.id }));
  }

  private cargarAnios() {
    const cat = this.categoriaSeleccionada;
    if (!this.filterEntidad || !cat) return;
    // Mock: en producción los años vienen del backend según entidad + categoría.
    // Los entes universitarios reportan en CHIP desde 2025.
    const anios = cat.id === 'uni' ? ['2025', '2026'] : ['2024', '2025', '2026'];
    this.anioOptions = anios.map(a => ({ label: a, value: a }));
  }

  private cargarPeriodos() {
    const cat = this.categoriaSeleccionada;
    if (!this.periodoHabilitado || !cat) return;
    this.periodoOptions = periodosDe(cat.tipoPeriodo);
  }

  private cargarTiposDeficiencia() {
    if (!this.filterCategoria) return;
    this.tipoOptions = [...this.TIPO_DEFICIENCIA_OPTIONS];
  }

  // ─── Cambios en los filtros ───
  // Con traslados sin aplicar, cualquier cambio de filtro pasa por la
  // advertencia de salida (ver protegerCambios).
  onCategoriaChange() {
    this.protegerCambios(() => {
      this.limpiarDependientesDe('categoria');
      this.cargarAnios();
      this.cargarTiposDeficiencia();
    });
  }

  onAnioChange() {
    this.protegerCambios(() => {
      this.limpiarDependientesDe('anio');
      this.cargarPeriodos();
    });
  }

  /** Período y Tipo deficiencia: no tienen dependientes que limpiar. */
  onFiltroSinDependientesChange() {
    this.protegerCambios(() => {});
  }

  // ─── Validación ───
  /** Obligatorios sin diligenciar, en el orden del panel. */
  get filtrosFaltantes(): string[] {
    const faltantes: string[] = [];
    if (!this.filterEntidad) faltantes.push('Entidad');
    if (!this.filterCategoria) faltantes.push('Categoría');
    if (!this.filterAnio) faltantes.push('Año');
    if (!this.filterPeriodo) faltantes.push('Período');
    if (!this.filterTipo) faltantes.push('Tipo deficiencia');
    return faltantes;
  }

  get filtrosValidos(): boolean {
    return this.filtrosFaltantes.length === 0;
  }

  get mostrarFaltantes(): boolean {
    return this.intentoAplicar && !this.filtrosValidos;
  }

  /** "Entidad, Año y Período" */
  get faltantesTexto(): string {
    const f = this.filtrosFaltantes;
    return f.length <= 1 ? f.join('') : `${f.slice(0, -1).join(', ')} y ${f[f.length - 1]}`;
  }

  campoInvalido(nombre: string): boolean {
    return this.intentoAplicar && this.filtrosFaltantes.includes(nombre);
  }

  get activeFilterCount(): number {
    return [this.filterEntidad, this.filterCategoria, this.filterAnio,
            this.filterPeriodo, this.filterTipo].filter(v => !!v).length;
  }

  // ───────────────────────────────────────────────
  // Directorio de entidades (HU-ET-024)
  // La entidad se elige siempre desde el modal; no hay carga automática.
  // ───────────────────────────────────────────────
  abrirDirectorioEntidades() {
    if (this.sinCategoriasHabilitadas) return;
    this.mostrarDirectorioEntidades = true;
  }

  onEntidadSeleccionada(e: Entidad) {
    if (this.filterEntidad?.codigo === e.codigo) return;
    this.protegerCambios(() => {
      this.filterEntidad = e;
      this.limpiarDependientesDe('entidad');
      this.cargarCategorias();
    });
  }

  limpiarEntidad() {
    this.protegerCambios(() => {
      this.filterEntidad = null;
      this.limpiarDependientesDe('entidad');
    });
  }

  // ───────────────────────────────────────────────
  // Aplicar / Limpiar filtros
  // ───────────────────────────────────────────────
  busquedaRealizada = false;

  aplicarFiltros() {
    if (!this.filtrosValidos) {
      this.intentoAplicar = true;
      return;
    }
    // Volver a consultar descarta lo que haya sin aplicar: también se advierte.
    this.protegerCambios(() => this.consultar());
  }

  private consultar() {
    this.intentoAplicar = false;
    const cat = this.categoriaSeleccionada!;
    this.filtrosAplicados = {
      entidad: this.filterEntidad!,
      categoria: cat,
      anio: this.filterAnio!,
      periodo: this.filterPeriodo!,
      tipo: this.filterTipo!,
    };
    this.busquedaRealizada = true;
    this.filtersCollapsed = true;
    this.selectedNoPermisibles = [];
    this.selectedPermisibles = [];
    this.busquedaNoPermisibles = '';
    this.busquedaPermisibles = '';
    this.errorAplicar = false;
    this.cargarListasRegistradas();
  }

  limpiarFiltros() {
    this.protegerCambios(() => {
      this.filterEntidad = null;
      this.limpiarDependientesDe('entidad');
      this.intentoAplicar = false;
      this.filtrosAplicados = null;
      this.busquedaRealizada = false;
      this.errorAplicar = false;
    });
  }

  /** Devuelve el panel a los filtros de la consulta en pantalla (al elegir "Volver"). */
  private restaurarFiltrosAplicados() {
    const fa = this.filtrosAplicados;
    if (!fa) return;
    this.filterEntidad = fa.entidad;
    this.cargarCategorias();
    this.filterCategoria = fa.categoria.id;
    this.cargarAnios();
    this.cargarTiposDeficiencia();
    this.filterAnio = fa.anio;
    this.cargarPeriodos();
    this.filterPeriodo = fa.periodo;
    this.filterTipo = fa.tipo;
    this.intentoAplicar = false;
  }

  // Etiquetas de resumen (panel colapsado)
  get resumenEntidad(): string {
    if (!this.filtrosAplicados) return '';
    const e = this.filtrosAplicados.entidad;
    return `${e.codigo} - ${e.razonSocial}`;
  }

  get resumenPeriodoLabel(): string {
    if (!this.filtrosAplicados) return '';
    return etiquetaPeriodo(
      this.filtrosAplicados.categoria.tipoPeriodo,
      this.filtrosAplicados.periodo,
    );
  }

  // ───────────────────────────────────────────────
  // Mock de mensajes (carga inicial al consultar)
  // ───────────────────────────────────────────────
  private readonly mensajesNoPermisiblesIniciales: Mensaje[] = [
    { id: 'M-001', codigo: '1110-COD-01', descripcion: 'El saldo de Caja debe ser igual al reportado en el formulario CGN2020_001' },
    { id: 'M-002', codigo: '1110-COD-02', descripcion: 'La sumatoria de Bancos no puede superar el total de Efectivo y equivalentes' },
    { id: 'M-003', codigo: '1305-COD-03', descripcion: 'Las cuentas por cobrar deben tener vencimiento informado' },
    { id: 'M-004', codigo: '1305-COD-04', descripcion: 'El deudor relacionado debe existir en el catálogo central' },
    { id: 'M-005', codigo: '1605-COD-05', descripcion: 'La depreciación acumulada no puede exceder el valor del bien' },
    { id: 'M-006', codigo: '2401-COD-06', descripcion: 'Las retenciones practicadas deben coincidir con el formulario tributario' },
    { id: 'M-007', codigo: '3105-COD-07', descripcion: 'El capital fiscal debe estar conciliado con la contabilidad patrimonial' },
    { id: 'M-008', codigo: '4110-COD-08', descripcion: 'Los ingresos tributarios deben tener municipio de origen informado' },
    { id: 'M-009', codigo: '5101-COD-09', descripcion: 'Los gastos de personal deben estar respaldados por nómina cargada' },
    { id: 'M-010', codigo: '8120-COD-10', descripcion: 'Las cuentas de orden deudoras requieren detalle por tercero' },
  ];

  private readonly mensajesPermisiblesIniciales: Mensaje[] = [
    { id: 'M-101', codigo: '1110-COD-21', descripcion: 'Diferencia menor a $1.000 en arqueo de caja (tolerancia operativa)' },
    { id: 'M-102', codigo: '1305-COD-22', descripcion: 'Cuenta por cobrar sin tercero cuando es ingreso anónimo de tasas' },
    { id: 'M-103', codigo: '1605-COD-23', descripcion: 'Avalúo técnico vigente excede valor en libros menos del 5%' },
  ];

  mensajesNoPermisibles: Mensaje[] = [];
  mensajesPermisibles: Mensaje[] = [];

  selectedNoPermisibles: Mensaje[] = [];
  selectedPermisibles: Mensaje[] = [];

  busquedaNoPermisibles = '';
  busquedaPermisibles = '';

  // ───────────────────────────────────────────────
  // Registrado vs. sin aplicar
  // Los traslados sólo cambian la vista. Nada se registra (ni se notifica a
  // la entidad) hasta "Aplicar cambios": el levantamiento es un acto
  // administrativo, no una edición continua, y así sale un solo correo.
  // ───────────────────────────────────────────────

  /** Mock del backend: clasificación registrada por consulta. */
  private readonly registros = new Map<string, Registro>();

  /** Registro de la consulta en pantalla (lo que está en el sistema). */
  private registro: Registro | null = null;

  /** Mensajes cuya lista actual difiere de la registrada (movidos en esta sesión). */
  pendientesAPermisibles: Mensaje[] = [];
  pendientesANoPermisibles: Mensaje[] = [];
  private pendientesIds = new Set<string>();

  aplicando = false;
  /** Último intento de aplicar falló: nada quedó registrado. */
  errorAplicar = false;
  mostrarConfirmarAplicar = false;

  get totalPendientes(): number {
    return this.pendientesIds.size;
  }

  get hayPendientes(): boolean {
    return this.pendientesIds.size > 0;
  }

  /** Movido en esta sesión, todavía sin registrar. */
  esPendiente(id: string): boolean {
    return this.pendientesIds.has(id);
  }

  /** Con movimientos registrados por levantamiento (sólo tras aplicar). */
  esModificado(id: string): boolean {
    return !this.esPendiente(id) && !!this.registro?.modificados.has(id);
  }

  private get claveConsulta(): string {
    const fa = this.filtrosAplicados!;
    return [fa.entidad.codigo, fa.categoria.id, fa.anio, fa.periodo, fa.tipo].join('|');
  }

  /** Trae la clasificación registrada; la primera vez, la del mock inicial. */
  private cargarListasRegistradas() {
    const clave = this.claveConsulta;
    if (!this.registros.has(clave)) {
      this.registros.set(clave, {
        noPermisibles: [...this.mensajesNoPermisiblesIniciales],
        permisibles: [...this.mensajesPermisiblesIniciales],
        modificados: new Set<string>(),
      });
    }
    this.registro = this.registros.get(clave)!;
    this.restaurarListasRegistradas();
  }

  /** Las listas vuelven a lo registrado: cada mensaje a su lista original. */
  private restaurarListasRegistradas() {
    if (!this.registro) return;
    this.mensajesNoPermisibles = [...this.registro.noPermisibles];
    this.mensajesPermisibles = [...this.registro.permisibles];
    this.selectedNoPermisibles = [];
    this.selectedPermisibles = [];
    this.recalcularPendientes();
  }

  /**
   * Pendiente = está en una lista distinta a la registrada. Un mensaje que se
   * mueve y se devuelve en la misma sesión deja de estar pendiente.
   */
  private recalcularPendientes() {
    const regP = new Set(this.registro?.permisibles.map(m => m.id) ?? []);
    const regNP = new Set(this.registro?.noPermisibles.map(m => m.id) ?? []);
    this.pendientesAPermisibles = this.mensajesPermisibles.filter(m => !regP.has(m.id));
    this.pendientesANoPermisibles = this.mensajesNoPermisibles.filter(m => !regNP.has(m.id));
    this.pendientesIds = new Set(
      [...this.pendientesAPermisibles, ...this.pendientesANoPermisibles].map(m => m.id),
    );
  }

  descartarCambios() {
    this.restaurarListasRegistradas();
    this.errorAplicar = false;
  }

  // ─── Aplicar cambios (registra y notifica a la entidad) ───
  abrirConfirmarAplicar() {
    if (!this.hayPendientes || this.aplicando) return;
    this.mostrarConfirmarAplicar = true;
  }

  aplicarCambios() {
    this.mostrarConfirmarAplicar = false;
    this.aplicando = true;
    this.errorAplicar = false;
    // Mock de la llamada al backend.
    setTimeout(() => {
      this.aplicando = false;
      const falla = [...this.pendientesAPermisibles, ...this.pendientesANoPermisibles]
        .some(m => m.codigo === CODIGO_MOCK_ERROR);
      if (falla) {
        // Nada quedó registrado: cada mensaje vuelve a su lista original.
        this.restaurarListasRegistradas();
        this.errorAplicar = true;
        return;
      }
      const total = this.totalPendientes;
      this.prepararCorreo();
      const reg = this.registro!;
      reg.noPermisibles = [...this.mensajesNoPermisibles];
      reg.permisibles = [...this.mensajesPermisibles];
      this.pendientesIds.forEach(id => reg.modificados.add(id));
      this.recalcularPendientes();
      this.messageService.add({
        severity: 'success',
        summary: 'Cambios aplicados',
        detail: `Se registraron ${total} traslado${total === 1 ? '' : 's'} y se notificó a la entidad por correo.`,
        life: 6000,
      });
    }, 1200);
  }

  // ─── Mock del correo enviado (sólo demo) ───
  // En la aplicación real el administrador no ve el correo. Aquí se abre al
  // aplicar para poder presentarlo al PO con los datos del levantamiento.
  correoHtml: SafeHtml | null = null;
  mostrarCorreo = false;

  /** Llena la plantilla con los traslados que se están aplicando (antes de recalcular). */
  private prepararCorreo() {
    const fa = this.filtrosAplicados!;
    const item = (m: Mensaje) => ({ codigo: m.codigo, descripcion: m.descripcion });
    const variables: Record<string, string> = {
      entidad: fa.entidad.razonSocial,
      categoria: fa.categoria.nombre,
      anio: fa.anio,
      periodo: this.resumenPeriodoLabel,
      fecha_hora: new Date().toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' }),
      total_traslados: String(this.totalPendientes),
      url_validacion: 'https://chip.contaduria.gov.co/validacion',
    };
    const secciones = {
      mensajes_a_permisibles: this.pendientesAPermisibles.map(item),
      mensajes_a_no_permisibles: this.pendientesANoPermisibles.map(item),
    };
    this.http.get(PLANTILLA_CORREO, { responseType: 'text' }).subscribe({
      next: html => {
        // Contenido propio (plantilla del proyecto + valores escapados).
        this.correoHtml = this.sanitizer.bypassSecurityTrustHtml(llenarPlantilla(html, variables, secciones));
        this.mostrarCorreo = true;
      },
      error: () => { this.correoHtml = null; },
    });
  }

  // ─── Advertencia al salir con cambios sin aplicar ───
  mostrarAdvertenciaSalida = false;
  private salida: { continuar: () => void; volver: () => void } | null = null;

  /**
   * Ejecuta la acción si no hay nada pendiente; si lo hay, pregunta primero.
   * "Volver" deja la consulta como estaba para que el usuario aplique.
   */
  private protegerCambios(accion: () => void) {
    if (!this.hayPendientes) {
      accion();
      return;
    }
    this.pedirConfirmacionSalida(accion, () => this.restaurarFiltrosAplicados());
  }

  private pedirConfirmacionSalida(continuar: () => void, volver: () => void) {
    this.salida = { continuar, volver };
    this.mostrarAdvertenciaSalida = true;
  }

  continuarSinAplicar() {
    const salida = this.salida;
    this.salida = null;
    this.mostrarAdvertenciaSalida = false;
    this.descartarCambios();
    salida?.continuar();
  }

  /** También se llama al cerrar el modal con Esc o la X. */
  volverAAplicar() {
    const salida = this.salida;
    this.salida = null;
    this.mostrarAdvertenciaSalida = false;
    salida?.volver();
  }

  /** Salida de la ruta (menú, miga de pan): lo consulta el guard. */
  confirmarSalida(): boolean | Promise<boolean> {
    if (!this.hayPendientes) return true;
    return new Promise<boolean>(resolve => {
      this.pedirConfirmacionSalida(() => resolve(true), () => resolve(false));
    });
  }

  /** Cerrar o recargar la pestaña: el navegador muestra su propio aviso. */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.hayPendientes) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  get noPermisiblesFiltrados(): Mensaje[] {
    return this.filtrarMensajes(this.mensajesNoPermisibles, this.busquedaNoPermisibles);
  }

  get permisiblesFiltrados(): Mensaje[] {
    return this.filtrarMensajes(this.mensajesPermisibles, this.busquedaPermisibles);
  }

  /*
   * Seleccionados que la búsqueda deja fuera de la vista. La selección vive en
   * el modelo del listbox (no en lo visible), así que se conserva al buscar y
   * al limpiar la búsqueda, y el traslado incluye también estos mensajes: el
   * contador evita que el usuario traslade algo que no sabe que tiene marcado.
   */
  get ocultosNoPermisibles(): number {
    return this.contarOcultos(this.selectedNoPermisibles, this.noPermisiblesFiltrados);
  }

  get ocultosPermisibles(): number {
    return this.contarOcultos(this.selectedPermisibles, this.permisiblesFiltrados);
  }

  private contarOcultos(seleccionados: Mensaje[], visibles: Mensaje[]): number {
    if (seleccionados.length === 0) return 0;
    const idsVisibles = new Set(visibles.map(m => m.id));
    return seleccionados.filter(m => !idsVisibles.has(m.id)).length;
  }

  private filtrarMensajes(lista: Mensaje[], q: string): Mensaje[] {
    const query = q.trim().toLowerCase();
    if (!query) return lista;
    return lista.filter(m =>
      m.codigo.toLowerCase().includes(query)
      || m.descripcion.toLowerCase().includes(query)
    );
  }

  // ───────────────────────────────────────────────
  // Transferencias entre listas
  // Sólo cambian la vista: quedan pendientes hasta "Aplicar cambios". Sin
  // toast de éxito, porque todavía no hay nada registrado; el estado lo
  // comunica la barra de cambios sin aplicar.
  // ───────────────────────────────────────────────
  moverSeleccionadosAPermisibles() {
    if (this.selectedNoPermisibles.length === 0 || this.aplicando) return;
    const ids = new Set(this.selectedNoPermisibles.map(m => m.id));
    this.mensajesPermisibles = [...this.mensajesPermisibles, ...this.selectedNoPermisibles];
    this.mensajesNoPermisibles = this.mensajesNoPermisibles.filter(m => !ids.has(m.id));
    this.selectedNoPermisibles = [];
    this.errorAplicar = false;
    this.recalcularPendientes();
  }

  moverSeleccionadosANoPermisibles() {
    if (this.selectedPermisibles.length === 0 || this.aplicando) return;
    const ids = new Set(this.selectedPermisibles.map(m => m.id));
    this.mensajesNoPermisibles = [...this.mensajesNoPermisibles, ...this.selectedPermisibles];
    this.mensajesPermisibles = this.mensajesPermisibles.filter(m => !ids.has(m.id));
    this.selectedPermisibles = [];
    this.errorAplicar = false;
    this.recalcularPendientes();
  }

}
