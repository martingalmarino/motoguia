import { fold } from '../format';

export const SIN_DATO = 'No informado';
export const SIN_LOCALIDAD = '__sin_localidad__';
export const ETIQUETA_SIN_LOCALIDAD = 'Sin localidad informada';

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

const EXTENSION = /\s+int\b/i;
const SEPARADOR_DURO = /\s*(?:\/+|\||\by\b)\s*/gi;

/**
 * Parte un teléfono en enlaces tel:.
 * Separa por espacio cuando cada parte tiene 6 o más dígitos y corta en "int".
 * Si el número que sigue a "/", "-" o espacio tiene el mismo largo que la parte
 * local del anterior, hereda su código de área. Sin ese código no hay enlace.
 * "3492/429482" (sin espacios, 10 dígitos al unirlo) es un solo número.
 * En CABA y Buenos Aires, un número de exactamente 8 dígitos se enlaza con +5411.
 */
export function partesTelefono(value: string, provincia?: string | null): ParteTelefono[] {
  const corte = EXTENSION.exec(value);
  const cuerpo = corte ? value.slice(0, corte.index) : value;
  const extension = corte ? value.slice(corte.index) : '';
  if (/^\d+\/\d+$/.test(cuerpo) && digitosDe(cuerpo).length === 10) {
    const partes: ParteTelefono[] = [{ text: cuerpo, tel: digitosDe(cuerpo) }];
    if (extension) partes.push({ text: extension, tel: null });
    return partes;
  }
  if (tokenMixto(cuerpo)) return [{ text: value, tel: null }];

  const partes = partirCuerpo(cuerpo, provincia);
  if (extension) partes.push({ text: extension, tel: null });
  if (!partes.some((parte) => parte.tel)) return [{ text: value, tel: null }];

  const unidas = unirTextos(partes);
  if (unidas.map((parte) => parte.text).join('') !== value) return [{ text: value, tel: null }];
  return unidas;
}

/** Misma localidad aunque cambien mayúsculas o acentos. El vacío queda en el filtro. */
export function claveLocalidad(nombre: string | null | undefined): string {
  if (nombre == null || nombre.trim() === '') return SIN_LOCALIDAD;
  return fold(nombre).replace(/\s+/g, ' ');
}

/** La etiqueta del filtro es la variante que más se repite. */
export function varianteMasFrecuente(conteo: ReadonlyMap<string, number>): string {
  let mejor = '';
  let mejorCantidad = -1;
  let mejorPuntaje = -1;
  for (const [variante, cantidad] of conteo) {
    const puntaje = puntajeVariante(variante);
    if (cantidad > mejorCantidad || (cantidad === mejorCantidad && puntaje > mejorPuntaje)) {
      mejor = variante;
      mejorCantidad = cantidad;
      mejorPuntaje = puntaje;
    }
  }
  return mejor;
}

function puntajeVariante(texto: string): number {
  const minuscula = texto !== texto.toUpperCase() ? 2 : 0;
  const acento = /[^\u0000-\u007f]/.test(texto) ? 1 : 0;
  return minuscula + acento;
}

function digitosDe(texto: string): string {
  return texto.replace(/\D/g, '');
}

function esParentesis(texto: string): boolean {
  return /^\([^)]*\)$/.test(texto) && !/[a-z]/i.test(texto);
}

function esPrefijo(texto: string): boolean {
  return esParentesis(texto) || digitosDe(texto).length < 6;
}

function esLargo(texto: string): boolean {
  return !esParentesis(texto) && digitosDe(texto).length >= 6;
}

function tokenMixto(texto: string): boolean {
  return [...texto.matchAll(/\S+/g)].some((token) => /[a-z]/i.test(token[0]) && /\d/.test(token[0]));
}

function unirTextos(partes: ParteTelefono[]): ParteTelefono[] {
  const unidas: ParteTelefono[] = [];
  for (const parte of partes) {
    if (!parte.text) continue;
    const previa = unidas.at(-1);
    if (previa && previa.tel === null && parte.tel === null) previa.text += parte.text;
    else unidas.push({ ...parte });
  }
  return unidas;
}

type BaseNumero = { text: string; digits: string };

function areaDe(anterior: string, corto: number): string | null {
  if (corto < 4 || corto > 8) return null;
  const texto = anterior.trim();
  const digitos = digitosDe(texto);
  const parentesis = texto.match(/\((\d{2,5})\)/);
  if (parentesis) {
    const area = parentesis[1];
    const indice = digitos.indexOf(area);
    if (indice >= 0 && indice <= 3 && digitos.slice(indice + area.length).length === corto) {
      return digitos.slice(0, indice + area.length);
    }
    return null;
  }
  const prefijo = texto.match(/^(\d{2,5})[\s.\-]/);
  if (prefijo && digitos.startsWith(prefijo[1])) {
    const local = digitos.slice(prefijo[1].length);
    if (local.length === corto) return prefijo[1];
    return null;
  }
  if (corto === 8 && digitos.length === 10 && digitos.startsWith('11')) return '11';
  if (corto === 8 && digitos.length === 11 && digitos.startsWith('011')) return '011';
  return null;
}

function rayaSepara(izquierda: string, derecha: string): boolean {
  if (digitosDe(izquierda).length < 6 || digitosDe(derecha).length < 6) return false;
  const tokens = [...izquierda.matchAll(/\S+/g)].map((token) => token[0]);
  let cola = 0;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i];
    const cantidad = digitosDe(token).length;
    if (!esParentesis(token) && cantidad >= 6) return cola === 0;
    cola += cantidad;
  }
  return true;
}

type Trozo = { kind: 'num' | 'sep'; text: string; corto: boolean };

function partirEnTrozos(cuerpo: string): Trozo[] {
  const separadores: { start: number; end: number; text: string; corto: boolean }[] = [];
  for (const match of cuerpo.matchAll(new RegExp(SEPARADOR_DURO.source, 'gi'))) {
    const text = match[0];
    separadores.push({
      start: match.index ?? 0,
      end: (match.index ?? 0) + text.length,
      text,
      corto: text.includes('/'),
    });
  }
  for (const match of cuerpo.matchAll(/ - /g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const izquierda = segmentoAntes(cuerpo, start, separadores);
    const derecha = segmentoDespues(cuerpo, end, separadores);
    if (rayaSepara(izquierda, derecha)) {
      separadores.push({ start, end, text: match[0], corto: true });
      separadores.sort((a, b) => a.start - b.start);
    }
  }
  const limpios: typeof separadores = [];
  for (const separador of separadores) {
    const previo = limpios.at(-1);
    if (previo && separador.start < previo.end) continue;
    limpios.push(separador);
  }
  const trozos: Trozo[] = [];
  let cursor = 0;
  let corto = false;
  for (const separador of limpios) {
    if (separador.start > cursor) trozos.push({ kind: 'num', text: cuerpo.slice(cursor, separador.start), corto });
    trozos.push({ kind: 'sep', text: separador.text, corto: false });
    corto = separador.corto;
    cursor = separador.end;
  }
  if (cursor < cuerpo.length) trozos.push({ kind: 'num', text: cuerpo.slice(cursor), corto });
  return trozos;
}

function segmentoAntes(texto: string, indice: number, separadores: { end: number }[]): string {
  let desde = 0;
  for (const separador of separadores) {
    if (separador.end <= indice && separador.end > desde) desde = separador.end;
  }
  return texto.slice(desde, indice);
}

function segmentoDespues(texto: string, indice: number, separadores: { start: number }[]): string {
  let hasta = texto.length;
  for (const separador of separadores) {
    if (separador.start >= indice && separador.start < hasta) hasta = separador.start;
  }
  return texto.slice(indice, hasta);
}

function etiquetasYNumeros(texto: string): { kind: 'label' | 'num'; text: string }[] {
  if (!/[a-z]/i.test(texto)) return [{ kind: 'num', text: texto }];
  const partes: { kind: 'label' | 'num'; text: string }[] = [];
  const letras = /[A-Za-zÁÉÍÓÚáéíóúÑñ][A-Za-zÁÉÍÓÚáéíóúÑñ.]*:?/g;
  let cursor = 0;
  for (const match of texto.matchAll(letras)) {
    const inicio = match.index ?? 0;
    if (inicio > cursor) partes.push({ kind: 'num', text: texto.slice(cursor, inicio) });
    partes.push({ kind: 'label', text: match[0] });
    cursor = inicio + match[0].length;
  }
  if (cursor < texto.length) partes.push({ kind: 'num', text: texto.slice(cursor) });
  return partes;
}

type Grupo = { text: string; digits: string; sep?: boolean; rawStart: number; rawEnd: number };

function gruposPorEspacio(texto: string): Grupo[] {
  const tokens = [...texto.matchAll(/\S+/g)];
  const grupos: Grupo[] = [];
  let i = 0;
  while (i < tokens.length) {
    while (i < tokens.length && digitosDe(tokens[i][0]).length === 0 && !esParentesis(tokens[i][0])) i++;
    if (i >= tokens.length) break;
    const desde = i;
    if (esPrefijo(tokens[i][0])) {
      while (i < tokens.length && esPrefijo(tokens[i][0])) i++;
      if (i < tokens.length && esLargo(tokens[i][0])) i++;
    } else {
      i++;
    }
    while (i < tokens.length && esPrefijo(tokens[i][0])) {
      let k = i;
      while (k < tokens.length && esPrefijo(tokens[k][0])) k++;
      if (k < tokens.length && esLargo(tokens[k][0])) break;
      i = k;
    }
    const inicio = tokens[desde].index ?? 0;
    const ultimo = tokens[i - 1];
    const fin = (ultimo.index ?? 0) + ultimo[0].length;
    const slice = texto.slice(inicio, fin);
    const raya = slice.match(/^(\d{6,})-(\d{6,})$/);
    if (raya && i - desde === 1) {
      const corte = inicio + raya[1].length;
      grupos.push({ text: raya[1], digits: raya[1], rawStart: inicio, rawEnd: corte });
      grupos.push({ text: '-', sep: true, digits: '', rawStart: corte, rawEnd: corte + 1 });
      grupos.push({ text: raya[2], digits: raya[2], rawStart: corte + 1, rawEnd: fin });
    } else {
      grupos.push({ text: slice, digits: digitosDe(slice), rawStart: inicio, rawEnd: fin });
    }
  }
  return grupos;
}

function provinciaConArea11(provincia: string | null | undefined): boolean {
  return provincia === 'caba' || provincia === 'buenos-aires';
}

function resolverGrupo(
  grupo: Grupo,
  sigue: boolean,
  base: { actual: BaseNumero | null },
  provincia?: string | null,
): ParteTelefono {
  const cantidad = grupo.digits.length;
  if (cantidad < 6 || cantidad > 15) return { text: grupo.text, tel: null };
  if (sigue && cantidad < 10 && base.actual) {
    const area = areaDe(base.actual.text, cantidad);
    if (area && area.length + cantidad >= 10 && area.length + cantidad <= 15) {
      return { text: grupo.text, tel: area + grupo.digits };
    }
    return enlaceOchoDigitos(grupo, provincia);
  }
  if (cantidad >= 10) {
    base.actual = { text: grupo.text, digits: grupo.digits };
    return { text: grupo.text, tel: grupo.digits };
  }
  return enlaceOchoDigitos(grupo, provincia);
}

/** En CABA y Buenos Aires, 8 dígitos son la parte local: el enlace lleva +5411. */
function enlaceOchoDigitos(grupo: Grupo, provincia?: string | null): ParteTelefono {
  if (grupo.digits.length === 8 && provinciaConArea11(provincia)) {
    return { text: grupo.text, tel: `+5411${grupo.digits}` };
  }
  return { text: grupo.text, tel: null };
}

function emitirGrupos(
  texto: string,
  corto: boolean,
  base: { actual: BaseNumero | null },
  partes: ParteTelefono[],
  provincia?: string | null,
): void {
  const grupos = gruposPorEspacio(texto);
  let cursor = 0;
  let sigue = corto;
  for (const grupo of grupos) {
    if (grupo.rawStart > cursor) partes.push({ text: texto.slice(cursor, grupo.rawStart), tel: null });
    if (grupo.sep) {
      partes.push({ text: grupo.text, tel: null });
      sigue = true;
    } else {
      partes.push(resolverGrupo(grupo, sigue, base, provincia));
      if (digitosDe(grupo.text).length >= 6) sigue = base.actual !== null;
    }
    cursor = grupo.rawEnd;
  }
  if (cursor < texto.length) partes.push({ text: texto.slice(cursor), tel: null });
}

function partirCuerpo(cuerpo: string, provincia?: string | null): ParteTelefono[] {
  const partes: ParteTelefono[] = [];
  const base: { actual: BaseNumero | null } = { actual: null };
  for (const trozo of partirEnTrozos(cuerpo)) {
    if (trozo.kind === 'sep') {
      partes.push({ text: trozo.text, tel: null });
      continue;
    }
    for (const sub of etiquetasYNumeros(trozo.text)) {
      if (sub.kind === 'label') partes.push({ text: sub.text, tel: null });
      else emitirGrupos(sub.text, trozo.corto, base, partes, provincia);
    }
  }
  return partes;
}
