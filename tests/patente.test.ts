import { describe, expect, it } from 'vitest';
import { calculatePatent, type PatentResult } from '../src/lib/calculators/patente';

function pesos(result: PatentResult, label: string) {
  const line = result.lines.find((item) => item.label === label);
  if (!line || !('amount' in line)) throw new Error(`Sin importe para ${label}`);
  return line.amount;
}

describe('calculadora de patente', () => {
  it('estima CABA para una valuación de $3.200.000', () => {
    const result = calculatePatent({
      jurisdiction: 'caba',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 109,
    });
    expect(result.kind).toBe('amount');
    expect(pesos(result, 'Impuesto (escala Art. 50)')).toBe(51_200);
    expect(pesos(result, 'Fondo Subte (+10%)')).toBe(5_120);
    expect(result.annual).toBe(56_320);
  });

  it('aplica el mínimo anual de CABA cuando la escala da menos', () => {
    const result = calculatePatent({
      jurisdiction: 'caba',
      valuation: 100_000,
      year: 2020,
      displacementCc: 110,
    });
    expect(result.annual).toBe(13_300);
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

  it('exime en Tucumán el modelo 2009 de más de 125 cc por antigüedad', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2009,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 307 inc\. 13 a\)/);
    expect(result.warning).toBeUndefined();
  });

  it('no exime en Tucumán el modelo 2010 de más de 125 cc por antigüedad', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2010,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(64_000);
    expect(result.message).toBeUndefined();
    expect(result.warning).toBeUndefined();
  });

  it('sigue eximiendo en Tucumán hasta 125 cc aunque el modelo sea 2009', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2009,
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

  it('exime en Tucumán una eléctrica modelo 2009 sin avisar un tope de valor', () => {
    const result = calculatePatent({
      jurisdiction: 'tucuman',
      valuation: 3_200_000,
      year: 2009,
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
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 110,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(27_200);
    expect(result.warning).toMatch(/municipal/i);
  });

  it('no estima una moto eléctrica en Córdoba', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 3_200_000,
      year: 2024,
      displacementCc: 0,
    });
    expect(result.kind).toBe('unconfirmed');
    expect(result.annual).toBeNull();
  });

  it('exime en Córdoba la valuación de exactamente $2.500.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 2_500_000,
      year: 2024,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 305 inc\. 4/);
    expect(result.message).toMatch(/Art\. 58 de la Ley 11\.090/);
  });

  it('no exime en Córdoba por valuación cuando supera $2.500.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 2_500_001,
      year: 2024,
      displacementCc: 150,
    });
    expect(result.kind).toBe('amount');
    expect(result.annual).toBe(21_250);
    expect(result.warning).toMatch(/municipal/i);
    expect(result.message ?? '').not.toMatch(/305/);
  });

  it('exime en Córdoba una eléctrica cuya valuación no supera $2.500.000', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 2_500_000,
      year: 2024,
      displacementCc: 0,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 305 inc\. 4/);
    expect(result.message).toMatch(/Art\. 58 de la Ley 11\.090/);
  });

  it('mantiene en Córdoba la exención por modelo del Art. 57', () => {
    const result = calculatePatent({
      jurisdiction: 'cordoba',
      valuation: 3_200_000,
      year: 2021,
      displacementCc: 150,
    });
    expect(result.kind).toBe('exempt');
    expect(result.annual).toBe(0);
    expect(result.message).toMatch(/Art\. 57/);
  });
});
