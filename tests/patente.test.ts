import { describe, expect, it } from 'vitest';
import { calculatePatent, type PatentResult } from '../src/lib/calculators/patente';

function pesos(result: PatentResult, label: string) {
  const line = result.lines.find((item) => item.label === label);
  if (!line || !('amount' in line)) throw new Error(`Sin importe para ${label}`);
  return line.amount;
}

const example = {
  valuation: 10_000_000,
  year: 2024,
  displacementCc: 150,
} as const;

describe('calculadora de patente', () => {
  it('estima CABA para una valuación de $3.200.000', () => {
    const result = calculatePatent({
      jurisdiction: 'caba',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 109,
    });
    expect(result.kind).toBe('amount');
    expect(pesos(result, 'Impuesto (escala Art. 51)')).toBe(48_000);
    expect(pesos(result, 'Fondo Subte (+10%)')).toBe(4_800);
    expect(result.annual).toBe(52_800);
  });

  it('estima CABA $178.970 para una valuación de $10.000.000', () => {
    const result = calculatePatent({ jurisdiction: 'caba', ...example });
    expect(result.kind).toBe('amount');
    expect(pesos(result, 'Impuesto (escala Art. 51)')).toBe(162_700);
    expect(pesos(result, 'Fondo Subte (+10%)')).toBe(16_270);
    expect(result.annual).toBe(178_970);
    expect(result.warning).toMatch(/2026/);
  });

  it('aplica el mínimo anual de CABA cuando la escala da menos', () => {
    const result = calculatePatent({
      jurisdiction: 'caba',
      valuation: 100_000,
      year: 2020,
      displacementCc: 110,
    });
    expect(result.annual).toBe(11_600);
  });

  it('exime en CABA el modelo 2006 y la moto eléctrica', () => {
    const old = calculatePatent({
      jurisdiction: 'caba',
      valuation: 3_200_000,
      year: 2006,
      displacementCc: 150,
    });
    expect(old.kind).toBe('exempt');
    expect(old.message).toMatch(/2006/);

    const stillPays = calculatePatent({
      jurisdiction: 'caba',
      valuation: 3_200_000,
      year: 2007,
      displacementCc: 150,
    });
    expect(stillPays.kind).toBe('amount');

    const electric = calculatePatent({
      jurisdiction: 'caba',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 0,
    });
    expect(electric.kind).toBe('exempt');
    expect(electric.message).toMatch(/Art\. 430 inc\. 10/);
  });

  it('exime en Tucumán a las motos de hasta 125 cc', () => {
    for (const displacementCc of [110, 125]) {
      const result = calculatePatent({
        jurisdiction: 'tucuman',
        valuation: 3_200_000,
        year: 2024,
        displacementCc,
      });
      expect(result.kind).toBe('exempt');
      expect(result.annual).toBe(0);
      expect(result.message).toMatch(/125 cc/);
    }
  });

  it('cobra el 2% en Tucumán cuando la moto supera los 125 cc', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 126,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(64_000);
    expect(result.installments).toBe(1);
  });

  it('exime en Tucumán el modelo 2010 de más de 125 cc por antigüedad', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2010,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 307 inc\. 13 a\)/);
    expect(result.message).toMatch(/2010/);
    expect(result.warning).toBeUndefined();
  });

  it('no exime en Tucumán el modelo 2011 de más de 125 cc por antigüedad', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2011,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(64_000);
    expect(result.message).toBeUndefined();
    expect(result.warning).toBeUndefined();
  });

  it('sigue eximiendo en Tucumán hasta 125 cc aunque el modelo sea 2010', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2010,
      displacementCc: 125,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/125 cc/);
    expect(result.message).toMatch(/inc\. 12/);
  });

  it('cobra el 2% en Tucumán a una eléctrica de 15 años o menos', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2011,
      displacementCc: 0,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(64_000);
    expect(result.warning).toBeUndefined();
  });

  it('exime en Tucumán una eléctrica modelo 2010 sin avisar un tope de valor', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2010,
      displacementCc: 0,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 307 inc\. 13 a\)/);
    expect(result.warning).toBeUndefined();
  });

  it('explica el cobro municipal en la Provincia de Buenos Aires sin calcular un monto', () => {
    const result = calculatePatent({
      jurisdiction: 'buenos-aires',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 110,
    });
    expect(result.kind).toBe('municipal');
    expect(result.annual).toBeNull();
    expect(result.message).toMatch(/no ARBA/);
    expect(result.sourceLabel).toMatch(/2027/);
    expect(result.sourceUrl).toMatch(/normas\.gba\.gob\.ar/);
  });

  it('deja en próximamente a una provincia sin alícuota verificada', () => {
    const result = calculatePatent({
      jurisdiction: 'la-rioja',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 110,
    });
    expect(result.kind).toBe('soon');
    expect(result.annual).toBeNull();
  });

  it('avisa en Córdoba que el resultado es solo el impuesto provincial', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 4_000_000,
      year: 2024,
      displacementCc: 110,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(34_000);
    expect(result.warning).toMatch(/municipal/i);
  });

  it('estima Córdoba $85.000 para el ejemplo de $10.000.000', () => {
    const result = calculatePatent({ jurisdiction: 'cordoba', ...example });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(85_000);
  });

  it('no estima una moto eléctrica en Córdoba', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 4_000_000,
      year: 2024,
      displacementCc: 0,
    });
    expect(result.kind).toBe('unconfirmed');
    expect(result.annual).toBeNull();
  });

  it('exime en Córdoba la valuación de exactamente $3.330.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 3_330_000,
      year: 2024,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 305 inc\. 4/);
    expect(result.message).toMatch(/Art\. 58 de la Ley 11\.208/);
  });

  it('no exime en Córdoba por valuación cuando supera $3.330.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 3_330_001,
      year: 2024,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(28_305);
    expect(result.warning).toMatch(/municipal/i);
    expect(result.message ?? '').not.toMatch(/305/);
  });

  it('exime en Córdoba una eléctrica cuya valuación no supera $3.330.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 3_330_000,
      year: 2024,
      displacementCc: 0,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 305 inc\. 4/);
    expect(result.message).toMatch(/Art\. 58 de la Ley 11\.208/);
  });

  it('mantiene en Córdoba la exención por modelo del Art. 57 hasta 2022', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 4_000_000,
      year: 2022,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 57/);
  });

  it('cobra en Córdoba un modelo 2022 si la valuación llega a $21.340.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 21_340_000,
      year: 2022,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(216_940);
  });

  it('estima Santa Fe $200.000 para el ejemplo de $10.000.000', () => {
    const result = calculatePatent({ jurisdiction: 'santa-fe', ...example });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(200_000);
    expect(result.warning).toMatch(/20%/);
  });

  it('aplica el mínimo de Santa Fe con el módulo tributario de $17', () => {
    const result = calculatePatent({
      jurisdiction: 'santa-fe',
      valuation: 100_000,
      year: 2024,
      displacementCc: 150,
    });
    expect(result.annual).toBe(10_200);
  });

  it('exime en Santa Fe una moto de 150 cc modelo 2011 y cobra el fijo a una de más de 150 cc', () => {
    const small = calculatePatent({
      jurisdiction: 'santa-fe',
      valuation: 2_000_000,
      year: 2011,
      displacementCc: 150,
    });
    expect(small.kind).toBe('exempt');

    const larger = calculatePatent({
      jurisdiction: 'santa-fe',
      valuation: 2_000_000,
      year: 2011,
      displacementCc: 200,
    });
    expect(larger.kind).toBe('amount');
    expect(larger.annual).toBe(8_500);
  });

  it('estima Mendoza $160.000 para el ejemplo de $10.000.000', () => {
    const result = calculatePatent({ jurisdiction: 'mendoza', ...example });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(160_000);
    expect(result.lines.some((line) => line.label === 'Pago Único Liberatorio (PUL)')).toBe(true);
  });

  it('acepta en Mendoza un modelo 2027 y deja sin confirmar un modelo 1999', () => {
    const current = calculatePatent({
      jurisdiction: 'mendoza',
      valuation: 7_739_000,
      year: 2027,
      displacementCc: 150,
    });
    expect(current.kind).toBe('amount');
    expect(current.annual).toBe(116_085);

    const old = calculatePatent({
      jurisdiction: 'mendoza',
      valuation: 7_739_000,
      year: 1999,
      displacementCc: 150,
    });
    expect(old.kind).toBe('unconfirmed');
    expect(old.message).toMatch(/2000–2027/);
  });

  it('no ofrece el pago único de Mendoza a un modelo 2005', () => {
    const result = calculatePatent({
      jurisdiction: 'mendoza',
      valuation: 8_000_000,
      year: 2005,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.lines.some((line) => line.label === 'Pago Único Liberatorio (PUL)')).toBe(false);
  });

  it('estima Catamarca $200.000 para el ejemplo de $10.000.000', () => {
    const result = calculatePatent({ jurisdiction: 'catamarca', ...example });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(200_000);
    expect(result.installments).toBe(12);
    expect(result.warning).toMatch(/30,8%/);
  });

  it('aplica el mínimo de Catamarca y exime el modelo 2006', () => {
    const minimum = calculatePatent({
      jurisdiction: 'catamarca',
      valuation: 100_000,
      year: 2024,
      displacementCc: 150,
    });
    expect(minimum.annual).toBe(17_527);

    const exempt = calculatePatent({
      jurisdiction: 'catamarca',
      valuation: 3_200_000,
      year: 2006,
      displacementCc: 150,
    });
    expect(exempt.kind).toBe('exempt');
    expect(exempt.message).toMatch(/2006/);

    const pays = calculatePatent({
      jurisdiction: 'catamarca',
      valuation: 3_200_000,
      year: 2007,
      displacementCc: 150,
    });
    expect(pays.kind).toBe('amount');
    expect(pays.annual).toBe(64_000);
  });

  it('estima Tucumán $200.000 para el ejemplo de $10.000.000 y 150 cc', () => {
    const result = calculatePatent({ jurisdiction: 'tucuman', ...example });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(200_000);
  });
});
