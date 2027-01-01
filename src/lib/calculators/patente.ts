import { formatArs } from '../format';

/** Reglas de patente de motos vigentes para 2027. Los importes salen de la normativa citada; no se completan datos que la fuente no publica. */

export const FISCAL_YEAR = 2027;

export const DNRPA_VALUATION_URL = 'https://www.dnrpa.gov.ar/portal_dnrpa/valuaciones2';
export const DNRPA_VALUATION_CITE = 'Valuación: tabla DNRPA vigente desde 01/01/2027 (DI-2026-332)';

export type PatentLine = { label: string; amount: number } | { label: string; text: string };

type JurisdictionMeta = {
  name: string;
  collector: string;
  sourceLabel: string;
  sourceUrl: string;
};

export type PatentResult = {
  kind: 'amount' | 'exempt' | 'municipal' | 'soon' | 'unconfirmed';
  jurisdictionName: string;
  collector?: string;
  annual: number | null;
  installments: number | null;
  lines: PatentLine[];
  message?: string;
  warning?: string;
  sourceLabel: string;
  sourceUrl: string;
};

export type PatentInput = {
  jurisdiction: string;
  valuation: number;
  year: number | '0km';
  displacementCc: number;
};

const CABA: JurisdictionMeta = {
  name: 'CABA',
  collector: 'Ciudad (AGIP)',
  sourceLabel: 'Ley Impositiva CABA 2027 (Ley 7020) Art. 51; Código Fiscal Art. 430',
  sourceUrl: 'https://www.agip.gob.ar/filemanager/source/PL-LEY-LCABA-LCBA-7020-26-ANX.pdf',
};

const BUENOS_AIRES: JurisdictionMeta = {
  name: 'Buenos Aires (Provincia)',
  collector: 'Municipal',
  sourceLabel: 'Ley Impositiva PBA 2027 (Ley 15762) Art. 33; Ley Orgánica de Municipalidades Art. 226 inc. 10',
  sourceUrl: 'https://normas.gba.gob.ar/documentos/Vww3nnUW.html',
};

const CORDOBA: JurisdictionMeta = {
  name: 'Córdoba',
  collector: 'Provincial (Rentas Córdoba)',
  sourceLabel: 'Ley 11208 Arts. 55–58 (Ley Impositiva 2027)',
  sourceUrl: 'https://gld.legislaturacba.gob.ar/Publics/LeyesResoluciones.aspx?id=lGP5cm3WFJI=',
};

const SANTA_FE: JurisdictionMeta = {
  name: 'Santa Fe',
  collector: 'Provincial (API)',
  sourceLabel: 'Ley 14504 Arts. 67 y 69; Ley Impositiva Anual Art. 55; Código Fiscal Art. 327 inc. h',
  sourceUrl: 'https://www.santafe.gov.ar/normativa/getFile.php?id=1772911&item=386359&cod=71a85533b0aae9458d008563f38f23bd',
};

const MENDOZA: JurisdictionMeta = {
  name: 'Mendoza',
  collector: 'Provincial (ATM)',
  sourceLabel: 'Ley Impositiva Mendoza 2027 Art. 9 — Grupo VI Motovehículos',
  sourceUrl: 'https://atm.mendoza.gov.ar/wp-content/uploads/2026/12/Ley-Impositiva-2027.pdf',
};

const CATAMARCA: JurisdictionMeta = {
  name: 'Catamarca',
  collector: 'Provincial (ARCAT / DGR)',
  sourceLabel: 'Ley 5995 Catamarca 2027 Arts. 8, 11 y 12',
  sourceUrl: 'https://arcat.gob.ar/archivos/leyes/03f015a7fc10d0b167ec75253a19a9b49096df974941fbd79c09bf876e1ae1e0.pdf',
};

const TUCUMAN: JurisdictionMeta = {
  name: 'Tucumán',
  collector: 'Provincial (DGR Rentas Tucumán)',
  sourceLabel: 'Ley Impositiva 8467 (texto consolidado Ley 9999) Art. 17; Código Tributario Arts. 304 y 307',
  sourceUrl: 'https://www.rentastucuman.gob.ar/nomina/rentastuc2/nwx1ut2pa3lo/leyimpositiva.pdf',
};

export const SOON_JURISDICTIONS: { id: string; name: string }[] = [
  { id: 'la-rioja', name: 'La Rioja' },
  { id: 'neuquen', name: 'Neuquén' },
  { id: 'entre-rios', name: 'Entre Ríos' },
  { id: 'corrientes', name: 'Corrientes' },
  { id: 'misiones', name: 'Misiones' },
  { id: 'chaco', name: 'Chaco' },
  { id: 'formosa', name: 'Formosa' },
  { id: 'salta', name: 'Salta' },
  { id: 'jujuy', name: 'Jujuy' },
  { id: 'santiago-del-estero', name: 'Santiago del Estero' },
  { id: 'san-juan', name: 'San Juan' },
  { id: 'san-luis', name: 'San Luis' },
  { id: 'la-pampa', name: 'La Pampa' },
  { id: 'rio-negro', name: 'Río Negro' },
  { id: 'chubut', name: 'Chubut' },
  { id: 'santa-cruz', name: 'Santa Cruz' },
  { id: 'tierra-del-fuego', name: 'Tierra del Fuego' },
];

const SOON = new Map(SOON_JURISDICTIONS.map((item) => [item.id, item.name]));

const CABA_BRACKETS: { until: number; rate: number; fixed?: number; from?: number }[] = [
  { until: 7_460_000, rate: 0.015 },
  { until: 14_100_000, rate: 0.02, fixed: 111_900, from: 7_460_000 },
  { until: 18_700_000, rate: 0.025, fixed: 244_700, from: 14_100_000 },
  { until: 26_100_000, rate: 0.03, fixed: 359_700, from: 18_700_000 },
  { until: 32_500_000, rate: 0.035, fixed: 581_700, from: 26_100_000 },
  { until: 40_000_000, rate: 0.04, fixed: 805_700, from: 32_500_000 },
  { until: 46_000_000, rate: 0.045, fixed: 1_105_700, from: 40_000_000 },
  { until: Number.POSITIVE_INFINITY, rate: 0.05, fixed: 1_375_700, from: 46_000_000 },
];

const CABA_MINIMUM = 11_600;
const CABA_CAP_WARNING =
  'En 2027, si el titular es una persona, la patente no puede ser mayor que la de 2026. Si el titular no es una persona, se paga lo mismo que en 2026. Esta cuenta no tiene ese dato de 2026, así que muestra la escala de 2027.';

const SANTA_FE_MT = 17;
const SANTA_FE_WARNING =
  'Si el modelo es anterior a 2023, la patente de 2027 no puede subir más de un 20% respecto de 2026. Esta cuenta no tiene el monto de 2026. Las cuotas 4 y 5 de 2027 pueden tener un ajuste extra.';

function metaResult(meta: JurisdictionMeta, extra: Omit<PatentResult, 'jurisdictionName' | 'sourceLabel' | 'sourceUrl'>): PatentResult {
  return {
    jurisdictionName: meta.name,
    collector: meta.collector,
    sourceLabel: meta.sourceLabel,
    sourceUrl: meta.sourceUrl,
    ...extra,
  };
}

function assertCalculable(input: PatentInput) {
  if (!Number.isFinite(input.valuation) || input.valuation <= 0) {
    throw new Error('La valuación tiene que ser un número mayor que cero.');
  }
  if (!Number.isFinite(input.displacementCc) || input.displacementCc < 0) {
    throw new Error('La cilindrada tiene que ser un número mayor o igual que cero.');
  }
  if (input.year !== '0km' && (!Number.isInteger(input.year) || input.year < 1980 || input.year > FISCAL_YEAR + 1)) {
    throw new Error('El año del modelo no es válido.');
  }
}

function modelAge(year: number | '0km'): number {
  if (year === '0km') return 0;
  return FISCAL_YEAR - year;
}

function percentLabel(rate: number): string {
  return `${(rate * 100).toFixed(2).replace('.', ',')}%`;
}

function calculateCaba(input: PatentInput): PatentResult {
  if (input.displacementCc === 0) {
    return metaResult(CABA, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En CABA están exentas las motos exclusivamente eléctricas (Código Fiscal Art. 430 inc. 10). AGIP y Ambiente fijan los requisitos del modelo.',
    });
  }
  if (modelAge(input.year) > 20) {
    return metaResult(CABA, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En CABA están exentos los vehículos con más de 20 años de antigüedad (Código Fiscal Art. 430 inc. 5). En 2027 eso alcanza a los modelos 2006 y anteriores.',
    });
  }
  const valuation = input.valuation;
  const bracket = CABA_BRACKETS.find((item) => valuation <= item.until) ?? CABA_BRACKETS[CABA_BRACKETS.length - 1];
  const base = bracket.fixed === undefined || bracket.from === undefined
    ? valuation * bracket.rate
    : bracket.fixed + (valuation - bracket.from) * bracket.rate;
  const detail = bracket.fixed === undefined
    ? `${percentLabel(bracket.rate)} sobre la valuación`
    : `Cuota fija ${formatArs(bracket.fixed)} + ${percentLabel(bracket.rate)} sobre el excedente`;
  const subte = base * 0.1;
  let total = base + subte;
  const lines: PatentLine[] = [
    { label: 'Impuesto (escala Art. 51)', amount: base },
    { label: 'Fondo Subte (+10%)', amount: subte },
  ];
  const cap = valuation * 0.06;
  if (total > cap) {
    lines.push({ label: 'Tope efectivo 6% de la valuación', amount: cap });
    total = cap;
  }
  if (total < CABA_MINIMUM) {
    lines.push({ label: 'Se aplica el mínimo anual', amount: CABA_MINIMUM });
    total = CABA_MINIMUM;
  }
  lines.push({ label: 'Detalle de tramo', text: detail });
  return metaResult(CABA, {
    kind: 'amount',
    annual: total,
    installments: null,
    lines,
    warning: CABA_CAP_WARNING,
  });
}

/** Tope del Art. 305 inc. 4 del CTP, fijado por el Art. 58 de la Ley 11.208. */
const CORDOBA_VALUATION_EXEMPT_MAX = 3_330_000;

function calculateCordoba(input: PatentInput): PatentResult {
  const { valuation, year } = input;
  const numericYear = year === '0km' ? FISCAL_YEAR : year;
  if (numericYear <= 2022 && !(numericYear >= 2014 && valuation >= 21_340_000)) {
    return metaResult(CORDOBA, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: `Según Art. 57, los motovehículos modelo ${numericYear} no están alcanzados por el impuesto provincial (salvo valuación ≥ $21.340.000 en modelos 2014–2022).`,
    });
  }
  if (valuation <= CORDOBA_VALUATION_EXEMPT_MAX) {
    return metaResult(CORDOBA, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'Según el Art. 305 inc. 4 del Código Tributario Provincial y el Art. 58 de la Ley 11.208, están exentos los motovehículos cuya valuación no supera $3.330.000.',
    });
  }
  if (input.displacementCc === 0) {
    return metaResult(CORDOBA, {
      kind: 'unconfirmed',
      annual: null,
      installments: null,
      lines: [],
      message: 'Córdoba reduce 50% a híbridos/eléctricos fabricados en la provincia (Art. 60). Sin ese dato no aplicamos el descuento ni estimamos un monto.',
    });
  }
  let base = 0;
  let detail = '';
  if (valuation <= 15_785_242) {
    base = valuation * 0.0085;
    detail = '0,85% hasta $15.785.242';
  } else if (valuation <= 24_354_374) {
    base = 134_174.56 + (valuation - 15_785_242) * 0.0149;
    detail = 'Fijo $134.174,56 + 1,49% sobre excedente';
  } else if (valuation <= 32_784_734) {
    base = 261_854.62 + (valuation - 24_354_374) * 0.0185;
    detail = 'Fijo $261.854,62 + 1,85% sobre excedente';
  } else {
    base = 417_816.28 + (valuation - 32_784_734) * 0.021;
    detail = 'Fijo $417.816,28 + 2,10% sobre excedente';
  }
  const minimum = 7_100;
  let total = base;
  const lines: PatentLine[] = [
    { label: 'Impuesto provincial (escala Art. 55)', amount: base },
    { label: 'Detalle de tramo', text: detail },
  ];
  if (total < minimum) {
    lines.push({ label: 'Se aplica el mínimo anual para motos', amount: minimum });
    total = minimum;
  }
  return metaResult(CORDOBA, {
    kind: 'amount',
    annual: total,
    installments: null,
    lines,
    warning: 'En Córdoba suele sumarse una tasa o contribución municipal (Automotor Unificado). Este resultado es solo el impuesto provincial; confirmá el monto municipal en tu localidad.',
  });
}

function calculateSantaFe(input: PatentInput): PatentResult {
  const age = modelAge(input.year);
  const { valuation, displacementCc: cc } = input;
  if (cc <= 150 && age > 15) {
    return metaResult(SANTA_FE, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En Santa Fe, las motos de hasta 150 cc con más de 15 años están exentas.',
    });
  }
  if (cc > 150 && age > 20) {
    return metaResult(SANTA_FE, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En Santa Fe, las motos de más de 150 cc con más de 20 años están exentas.',
    });
  }
  if (age > 15) {
    const fixed = (cc <= 150 ? 300 : 500) * SANTA_FE_MT;
    return metaResult(SANTA_FE, {
      kind: 'amount',
      annual: fixed,
      installments: null,
      lines: [
        { label: 'Importe fijo por más de 15 años', amount: fixed },
        { label: 'Módulos tributarios', text: `${cc <= 150 ? 300 : 500} MT × $17` },
      ],
      warning: SANTA_FE_WARNING,
    });
  }
  const base = valuation * 0.02;
  const minimum = (cc <= 150 ? 600 : 1_000) * SANTA_FE_MT;
  const lines: PatentLine[] = [
    { label: 'Alícuota 2% sobre valuación', amount: base },
    { label: 'Mínimo aplicable', amount: minimum },
  ];
  const total = Math.max(base, minimum);
  if (total === minimum && base < minimum) {
    lines.push({ label: 'Se aplica el mínimo (no la alícuota)', amount: minimum });
  }
  return metaResult(SANTA_FE, {
    kind: 'amount',
    annual: total,
    installments: null,
    lines,
    warning: SANTA_FE_WARNING,
  });
}

function calculateMendoza(input: PatentInput): PatentResult {
  if (input.year !== '0km' && (input.year < 2000 || input.year > FISCAL_YEAR)) {
    return metaResult(MENDOZA, {
      kind: 'unconfirmed',
      annual: null,
      installments: null,
      lines: [],
      message: 'La escala disponible cubre modelos 2000–2027. Para este año, dato a confirmar en ATM.',
    });
  }
  const brackets: [number, number][] = [
    [7_739_000, 0.015],
    [15_478_000, 0.016],
    [25_833_000, 0.017],
    [38_695_000, 0.018],
    [51_557_000, 0.02],
    [64_419_000, 0.0225],
    [95_375_000, 0.025],
    [Number.POSITIVE_INFINITY, 0.03],
  ];
  const rate = brackets.find(([until]) => input.valuation <= until)?.[1] ?? 0.03;
  let base = input.valuation * rate;
  const lines: PatentLine[] = [{ label: `Alícuota ${percentLabel(rate)} (tramo por valuación)`, amount: base }];
  let warning: string | undefined;
  if (input.displacementCc === 0) {
    base *= 0.5;
    lines.push({ label: 'Reducción 50% híbridos/eléctricos', amount: base });
    warning = 'El 50% para eléctricas rige si no hay deuda vencida al 31/12/2026. Esta cuenta no revisa esa deuda.';
  }
  const modelYear = input.year === '0km' ? FISCAL_YEAR : input.year;
  if (modelYear >= 2006 && modelYear <= 2027 && input.valuation <= 10_000_000) {
    lines.push({ label: 'Pago Único Liberatorio (PUL)', text: 'Disponible para modelos 2006–2027 y valuación ≤ $10.000.000 (consultar ATM)' });
  }
  return metaResult(MENDOZA, { kind: 'amount', annual: base, installments: null, lines, warning });
}

function calculateCatamarca(input: PatentInput): PatentResult {
  const numericYear = input.year === '0km' ? FISCAL_YEAR : input.year;
  if (numericYear <= 2006) {
    return metaResult(CATAMARCA, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En Catamarca están exentas las motos con 20 años o más al 31/12/2026 (modelos 2006 o anteriores).',
    });
  }
  const rate = input.displacementCc === 0 ? 0.015 : 0.02;
  const base = input.valuation * rate;
  const minimum = 17_527.2;
  let total = base;
  const rateLabel = `${(rate * 100).toFixed(1).replace('.', ',')}%`;
  const lines: PatentLine[] = [
    { label: `Alícuota ${rateLabel}${input.displacementCc === 0 ? ' (híbridos/eléctricos)' : ''}`, amount: base },
  ];
  if (total < minimum) {
    lines.push({ label: 'Se aplica el mínimo anual', amount: minimum });
    total = minimum;
  }
  lines.push({
    label: 'Tope interanual',
    text: 'La patente de 2027 no puede superar en más de 30,8% la de 2026. Esta cuenta no tiene el monto de 2026.',
  });
  return metaResult(CATAMARCA, {
    kind: 'amount',
    annual: total,
    installments: 12,
    lines,
    warning: 'La patente de 2027 no puede superar en más de 30,8% la de 2026. Esta cuenta no tiene el monto de 2026.',
  });
}

/**
 * Art. 307 inc. 13 a) CTP: antigüedad al 31/12 del último período fiscal vencido.
 * En 2027 ese cierre es el 31/12/2026, así que más de 15 años llega hasta el modelo 2010.
 * No usa modelAge (2027 − año), que también tomaría el 2011.
 */
function tucumanAntiquityExceeds15Years(year: number | '0km'): boolean {
  if (year === '0km') return false;
  return FISCAL_YEAR - 1 - year > 15;
}

function calculateTucuman(input: PatentInput): PatentResult {
  if (input.displacementCc > 0 && input.displacementCc <= 125) {
    return metaResult(TUCUMAN, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En Tucumán están exentas las motocicletas de hasta 125 cc (CTP Art. 307 inc. 12).',
    });
  }
  if (tucumanAntiquityExceeds15Years(input.year)) {
    return metaResult(TUCUMAN, {
      kind: 'exempt',
      annual: 0,
      installments: null,
      lines: [],
      message: 'En Tucumán están exentas las motos modelo 2010 y anteriores: al 31/12/2026 tienen más de 15 años de antigüedad (CTP Art. 307 inc. 13 a).',
    });
  }
  const base = input.valuation * 0.02;
  return metaResult(TUCUMAN, {
    kind: 'amount',
    annual: base,
    installments: 1,
    lines: [{ label: 'Alícuota 2% sobre valuación', amount: base }],
  });
}

function asPesos(result: PatentResult): PatentResult {
  if (typeof result.annual !== 'number') return result;
  return { ...result, annual: Math.round(result.annual) };
}

export function calculatePatent(input: PatentInput): PatentResult {
  return asPesos(calculatePatentRules(input));
}

function calculatePatentRules(input: PatentInput): PatentResult {
  if (input.jurisdiction === 'buenos-aires') {
    return metaResult(BUENOS_AIRES, {
      kind: 'municipal',
      annual: null,
      installments: null,
      lines: [],
      message: 'no ARBA. No hay una alícuota provincial unificada. Para estimar el monto necesitás el partido y la ordenanza local. Consultá en tu municipalidad.',
    });
  }
  const soonName = SOON.get(input.jurisdiction);
  if (soonName) {
    return {
      kind: 'soon',
      jurisdictionName: soonName,
      annual: null,
      installments: null,
      lines: [],
      sourceLabel: '',
      sourceUrl: '',
      message: 'Todavía no tenemos la alícuota oficial verificada para esta jurisdicción. Cuando esté publicada la vamos a sumar.',
    };
  }
  assertCalculable(input);
  switch (input.jurisdiction) {
    case 'caba':
      return calculateCaba(input);
    case 'cordoba':
      return calculateCordoba(input);
    case 'santa-fe':
      return calculateSantaFe(input);
    case 'mendoza':
      return calculateMendoza(input);
    case 'catamarca':
      return calculateCatamarca(input);
    case 'tucuman':
      return calculateTucuman(input);
    default:
      throw new Error('Jurisdicción desconocida.');
  }
}

export function roundPesos(value: number): number {
  return Math.round(value);
}
