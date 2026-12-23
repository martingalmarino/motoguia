import { describe, expect, it } from 'vitest';
import {
  aliasLocalidad,
  coordsConfiables,
  limpiarRegistros,
  localidadCanonica,
  mapaCanonicos,
  normalizarWeb,
} from '../src/lib/concesionarias/normalizar';

describe('normalización de concesionarias', () => {
  it('unifica Córdoba capital y no mezcla ciudades distintas', () => {
    expect(aliasLocalidad('Ciudad de Córdoba', 'cordoba')).toBe('Córdoba');
    expect(aliasLocalidad('Córdoba - Capital', 'cordoba')).toBe('Córdoba');
    expect(aliasLocalidad('CORDOBA', 'cordoba')).toBe('CORDOBA');
    expect(aliasLocalidad('Villa María', 'cordoba')).toBe('Villa María');
    expect(aliasLocalidad('San Miguel de', 'tucuman')).toBe('San Miguel de Tucumán');
    expect(aliasLocalidad('Tucumán', 'tucuman')).toBe('Tucumán');
    expect(aliasLocalidad('Capital', 'santa-fe')).toBe('Santa Fe');
    expect(aliasLocalidad('Capital Federal', 'caba')).toBe('CABA');
    expect(aliasLocalidad('Acasusso', 'buenos-aires')).toBe('Acassuso');
    expect(aliasLocalidad('San Nicolás', 'buenos-aires')).toBe('San Nicolás');
  });

  it('elige la grafía con tildes y mayúsculas normales', () => {
    const filas = [
      { localidad: 'CORDOBA', provincia: 'cordoba' },
      { localidad: 'Córdoba', provincia: 'cordoba' },
      { localidad: 'Ciudad de Córdoba', provincia: 'cordoba' },
      { localidad: 'Córdoba - Capital', provincia: 'cordoba' },
      { localidad: 'Villa Maria', provincia: 'cordoba' },
      { localidad: 'Villa María', provincia: 'cordoba' },
    ];
    const mapa = mapaCanonicos(filas);
    expect(localidadCanonica('Ciudad de Córdoba', 'cordoba', mapa)).toBe('Córdoba');
    expect(localidadCanonica('CORDOBA', 'cordoba', mapa)).toBe('Córdoba');
    expect(localidadCanonica('Villa Maria', 'cordoba', mapa)).toBe('Villa María');
    const tildes = mapaCanonicos([
      { localidad: 'Bolivar', provincia: 'buenos-aires' },
      { localidad: 'Bolivar', provincia: 'buenos-aires' },
      { localidad: 'Bolívar', provincia: 'buenos-aires' },
    ]);
    expect(localidadCanonica('Bolivar', 'buenos-aires', tildes)).toBe('Bolívar');
  });

  it('saca el protocolo repetido y deja el interno', () => {
    expect(normalizarWeb('http://http://www.fullmotos.com')).toBe('http://www.fullmotos.com');
    expect(normalizarWeb('http://https://www.facebook.com/yamahapinamar')).toBe(
      'https://www.facebook.com/yamahapinamar',
    );
    expect(normalizarWeb('https://ejemplo.com')).toBe('https://ejemplo.com');
    expect(normalizarWeb(null)).toBeNull();
  });

  it('anula solo la coordenada por defecto del centro de Buenos Aires', () => {
    expect(coordsConfiables(-34.603722, -58.381592)).toEqual({ lat: null, lng: null });
    expect(coordsConfiables(-34.6037, -58.3816)).toEqual({ lat: -34.6037, lng: -58.3816 });
    expect(coordsConfiables(null, null)).toEqual({ lat: null, lng: null });
  });

  it('limpia localidad, web y coordenadas juntas', () => {
    const limpios = limpiarRegistros([
      {
        localidad: 'Córdoba - Capital',
        provincia: 'cordoba',
        web: 'http://http://www.aspensrl.com.ar',
        lat: -34.603722,
        lng: -58.381592,
      },
      {
        localidad: 'Córdoba',
        provincia: 'cordoba',
        web: 'https://ejemplo.com',
        lat: -31.4,
        lng: -64.2,
      },
    ]);
    expect(limpios[0]).toMatchObject({
      localidad: 'Córdoba',
      web: 'http://www.aspensrl.com.ar',
      lat: null,
      lng: null,
    });
    expect(limpios[1]?.localidad).toBe('Córdoba');
    expect(limpios[1]?.lat).toBe(-31.4);
  });
});
