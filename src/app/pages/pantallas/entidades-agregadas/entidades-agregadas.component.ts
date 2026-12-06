import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { InputTextModule } from 'primeng/inputtext';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { ChipModule } from 'primeng/chip';
import { MessageModule } from 'primeng/message';
import { MessageService } from 'primeng/api';

import { AppBreadcrumbComponent } from '../../../components/app-breadcrumb/app-breadcrumb.component';
import { DirectorioEntidadesComponent } from '../../../components/directorio-entidades/directorio-entidades.component';
import { DirectorioEntidadesMultipleComponent } from '../../../components/directorio-entidades-multiple/directorio-entidades-multiple.component';
import { Entidad } from '../../../components/directorio-entidades/directorio-entidades.component';

/**
 * Pantalla "Entidades agregadas".
 *
 * Flujo (gating Entidad → Categoría → Gestionar):
 *   1. El usuario elige una Entidad principal (obligatorio, selección única).
 *   2. Al elegirla se habilita la Categoría (obligatorio).
 *   3. Con Entidad + Categoría se habilita "Gestión de entidades agregadas", que
 *      abre el directorio de selección múltiple con las agregadas marcadas.
 *      Marcar agrega y desmarcar retira; los cambios se aplican al aceptar.
 *   4. La pantalla muestra el listado de entidades agregadas, solo de consulta.
 *
 * Reúso de modales (decisión: un solo componente por tipo + flags):
 *   - <app-directorio-entidades> (selección única) para la Entidad principal.
 *   - <app-directorio-entidades-multiple> (selección múltiple) para las
 *     entidades agregadas; al reabrir refleja lo ya seleccionado.
 *   Ambos directorios quedan intactos para el wizard de Formularios.
 *
 * Casos de demostración (HU-ENT-027). En producción los determina el backend:
 *   • Tipo L: su entidad se carga sola (campo bloqueado). Variantes: válida,
 *     no válida (escenario 4: inactiva o no vigente, no agregadora, sin ámbito
 *     vigente → alerta y filtros inhabilitados) y sin categorías (escenario 8).
 *   • Tipo C o E: eligen la entidad del Directorio de Entidades (HU-ENT-028).
 *   • Tipo A: sin entidades disponibles (escenario 13).
 *   • Resultado al aceptar (escenarios 10 y 15): todo aplicado, falla parcial
 *     o falla total.
 *   • Consulta del directorio (HU-ENT-029, escenario 15): normal o con error.
 */
type TipoUsuario = 'L' | 'L_INACTIVA' | 'L_NO_AGREGADORA' | 'L_SIN_AMBITO' | 'L_SIN_CATEGORIAS' | 'C' | 'A';
type ResultadoDemo = 'ok' | 'parcial' | 'total';

@Component({
  selector: 'app-entidades-agregadas',
  standalone: true,
  imports: [
    CommonModule, FormsModule,
    ButtonModule, SelectModule, TableModule, TagModule, ToastModule, TooltipModule,
    InputTextModule, IconFieldModule, InputIconModule, ChipModule, MessageModule,
    AppBreadcrumbComponent, DirectorioEntidadesComponent, DirectorioEntidadesMultipleComponent,
  ],
  providers: [MessageService],
  templateUrl: './entidades-agregadas.component.html',
  styleUrl: './entidades-agregadas.component.scss',
})
export class EntidadesAgregadasComponent {
  /** Catálogo de categorías (alineado con la pantalla de Gestión de Formularios). */
  readonly categoriaOptions = [
    { label: 'INFORMACIÓN CONTABLE PÚBLICA CONVERGENCIA', value: 'ICP' },
    { label: 'INFORMACIÓN PRESUPUESTAL', value: 'IP' },
    { label: 'INFORMACIÓN FINANCIERA', value: 'IF' },
    { label: 'CONTROL INTERNO CONTABLE', value: 'CIC' },
    { label: 'CGR PRESUPUESTAL', value: 'CGR' },
    { label: 'FUT GASTOS DE FUNCIONAMIENTO', value: 'FUT_GF' },
    { label: 'FUT GASTOS DE INVERSIÓN', value: 'FUT_GI' },
    { label: 'FUT INGRESOS', value: 'FUT_ING' },
  ];

  // ── Tipo de usuario (mock de demostración) ──
  /** Entidad local activa cargada por defecto para el tipo L. */
  readonly entidadLocalPorDefecto: Entidad = {
    codigo: '110100000', nit: '830.000.000-0',
    razonSocial: 'Contaduría General de la Nación',
    departamento: 'Bogotá D.C.', municipio: 'Bogotá D.C.', estado: 'Activo',
  };
  readonly tiposUsuarioOptions = [
    { label: 'Tipo L · Entidad válida', value: 'L' },
    { label: 'Tipo L · Entidad inactiva o no vigente', value: 'L_INACTIVA' },
    { label: 'Tipo L · Entidad no agregadora', value: 'L_NO_AGREGADORA' },
    { label: 'Tipo L · Entidad sin ámbito vigente', value: 'L_SIN_AMBITO' },
    { label: 'Tipo L · Entidad sin categorías habilitadas', value: 'L_SIN_CATEGORIAS' },
    { label: 'Tipo C o E · Selecciona del directorio', value: 'C' },
    { label: 'Tipo A · Sin entidades disponibles', value: 'A' },
  ];
  tipoUsuario: TipoUsuario = 'L';

  /** Alerta del escenario 4 por cada condición no cumplida (tipo L). */
  private readonly alertasEntidad: Partial<Record<TipoUsuario, string>> = {
    L_INACTIVA: 'Su entidad está inactiva o no vigente. No es posible configurar entidades agregadas.',
    L_NO_AGREGADORA: 'Su entidad no está configurada como agregadora. No es posible configurar entidades agregadas.',
    L_SIN_AMBITO: 'Su entidad no tiene un ámbito vigente. No es posible configurar entidades agregadas.',
  };

  /** Alerta de la entidad de contexto (null si es válida para operar). */
  get alertaEntidad(): string | null {
    return this.alertasEntidad[this.tipoUsuario] ?? null;
  }

  /** Categorías vigentes de la entidad: ninguna en el caso del escenario 8. */
  get categoriasEntidad() {
    return this.tipoUsuario === 'L_SIN_CATEGORIAS' ? [] : this.categoriaOptions;
  }

  /** Resultado simulado al aceptar el modal (escenarios 10 y 15). */
  readonly resultadoOptions = [
    { label: 'Se aplican todos los cambios', value: 'ok' },
    { label: 'Falla parcial', value: 'parcial' },
    { label: 'Falla total', value: 'total' },
  ];
  resultadoDemo: ResultadoDemo = 'ok';

  /** Consulta del directorio de agregadas (HU-ENT-029, escenario 15). */
  readonly consultaOptions = [
    { label: 'Consulta normal', value: false },
    { label: 'Consulta con error (falla la primera vez)', value: true },
  ];
  errorConsultaDemo = false;

  /** Alerta visible del resultado de aplicar los cambios (falla parcial o total). */
  alertaResultado: { severity: 'warn' | 'error'; texto: string } | null = null;

  /**
   * True cuando el usuario no elige entidad: el campo va bloqueado y el
   * directorio no se abre. Por razones opuestas en cada caso — el local ya
   * tiene la suya, el analista no tiene ninguna—, pero el campo se comporta
   * igual: no se toca.
   */
  get entidadFija(): boolean {
    return this.tipoUsuario !== 'C';
  }

  /** True cuando el tipo activo no tiene ninguna entidad que operar. */
  get sinEntidadAsociada(): boolean {
    return this.tipoUsuario === 'A';
  }

  /** Entidad que corresponde al tipo activo (`null` = no tiene o la elige él). */
  private get entidadDelTipo(): Entidad | null {
    if (this.tipoUsuario === 'A' || this.tipoUsuario === 'C') return null;
    return this.tipoUsuario === 'L_INACTIVA'
      ? { ...this.entidadLocalPorDefecto, estado: 'Inactivo' }
      : this.entidadLocalPorDefecto;
  }

  /**
   * Por qué la Categoría está bloqueada. Con el analista no sirve el "seleccione
   * una entidad primero": no puede seleccionarla, no tiene ninguna.
   */
  get ayudaCategoria(): string {
    if (this.alertaEntidad) return 'La entidad no es válida para operar';
    if (this.entidadSeleccionada && !this.categoriasEntidad.length) return 'La entidad no tiene categorías habilitadas';
    if (this.entidadSeleccionada) return '';
    return this.sinEntidadAsociada
      ? 'Su usuario no tiene una entidad asociada'
      : 'Seleccione una entidad primero';
  }

  // Paso 1 — Filtros (Entidad principal + Categoría)
  selectedEntidad: Entidad | null = this.entidadLocalPorDefecto;
  entidadDirectorioVisible = false;
  selectedCategoria = '';

  /** Estado del acordeón de filtros y de la búsqueda aplicada. */
  filtersCollapsed = false;
  busquedaAplicada = false;

  // Paso 2 — Entidades agregadas (selección múltiple)
  directorioVisible = false;
  entidadesSeleccionadas: Entidad[] = [];

  constructor(private readonly messages: MessageService) {}

  /** True cuando hay una Entidad principal elegida (habilita la Categoría). */
  get entidadSeleccionada(): boolean {
    return !!this.selectedEntidad;
  }

  /** Entidad válida para operar: seleccionada, sin alerta y con categorías. */
  get categoriaHabilitada(): boolean {
    return this.entidadSeleccionada && !this.alertaEntidad && this.categoriasEntidad.length > 0;
  }

  /** True cuando hay una categoría elegida. */
  get categoriaSeleccionada(): boolean {
    return !!this.selectedCategoria;
  }

  /** Filtros obligatorios completos → habilita "Buscar". */
  get filtrosValidos(): boolean {
    return this.categoriaHabilitada && this.categoriaSeleccionada;
  }

  /** N.º de filtros con valor (para el resumen del toggle). */
  get activeFilterCount(): number {
    return (this.entidadSeleccionada ? 1 : 0) + (this.categoriaSeleccionada ? 1 : 0);
  }

  /** "Gestión de entidades agregadas" se habilita tras una búsqueda aplicada. */
  get puedeAsignar(): boolean {
    return this.busquedaAplicada;
  }

  get categoriaLabel(): string {
    return this.categoriaOptions.find(o => o.value === this.selectedCategoria)?.label ?? '';
  }

  /** Texto del campo de Entidad: siempre «código · razón social» (vacío si no hay selección). */
  get entidadLabel(): string {
    return this.selectedEntidad
      ? `${this.selectedEntidad.codigo} · ${this.selectedEntidad.razonSocial}`
      : '';
  }

  /**
   * Resuelve la Entidad según el tipo de usuario (mock):
   *   L y A → la traen resuelta; C/E → la eligen del directorio.
   * Cambiar de tipo reinicia categoría, búsqueda y listado.
   */
  onTipoUsuarioChange(): void {
    this.selectedCategoria = '';
    this.invalidarBusqueda();
    this.entidadDirectorioVisible = false;
    this.selectedEntidad = this.entidadDelTipo;
  }

  abrirDirectorioEntidad(): void {
    // Local y analista no eligen entidad: la suya viene resuelta por la sesión.
    if (this.entidadFija) return;
    this.entidadDirectorioVisible = true;
  }

  /** Al editar un filtro, la búsqueda previa deja de ser válida y se vacía la lista. */
  private invalidarBusqueda(): void {
    this.busquedaAplicada = false;
    this.alertaResultado = null;
    this.entidadesSeleccionadas = [];
  }

  /** Limpia la Entidad principal y, en cascada, Categoría, búsqueda y listado. */
  limpiarEntidad(): void {
    this.selectedEntidad = null;
    this.selectedCategoria = '';
    this.invalidarBusqueda();
  }

  /** Al cambiar la Entidad se reinicia Categoría, búsqueda y lista (dependen de ella). */
  onEntidadSeleccionada(entidad: Entidad): void {
    this.selectedEntidad = entidad;
    this.selectedCategoria = '';
    this.invalidarBusqueda();
  }

  /** Al cambiar de categoría se invalida la búsqueda (las entidades aplican por categoría). */
  onCategoriaChange(): void {
    this.invalidarBusqueda();
  }

  /**
   * Agregadas vigentes de ejemplo (mock): una activa y una inactiva, para que la
   * grilla no salga vacía y se pueda demostrar el retiro de una inactiva.
   * Los códigos existen en el mock del directorio múltiple.
   */
  private readonly agregadasMock: Entidad[] = [
    { codigo: '210111001', nit: '800.123.456-1', razonSocial: 'Municipio de Leticia', departamento: 'Amazonas', municipio: 'Leticia', estado: 'Activo' },
    { codigo: '210111076', nit: '800.345.678-3', razonSocial: 'Municipio de Puerto Nariño', departamento: 'Amazonas', municipio: 'Puerto Nariño', estado: 'Inactivo' },
  ];

  /** Contexto aplicado (entidad|categoría): si cambia, el directorio se abre limpio. */
  get contextoDirectorio(): string {
    return this.busquedaAplicada ? `${this.selectedEntidad?.codigo ?? ''}|${this.selectedCategoria}` : '';
  }

  /** Aplica los filtros: carga las agregadas vigentes y colapsa el panel para dar alto a la tabla. */
  buscar(): void {
    if (!this.filtrosValidos) return;
    this.busquedaAplicada = true;
    this.entidadesSeleccionadas = this.agregadasMock
      .filter(e => e.codigo !== this.selectedEntidad?.codigo);
    this.filtersCollapsed = true;
  }

  /** Limpia los filtros y reabre el panel. Los tipos con entidad fija (L y A)
      conservan la suya: no es un filtro que puedan cambiar. */
  limpiarFiltros(): void {
    this.selectedEntidad = this.entidadDelTipo;
    this.selectedCategoria = '';
    this.invalidarBusqueda();
    this.filtersCollapsed = false;
  }

  abrirDirectorio(): void {
    if (!this.puedeAsignar) return;
    this.directorioVisible = true;
  }

  /**
   * Aplica los cambios del directorio al aceptar: las marcadas que no estaban
   * agregadas se agregan (registro nuevo) y las agregadas desmarcadas se
   * retiran (cierre de vigencia). Sin cambios no se registra nada.
   */
  onEntidadesSeleccionadas(entidades: Entidad[]): void {
    const antes = new Set(this.entidadesSeleccionadas.map(e => e.codigo));
    const despues = new Set(entidades.map(e => e.codigo));
    const altas = entidades.filter(e => !antes.has(e.codigo));
    const retiros = this.entidadesSeleccionadas.filter(e => !despues.has(e.codigo));
    const agregadas = altas.length;
    const retiradas = retiros.length;
    this.alertaResultado = null;

    if (!agregadas && !retiradas) {
      this.messages.add({
        severity: 'info', summary: 'Sin cambios',
        detail: 'No se registraron cambios en las entidades agregadas.', life: 4000,
      });
      return;
    }

    if (this.resultadoDemo === 'total') {
      this.alertaResultado = {
        severity: 'error',
        texto: 'No se pudieron aplicar los cambios: no se agregó ni se retiró ninguna entidad. Vuelva a intentarlo.',
      };
      return;
    }

    if (this.resultadoDemo === 'parcial') {
      // Falla una parte: los retiros si los hay; si no, las altas desde la
      // segunda (con una sola alta, falla esa).
      const fallanRetiros = retiros.length > 0;
      const altasOk = fallanRetiros ? altas : altas.length > 1 ? altas.slice(0, 1) : [];
      const noAplicadas = fallanRetiros ? retiros : altas.length > 1 ? altas.slice(1) : altas;
      if (noAplicadas.length) {
        this.entidadesSeleccionadas = [...this.entidadesSeleccionadas, ...altasOk];
        const nombres = noAplicadas.map(e => e.razonSocial).join(', ');
        const aplicado = altasOk.length
          ? `Se ${altasOk.length === 1 ? 'agregó' : 'agregaron'} ${altasOk.length} entidad${altasOk.length === 1 ? '' : 'es'}.`
          : 'No se agregaron entidades.';
        this.alertaResultado = {
          severity: 'warn',
          texto: `${aplicado} No se pudieron ${fallanRetiros ? 'retirar' : 'agregar'}: ${nombres}. Vuelva a abrir la gestión para reintentar.`,
        };
        return;
      }
    }

    this.entidadesSeleccionadas = [...entidades];
    const partes: string[] = [];
    if (agregadas) partes.push(`${agregadas} agregada${agregadas === 1 ? '' : 's'}`);
    if (retiradas) partes.push(`${retiradas} retirada${retiradas === 1 ? '' : 's'}`);
    this.messages.add({
      severity: 'success', summary: 'Entidades agregadas actualizadas',
      detail: `${partes.join(' y ')}.`, life: 4000,
    });
  }
}
