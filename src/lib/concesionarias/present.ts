export const SIN_DATO = 'No informado';
export const SIN_LOCALIDAD = '__sin_localidad__';

/** Una provincia entra al índice de Google solo con esta cantidad de locales. */
export const MIN_LOCALES_PROVINCIA_INDEX = 5;
/** Una marca entra al índice de Google solo con esta cantidad de locales. */
export const MIN_LOCALES_MARCA_INDEX = 10;
/** La combinación marca + provincia se publica solo desde esta cantidad. */
export const MIN_LOCALES_COMBO = 3;

export function provinciaSeIndexa(cantidad: number): boolean {
  return cantidad >= MIN_LOCALES_PROVINCIA_INDEX;
}

export function marcaSeIndexa(cantidad: number): boolean {
  return cantidad >= MIN_LOCALES_MARCA_INDEX;
}

export function comboSePublica(cantidad: number): boolean {
  return cantidad >= MIN_LOCALES_COMBO;
}

export function textoPublico(value: string | null | undefined): string {
  if (value == null) return SIN_DATO;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : SIN_DATO;
}

export function tituloLocal(nombre: string | null, marca: string, localidad: string | null): string {
  if (nombre != null && nombre.trim()) return nombre.trim();
  return `Punto de venta ${marca} en ${textoPublico(localidad)}`;
}

export function fechaCorta(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function cuentaLocales(cantidad: number): string {
  return cantidad === 1 ? '1 local' : `${cantidad} locales`;
}

const ORDEN_SERVICIOS = ['ventas', 'service', 'repuestos'] as const;
const ETIQUETA_SERVICIO: Record<string, string> = {
  ventas: 'Ventas',
  service: 'Service',
  repuestos: 'Repuestos',
};

export function textoServicios(servicios: readonly string[]): string {
  if (servicios.length === 0) return SIN_DATO;
  const ordenados = [...servicios].sort((a, b) => {
    const ia = ORDEN_SERVICIOS.indexOf(a as (typeof ORDEN_SERVICIOS)[number]);
    const ib = ORDEN_SERVICIOS.indexOf(b as (typeof ORDEN_SERVICIOS)[number]);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return ordenados.map((item) => ETIQUETA_SERVICIO[item] ?? item).join(', ');
}

export type ParteTelefono = { text: string; tel: string | null };

const TELEFONO_LARGO = /\(?\+?\d(?:[\d\s().-]*\d){5,}\)?/g;

/**
 * Parte un teléfono en enlaces tel:.
 * Si hay dos o más números largos, cada uno es un enlace y el resto queda como texto.
 * Si hay uno solo, el texto completo es un enlace con todos los dígitos (incluye internos cortos).
 */
export function partesTelefono(value: string): ParteTelefono[] {
  const matches = [...value.matchAll(new RegExp(TELEFONO_LARGO.source, 'g'))];
  if (matches.length >= 2) {
    const parts: ParteTelefono[] = [];
    let last = 0;
    for (const match of matches) {
      const start = match.index ?? 0;
      if (start > last) parts.push({ text: value.slice(last, start), tel: null });
      const text = match[0];
      const tel = text.replace(/\D/g, '');
      parts.push({ text, tel: tel.length >= 6 ? tel : null });
      last = start + text.length;
    }
    if (last < value.length) parts.push({ text: value.slice(last), tel: null });
    return parts;
  }
  const digits = value.replace(/\D/g, '');
  if (digits.length >= 6) return [{ text: value, tel: digits }];
  return [{ text: value, tel: null }];
}
