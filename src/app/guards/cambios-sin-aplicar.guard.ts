import { CanDeactivateFn } from '@angular/router';

/** Pantalla que puede tener cambios sin aplicar al salir de la ruta. */
export interface ConCambiosSinAplicar {
  /** true = puede salir; una promesa permite preguntarle al usuario con un modal propio. */
  confirmarSalida(): boolean | Promise<boolean>;
}

/**
 * Advierte al salir de la ruta con cambios sin aplicar. La pantalla decide
 * cómo preguntar (modal del DS), el guard sólo espera la respuesta.
 */
export const cambiosSinAplicarGuard: CanDeactivateFn<ConCambiosSinAplicar> =
  (componente) => componente.confirmarSalida();
