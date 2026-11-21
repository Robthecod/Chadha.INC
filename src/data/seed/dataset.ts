/**
 * Fictional sample data. No real client information is used anywhere.
 *
 * This module is the single source of truth for seeding: the local adapter
 * builds its state from it, and `npm run seed:sql` generates
 * `supabase/seed.sql`. Identifiers, products, stock and transactions therefore
 * cannot drift between the two modes.
 */

export const seedIdentifierTypes = [
  { key: 'oe_part_no', label: 'OE PART NO', sortOrder: 10 },
  { key: 'stgp_code', label: 'STGP CODE', sortOrder: 20 },
  { key: 'ssp_code', label: 'SSP CODE', sortOrder: 30 },
  { key: 'ibr_code', label: 'IBR CODE', sortOrder: 40 },
  { key: 'cml_part_no', label: 'CML PART NO.', sortOrder: 50 },
  { key: 'man_part_no', label: 'MAN PART NO.', sortOrder: 60 },
  { key: 'acs_part_no', label: 'ACS PART NO.', sortOrder: 70 },
  { key: 'ams_part_no', label: 'AMS PART NO.', sortOrder: 80 },
  { key: 'cym_part_no', label: 'CYM PART NO.', sortOrder: 90 },
  { key: 'misc_part_no', label: 'MISC PART NO.', sortOrder: 100 },
  { key: 'barcode_number', label: 'BARCODE NUMBER', sortOrder: 110 },
] as const;

export const seedWarehouses = [
  {
    key: 'WH1',
    code: 'WH1',
    name: 'Warehouse 1 — Bhiwandi',
    location: 'Bhiwandi, Maharashtra, India',
  },
  {
    key: 'WH2',
    code: 'WH2',
    name: 'Warehouse 2 — Opera House',
    location: 'Opera House, Mumbai, Maharashtra, India',
  },
] as const;

export const seedSuppliers = [
  {
    key: 'shakti',
    name: 'Shakti Brake Systems Pvt. Ltd.',
    contactName: 'Rohit Deshmukh',
    email: 'sales@shaktibrake.example.in',
    phone: '+91 20 4000 1188',
    country: 'India',
    address: 'Plot 14, Chakan Industrial Area, Pune, Maharashtra 410501',
    notes: 'Friction components. Ships in 7–10 days, consolidated pallets.',
  },
  {
    key: 'filtec',
    name: 'Filtec Filtration India LLP',
    contactName: 'Meera Kulkarni',
    email: 'orders@filtec.example.in',
    phone: '+91 253 660 2210',
    country: 'India',
    address: 'Unit 6, Satpur MIDC, Nashik, Maharashtra 422007',
    notes: 'Filters and filter housings. Export packing available on request.',
  },
  {
    key: 'rotoline',
    name: 'RotoLine Drivetrain Pvt. Ltd.',
    contactName: 'S. Karthikeyan',
    email: 'exports@rotoline.example.in',
    phone: '+91 422 550 7744',
    country: 'India',
    address: 'SF No. 220, Kurichi Industrial Estate, Coimbatore 641021',
    notes: 'Clutch and steering parts. MOQ 25 units per part number.',
  },
  {
    key: 'elastotech',
    name: 'ElastoTech Rubber Industries',
    contactName: 'Fathima Rahman',
    email: 'trade@elastotech.example.in',
    phone: '+91 44 2855 3311',
    country: 'India',
    address: 'No. 18, Ambattur Industrial Estate, Chennai 600058',
    notes: 'Rubber and suspension components. Perishable-safe storage required.',
  },
  {
    key: 'crownbearing',
    name: 'CrownBearing Trading Co.',
    contactName: 'Jayesh Patel',
    email: 'desk@crownbearing.example.in',
    phone: '+91 79 4022 8890',
    country: 'India',
    address: '312, Kalupur Commercial Complex, Ahmedabad 380002',
    notes: 'Trading house — mixed brands, confirm brand before dispatch.',
  },
] as const;

export const seedBuyers = [
  {
    key: 'drakensberg',
    name: 'Drakensberg Motor Spares (Pty) Ltd',
    contactName: 'Elsa van Wyk',
    email: 'purchasing@drakensbergmotors.example.za',
    phone: '+27 11 555 0142',
    country: 'South Africa',
    address: '27 Kruger Street, Johannesburg, Gauteng 2001',
    notes: 'Exports by sea freight from Nhava Sheva. Prefers consolidated shipments.',
  },
  {
    key: 'alnoor',
    name: 'Al Noor Auto Trading LLC',
    contactName: 'Omar Haddad',
    email: 'parts@alnoorauto.example.ae',
    phone: '+971 4 336 7712',
    country: 'United Arab Emirates',
    address: 'Warehouse 12, Al Quoz Industrial Area 3, Dubai',
    notes: 'Mixed-model workshop supplier, frequent small orders.',
  },
] as const;

export interface SeedProduct {
  code: string;
  descriptionEnglish: string;
  descriptionSpanish?: string;
  descriptionFrench?: string;
  applicationBrand?: string;
  applicationModel?: string;
  remarks?: string;
  unit: string;
  brand?: string;
  lowStockThreshold: number;
  identifiers: { typeKey: string; value: string }[];
  suppliers: { supplierKey: string; supplierPartNo: string; isPreferred?: boolean }[];
}

/**
 * Catalogue grouping used by the Transactions category filter and PDF export.
 * Explicit per product: never inferred from the description at runtime.
 */
export const seedProductCategories: Record<string, string> = {
  'ACM-BRK-0101': 'Brakes',
  'ACM-BRK-0102': 'Brakes',
  'ACM-BRK-0103': 'Brakes',
  'ACM-FLT-0104': 'Filters',
  'ACM-FLT-0105': 'Filters',
  'ACM-FLT-0106': 'Filters',
  'ACM-CLT-0107': 'Clutch Components',
  'ACM-CLT-0108': 'Clutch Components',
  'ACM-BRG-0109': 'Bearings',
  'ACM-BRG-0110': 'Bearings',
  'ACM-SUS-0111': 'Suspension',
  'ACM-SUS-0112': 'Suspension',
  'ACM-STR-0113': 'Steering',
  'ACM-ENG-0114': 'Engine',
  'ACM-ENG-0115': 'Engine',
  'ACM-ELC-0116': 'Electrical',
  'ACM-ELC-0117': 'Electrical',
  'ACM-HYD-0118': 'Hydraulic',
  'ACM-ENG-0119': 'Engine',
  'ACM-ENG-0120': 'Engine',
};

export const seedProducts: SeedProduct[] = [
  {
    code: 'ACM-BRK-0101',
    descriptionEnglish: 'Brake Pad Set — Front Axle',
    descriptionSpanish: 'Juego de pastillas de freno — eje delantero',
    descriptionFrench: 'Jeu de plaquettes de frein — essieu avant',
    applicationBrand: 'Tata Motors',
    applicationModel: 'Ace / Intra',
    remarks: 'Supplied as a 4-piece axle set. Ceramic compound.',
    unit: 'SET',
    brand: 'Vega Friction',
    lowStockThreshold: 40,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-12345' },
      { typeKey: 'barcode_number', value: '8901234500011' },
      { typeKey: 'cml_part_no', value: 'CML-BP-114' },
    ],
    suppliers: [
      { supplierKey: 'shakti', supplierPartNo: 'SBS-BP-778', isPreferred: true },
      { supplierKey: 'crownbearing', supplierPartNo: 'CBT-12345' },
    ],
  },
  {
    code: 'ACM-BRK-0102',
    descriptionEnglish: 'Brake Pad Set — Rear Axle',
    descriptionSpanish: 'Juego de pastillas de freno — eje trasero',
    descriptionFrench: 'Jeu de plaquettes de frein — essieu arrière',
    applicationBrand: 'Tata Motors',
    applicationModel: 'Ace / Intra',
    unit: 'SET',
    brand: 'Vega Friction',
    lowStockThreshold: 30,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-12346' },
      { typeKey: 'barcode_number', value: '8901234500028' },
    ],
    suppliers: [{ supplierKey: 'shakti', supplierPartNo: 'SBS-BP-779' }],
  },
  {
    code: 'ACM-BRK-0103',
    descriptionEnglish: 'Brake Shoe Kit — Rear',
    applicationBrand: 'Mahindra',
    applicationModel: 'Bolero / Pickup',
    unit: 'SET',
    brand: 'Vega Friction',
    lowStockThreshold: 25,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-12402' },
      { typeKey: 'man_part_no', value: 'MAN-BS-2231' },
    ],
    suppliers: [{ supplierKey: 'shakti', supplierPartNo: 'SBS-BS-2231' }],
  },
  {
    code: 'ACM-FLT-0104',
    descriptionEnglish: 'Oil Filter — Spin-on',
    descriptionSpanish: 'Filtro de aceite — roscado',
    descriptionFrench: 'Filtre à huile — vissé',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Dost / Partner',
    unit: 'PCS',
    brand: 'Filtec',
    lowStockThreshold: 60,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-20551' },
      { typeKey: 'ssp_code', value: 'SSP-OF-551' },
      { typeKey: 'barcode_number', value: '8901234500035' },
    ],
    suppliers: [
      { supplierKey: 'filtec', supplierPartNo: 'FIL-OF-20551', isPreferred: true },
      { supplierKey: 'rotoline', supplierPartNo: 'RL-OF-551' },
    ],
  },
  {
    code: 'ACM-FLT-0105',
    descriptionEnglish: 'Fuel Filter — Inline',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Dost',
    unit: 'PCS',
    brand: 'Filtec',
    lowStockThreshold: 40,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-20552' }],
    suppliers: [{ supplierKey: 'filtec', supplierPartNo: 'FIL-FF-20552' }],
  },
  {
    code: 'ACM-FLT-0106',
    descriptionEnglish: 'Air Filter Element',
    applicationBrand: 'Tata Motors',
    applicationModel: '407 / LPT 407',
    unit: 'PCS',
    brand: 'Filtec',
    lowStockThreshold: 40,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-20590' },
      { typeKey: 'stgp_code', value: 'STGP-AF-590' },
      { typeKey: 'barcode_number', value: '8901234500042' },
    ],
    suppliers: [{ supplierKey: 'filtec', supplierPartNo: 'FIL-AF-20590' }],
  },
  {
    code: 'ACM-CLT-0107',
    descriptionEnglish: 'Clutch Plate Assembly',
    descriptionSpanish: 'Placa de embrague',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Eicher 11.10',
    unit: 'PCS',
    brand: 'RotoLine',
    lowStockThreshold: 30,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-31210' },
      { typeKey: 'ams_part_no', value: 'AMS-CP-1210' },
    ],
    suppliers: [{ supplierKey: 'rotoline', supplierPartNo: 'RL-CP-31210' }],
  },
  {
    code: 'ACM-CLT-0108',
    descriptionEnglish: 'Clutch Pressure Plate',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Eicher 11.10',
    unit: 'PCS',
    brand: 'RotoLine',
    lowStockThreshold: 60,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-31211' }],
    suppliers: [{ supplierKey: 'rotoline', supplierPartNo: 'RL-PP-31211' }],
  },
  {
    code: 'ACM-BRG-0109',
    descriptionEnglish: 'Clutch Release Bearing',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Eicher / Dost',
    unit: 'PCS',
    brand: 'CrownBearing',
    lowStockThreshold: 40,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-41200' },
      { typeKey: 'ibr_code', value: 'IBR-RB-1200' },
    ],
    suppliers: [
      { supplierKey: 'rotoline', supplierPartNo: 'RL-RB-41200', isPreferred: true },
      { supplierKey: 'crownbearing', supplierPartNo: 'CBT-41200' },
    ],
  },
  {
    code: 'ACM-BRG-0110',
    descriptionEnglish: 'Wheel Bearing Kit — Rear',
    applicationBrand: 'Mahindra',
    applicationModel: 'Bolero',
    unit: 'SET',
    brand: 'CrownBearing',
    lowStockThreshold: 30,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-42233' },
      { typeKey: 'acs_part_no', value: 'ACS-WB-2233' },
      { typeKey: 'barcode_number', value: '8901234500059' },
    ],
    suppliers: [
      { supplierKey: 'crownbearing', supplierPartNo: 'CBT-42233', isPreferred: true },
      { supplierKey: 'rotoline', supplierPartNo: 'RL-WB-42233' },
    ],
  },
  {
    code: 'ACM-SUS-0111',
    descriptionEnglish: 'Shock Absorber — Front',
    descriptionSpanish: 'Amortiguador delantero',
    applicationBrand: 'Tata Motors',
    applicationModel: '407 / LPT',
    unit: 'PCS',
    brand: 'ElastoTech',
    lowStockThreshold: 40,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-51100' },
      { typeKey: 'cym_part_no', value: 'CYM-SA-1100' },
    ],
    suppliers: [{ supplierKey: 'elastotech', supplierPartNo: 'ET-SA-51100' }],
  },
  {
    code: 'ACM-SUS-0112',
    descriptionEnglish: 'Leaf Spring Bushing Kit',
    applicationBrand: 'Tata Motors',
    applicationModel: '407 / LPT',
    unit: 'SET',
    brand: 'ElastoTech',
    lowStockThreshold: 50,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-52311' }],
    suppliers: [{ supplierKey: 'elastotech', supplierPartNo: 'ET-LB-52311' }],
  },
  {
    code: 'ACM-STR-0113',
    descriptionEnglish: 'Steering Tie Rod End',
    applicationBrand: 'Mahindra',
    applicationModel: 'Bolero / Scorpio',
    unit: 'PCS',
    brand: 'RotoLine',
    lowStockThreshold: 60,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-60120' },
      { typeKey: 'misc_part_no', value: 'MISC-TR-0120' },
    ],
    suppliers: [{ supplierKey: 'rotoline', supplierPartNo: 'RL-TR-60120' }],
  },
  {
    code: 'ACM-ENG-0114',
    descriptionEnglish: 'Water Pump Assembly',
    applicationBrand: 'Tata Motors',
    applicationModel: '407',
    unit: 'PCS',
    brand: 'HydraFlow',
    lowStockThreshold: 30,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-70233' }],
    suppliers: [{ supplierKey: 'crownbearing', supplierPartNo: 'CBT-70233' }],
  },
  {
    code: 'ACM-ENG-0115',
    descriptionEnglish: 'Radiator Hose — Upper',
    applicationBrand: 'Tata Motors',
    applicationModel: '407',
    unit: 'PCS',
    brand: 'ElastoTech',
    lowStockThreshold: 30,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-71150' }],
    suppliers: [{ supplierKey: 'elastotech', supplierPartNo: 'ET-RH-71150' }],
  },
  {
    code: 'ACM-ELC-0116',
    descriptionEnglish: 'Headlamp Assembly — LH',
    applicationBrand: 'Mahindra',
    applicationModel: 'Bolero',
    unit: 'PCS',
    brand: 'Lumino',
    lowStockThreshold: 20,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-80210' },
      { typeKey: 'barcode_number', value: '8901234500066' },
    ],
    suppliers: [{ supplierKey: 'crownbearing', supplierPartNo: 'CBT-80210' }],
  },
  {
    code: 'ACM-ELC-0117',
    descriptionEnglish: 'Tail Lamp Assembly — RH',
    applicationBrand: 'Mahindra',
    applicationModel: 'Bolero',
    unit: 'PCS',
    brand: 'Lumino',
    lowStockThreshold: 20,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-80231' }],
    suppliers: [{ supplierKey: 'crownbearing', supplierPartNo: 'CBT-80231' }],
  },
  {
    code: 'ACM-HYD-0118',
    descriptionEnglish: 'Clutch Master Cylinder',
    applicationBrand: 'Tata Motors',
    applicationModel: '407',
    unit: 'PCS',
    brand: 'HydraFlow',
    lowStockThreshold: 40,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-91002' }],
    suppliers: [{ supplierKey: 'rotoline', supplierPartNo: 'RL-CM-91002' }],
  },
  {
    code: 'ACM-ENG-0119',
    descriptionEnglish: 'Exhaust Gasket',
    applicationBrand: 'Ashok Leyland',
    applicationModel: 'Dost',
    unit: 'PCS',
    brand: 'ElastoTech',
    lowStockThreshold: 60,
    identifiers: [{ typeKey: 'oe_part_no', value: 'OE-71488' }],
    suppliers: [{ supplierKey: 'elastotech', supplierPartNo: 'ET-EG-71488' }],
  },
  {
    code: 'ACM-ENG-0120',
    descriptionEnglish: 'Piston Ring Set — Standard',
    applicationBrand: 'Tata Motors',
    applicationModel: '407 NA',
    unit: 'SET',
    brand: 'CrownBearing',
    lowStockThreshold: 45,
    identifiers: [
      { typeKey: 'oe_part_no', value: 'OE-72001' },
      { typeKey: 'man_part_no', value: 'MAN-PR-2001' },
    ],
    suppliers: [{ supplierKey: 'crownbearing', supplierPartNo: 'CBT-72001' }],
  },
];

export interface SeedDocument {
  fileName: string;
  fileType: string;
  fileSize: number;
  notes: string;
}

export interface SeedLine {
  code: string;
  quantity: number;
}

export type SeedOperation =
  | {
      kind: 'purchase';
      date: string;
      supplierKey: string;
      warehouseCode: string;
      status: 'received' | 'draft';
      notes?: string;
      lines: SeedLine[];
      documents?: SeedDocument[];
    }
  | {
      kind: 'sale';
      date: string;
      buyerKey: string;
      warehouseCode: string;
      status: 'dispatched' | 'draft';
      notes?: string;
      lines: SeedLine[];
      documents?: SeedDocument[];
    }
  | {
      kind: 'transfer';
      date: string;
      from: string;
      to: string;
      notes?: string;
      lines: SeedLine[];
    }
  | {
      kind: 'adjustment';
      date: string;
      warehouseCode: string;
      notes: string;
      lines: SeedLine[];
    };

/**
 * Chronological history. Every operation is applied in order by the seed
 * builder, so a stock shortage anywhere in this list fails the build instead of
 * producing an inconsistent demo database.
 */
export const seedOperations: SeedOperation[] = [
  {
    kind: 'purchase',
    date: '2026-10-05',
    supplierKey: 'shakti',
    warehouseCode: 'WH1',
    status: 'received',
    notes: 'Opening friction stock for the export season.',
    lines: [
      { code: 'ACM-BRK-0101', quantity: 240 },
      { code: 'ACM-BRK-0102', quantity: 160 },
      { code: 'ACM-BRK-0103', quantity: 120 },
    ],
    documents: [
      {
        fileName: 'supplier-invoice-SBS-8841.pdf',
        fileType: 'application/pdf',
        fileSize: 184320,
        notes: 'Placeholder — attach the signed supplier invoice.',
      },
    ],
  },
  {
    kind: 'purchase',
    date: '2026-10-07',
    supplierKey: 'filtec',
    warehouseCode: 'WH1',
    status: 'received',
    notes: 'Filter replenishment, consolidated pallet.',
    lines: [
      { code: 'ACM-FLT-0104', quantity: 300 },
      { code: 'ACM-FLT-0105', quantity: 180 },
      { code: 'ACM-FLT-0106', quantity: 220 },
    ],
  },
  {
    kind: 'transfer',
    date: '2026-10-10',
    from: 'WH1',
    to: 'WH2',
    notes: 'Rebalancing stock for the Chennai dispatch window.',
    lines: [
      { code: 'ACM-FLT-0104', quantity: 80 },
      { code: 'ACM-FLT-0106', quantity: 40 },
      { code: 'ACM-BRK-0101', quantity: 40 },
    ],
  },
  {
    kind: 'sale',
    date: '2026-10-12',
    buyerKey: 'drakensberg',
    warehouseCode: 'WH1',
    status: 'dispatched',
    notes: 'Order DMS-1042 — sea freight, Nhava Sheva.',
    lines: [
      { code: 'ACM-BRK-0101', quantity: 60 },
      { code: 'ACM-FLT-0104', quantity: 50 },
    ],
    documents: [
      {
        fileName: 'commercial-invoice-DMS-1042.pdf',
        fileType: 'application/pdf',
        fileSize: 262144,
        notes: 'Placeholder — attach the commercial invoice.',
      },
      {
        fileName: 'packing-list-DMS-1042.pdf',
        fileType: 'application/pdf',
        fileSize: 96256,
        notes: 'Placeholder — attach the packing list.',
      },
    ],
  },
  {
    kind: 'purchase',
    date: '2026-10-15',
    supplierKey: 'rotoline',
    warehouseCode: 'WH2',
    status: 'received',
    notes: 'Clutch and steering batch for stock.',
    lines: [
      { code: 'ACM-CLT-0107', quantity: 90 },
      { code: 'ACM-CLT-0108', quantity: 70 },
      { code: 'ACM-BRG-0109', quantity: 120 },
      { code: 'ACM-STR-0113', quantity: 150 },
    ],
  },
  {
    kind: 'sale',
    date: '2026-10-18',
    buyerKey: 'alnoor',
    warehouseCode: 'WH2',
    status: 'dispatched',
    notes: 'Workshop restock order AN-2208.',
    lines: [
      { code: 'ACM-CLT-0107', quantity: 35 },
      { code: 'ACM-CLT-0108', quantity: 25 },
    ],
  },
  {
    kind: 'adjustment',
    date: '2026-10-20',
    warehouseCode: 'WH1',
    notes: 'Six brake pad sets damaged by water ingress during monsoon storage.',
    lines: [{ code: 'ACM-BRK-0101', quantity: -6 }],
  },
  {
    kind: 'purchase',
    date: '2026-10-22',
    supplierKey: 'elastotech',
    warehouseCode: 'WH2',
    status: 'received',
    notes: 'Suspension and rubber parts.',
    lines: [
      { code: 'ACM-SUS-0111', quantity: 140 },
      { code: 'ACM-SUS-0112', quantity: 200 },
      { code: 'ACM-ENG-0119', quantity: 100 },
      { code: 'ACM-ENG-0115', quantity: 80 },
    ],
  },
  {
    kind: 'transfer',
    date: '2026-10-25',
    from: 'WH2',
    to: 'WH1',
    notes: 'Move fast-moving suspension parts closer to the Mumbai buyer.',
    lines: [
      { code: 'ACM-SUS-0111', quantity: 40 },
      { code: 'ACM-SUS-0112', quantity: 50 },
      { code: 'ACM-STR-0113', quantity: 100 },
    ],
  },
  {
    kind: 'sale',
    date: '2026-10-27',
    buyerKey: 'drakensberg',
    warehouseCode: 'WH1',
    status: 'dispatched',
    notes: 'Order DMS-1051 — workshop consumables.',
    lines: [
      { code: 'ACM-SUS-0111', quantity: 30 },
      { code: 'ACM-SUS-0112', quantity: 35 },
      { code: 'ACM-STR-0113', quantity: 45 },
    ],
    documents: [
      {
        fileName: 'bill-of-lading-DMS-1051.pdf',
        fileType: 'application/pdf',
        fileSize: 311296,
        notes: 'Placeholder — attach the bill of lading.',
      },
    ],
  },
  {
    kind: 'purchase',
    date: '2026-10-29',
    supplierKey: 'crownbearing',
    warehouseCode: 'WH1',
    status: 'received',
    notes: 'Bearing and hydraulic stock.',
    lines: [
      { code: 'ACM-BRG-0110', quantity: 110 },
      { code: 'ACM-BRG-0109', quantity: 60 },
      { code: 'ACM-HYD-0118', quantity: 30 },
    ],
  },
  {
    kind: 'sale',
    date: '2026-11-02',
    buyerKey: 'alnoor',
    warehouseCode: 'WH1',
    status: 'dispatched',
    notes: 'Order AN-2241.',
    lines: [
      { code: 'ACM-BRG-0110', quantity: 40 },
      { code: 'ACM-BRG-0109', quantity: 30 },
    ],
  },
  {
    kind: 'adjustment',
    date: '2026-11-04',
    warehouseCode: 'WH2',
    notes: 'Physical count found 8 additional air filter elements on the shelf.',
    lines: [{ code: 'ACM-FLT-0106', quantity: 8 }],
  },
  {
    kind: 'purchase',
    date: '2026-11-05',
    supplierKey: 'filtec',
    warehouseCode: 'WH1',
    status: 'received',
    notes: 'Q4 filter replenishment.',
    lines: [
      { code: 'ACM-FLT-0104', quantity: 250 },
      { code: 'ACM-FLT-0106', quantity: 150 },
      { code: 'ACM-FLT-0105', quantity: 120 },
    ],
  },
  {
    kind: 'transfer',
    date: '2026-11-07',
    from: 'WH1',
    to: 'WH2',
    notes: 'Chennai workshop demand for filters and brake shoes.',
    lines: [
      { code: 'ACM-FLT-0104', quantity: 60 },
      { code: 'ACM-FLT-0106', quantity: 30 },
      { code: 'ACM-BRK-0103', quantity: 40 },
    ],
  },
  {
    kind: 'sale',
    date: '2026-11-09',
    buyerKey: 'drakensberg',
    warehouseCode: 'WH1',
    status: 'dispatched',
    notes: 'Order DMS-1063.',
    lines: [
      { code: 'ACM-FLT-0104', quantity: 40 },
      { code: 'ACM-FLT-0106', quantity: 25 },
      { code: 'ACM-BRK-0103', quantity: 15 },
    ],
    documents: [
      {
        fileName: 'commercial-invoice-DMS-1063.pdf',
        fileType: 'application/pdf',
        fileSize: 238592,
        notes: 'Placeholder — attach the commercial invoice.',
      },
    ],
  },
  {
    kind: 'purchase',
    date: '2026-11-10',
    supplierKey: 'crownbearing',
    warehouseCode: 'WH2',
    status: 'received',
    notes: 'Lighting and engine parts for the Chennai warehouse.',
    lines: [
      { code: 'ACM-ELC-0116', quantity: 60 },
      { code: 'ACM-ELC-0117', quantity: 60 },
      { code: 'ACM-ENG-0114', quantity: 25 },
      { code: 'ACM-ENG-0120', quantity: 40 },
    ],
  },
  {
    kind: 'purchase',
    date: '2026-11-11',
    supplierKey: 'shakti',
    warehouseCode: 'WH1',
    status: 'draft',
    notes: 'Awaiting vendor confirmation — no stock received yet.',
    lines: [{ code: 'ACM-BRK-0101', quantity: 100 }],
  },
  {
    kind: 'sale',
    date: '2026-11-12',
    buyerKey: 'alnoor',
    warehouseCode: 'WH2',
    status: 'draft',
    notes: 'Draft order — dispatch scheduled after buyer confirmation.',
    lines: [{ code: 'ACM-CLT-0107', quantity: 10 }],
  },
];
