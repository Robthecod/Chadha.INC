-- ===========================================================================
-- Chadha INC — fictional sample data
-- ===========================================================================
-- GENERATED FILE — do not edit by hand.
-- Regenerate with: npm run seed:sql
--
-- All companies, contacts and transactions are fictional.
-- Balances are rebuilt from inventory_movements at the end of the script,
-- so seeded stock always matches the ledger.
-- ===========================================================================

begin;

truncate table
  audit_logs,
  documents,
  inventory_movements,
  inventory_balances,
  transaction_items,
  transactions,
  product_suppliers,
  product_identifiers,
  products,
  suppliers,
  buyers,
  warehouses,
  identifier_types,
  transaction_counters
restart identity cascade;

-- Identifier types (labels preserved exactly as supplied) -------------------
insert into identifier_types (id, key, label, sort_order) values
  ('faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'oe_part_no', 'OE PART NO', 10),
  ('660ecb42-8f9d-4c81-8181-86b4e0f5cc3b'::uuid, 'stgp_code', 'STGP CODE', 20),
  ('6c403440-5134-4aa9-8c44-4956387b00af'::uuid, 'ssp_code', 'SSP CODE', 30),
  ('74d56eeb-009a-4086-850f-dd41b31b14ac'::uuid, 'ibr_code', 'IBR CODE', 40),
  ('ed078678-2d08-4fdb-8ba8-b856e4899489'::uuid, 'cml_part_no', 'CML PART NO.', 50),
  ('2bbfba5c-71f2-407f-8d0c-a8120004a57d'::uuid, 'man_part_no', 'MAN PART NO.', 60),
  ('ab1e8129-58f2-43ca-8490-72bb375d77cc'::uuid, 'acs_part_no', 'ACS PART NO.', 70),
  ('22e57cfb-47e0-4e20-8292-a4e94178e6ae'::uuid, 'ams_part_no', 'AMS PART NO.', 80),
  ('f22543ef-cde7-4a54-8c97-39fdba07bc2a'::uuid, 'cym_part_no', 'CYM PART NO.', 90),
  ('78d8a110-4335-4025-8f27-9d2e016bc1f3'::uuid, 'misc_part_no', 'MISC PART NO.', 100),
  ('61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, 'barcode_number', 'BARCODE NUMBER', 110);

-- Warehouses ---------------------------------------------------------------
insert into warehouses (id, code, name, location, is_active) values
  ('c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'WH1', 'Warehouse 1 — Bhiwandi', 'Bhiwandi, Maharashtra, India', true),
  ('bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'WH2', 'Warehouse 2 — Opera House', 'Opera House, Mumbai, Maharashtra, India', true);

-- Suppliers ----------------------------------------------------------------
insert into suppliers (id, name, contact_name, email, phone, country, address, notes, created_at, is_demo) values
  ('ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, 'Shakti Brake Systems Pvt. Ltd.', 'Rohit Deshmukh', 'sales@shaktibrake.example.in', '+91 20 4000 1188', 'India', 'Plot 14, Chakan Industrial Area, Pune, Maharashtra 410501', 'Friction components. Ships in 7–10 days, consolidated pallets.', '2026-09-01T06:00:00.000Z'::timestamptz, true),
  ('501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, 'Filtec Filtration India LLP', 'Meera Kulkarni', 'orders@filtec.example.in', '+91 253 660 2210', 'India', 'Unit 6, Satpur MIDC, Nashik, Maharashtra 422007', 'Filters and filter housings. Export packing available on request.', '2026-09-01T06:00:00.000Z'::timestamptz, true),
  ('1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RotoLine Drivetrain Pvt. Ltd.', 'S. Karthikeyan', 'exports@rotoline.example.in', '+91 422 550 7744', 'India', 'SF No. 220, Kurichi Industrial Estate, Coimbatore 641021', 'Clutch and steering parts. MOQ 25 units per part number.', '2026-09-01T06:00:00.000Z'::timestamptz, true),
  ('a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, 'ElastoTech Rubber Industries', 'Fathima Rahman', 'trade@elastotech.example.in', '+91 44 2855 3311', 'India', 'No. 18, Ambattur Industrial Estate, Chennai 600058', 'Rubber and suspension components. Perishable-safe storage required.', '2026-09-01T06:00:00.000Z'::timestamptz, true),
  ('ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CrownBearing Trading Co.', 'Jayesh Patel', 'desk@crownbearing.example.in', '+91 79 4022 8890', 'India', '312, Kalupur Commercial Complex, Ahmedabad 380002', 'Trading house — mixed brands, confirm brand before dispatch.', '2026-09-01T06:00:00.000Z'::timestamptz, true);

-- Buyers -------------------------------------------------------------------
insert into buyers (id, name, contact_name, email, phone, country, address, notes, created_at, is_demo) values
  ('a57104a3-d782-4b2c-83da-9819c630ee4a'::uuid, 'Drakensberg Motor Spares (Pty) Ltd', 'Elsa van Wyk', 'purchasing@drakensbergmotors.example.za', '+27 11 555 0142', 'South Africa', '27 Kruger Street, Johannesburg, Gauteng 2001', 'Exports by sea freight from Nhava Sheva. Prefers consolidated shipments.', '2026-09-01T06:00:00.000Z'::timestamptz, true),
  ('a553df6a-5fe9-4803-80d9-02386fa78359'::uuid, 'Al Noor Auto Trading LLC', 'Omar Haddad', 'parts@alnoorauto.example.ae', '+971 4 336 7712', 'United Arab Emirates', 'Warehouse 12, Al Quoz Industrial Area 3, Dubai', 'Mixed-model workshop supplier, frequent small orders.', '2026-09-01T06:00:00.000Z'::timestamptz, true);

-- Products -----------------------------------------------------------------
insert into products (
  id, code, description_english, description_spanish, description_french,
  application_brand, application_model, remarks, photo_url, category, unit, brand,
  vendor, low_stock_threshold, dimension_unit, weight_unit, is_active, is_demo,
  created_at, updated_at
) values
  ('652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'ACM-BRK-0101', 'Brake Pad Set — Front Axle', 'Juego de pastillas de freno — eje delantero', 'Jeu de plaquettes de frein — essieu avant', 'Tata Motors', 'Ace / Intra', 'Supplied as a 4-piece axle set. Ceramic compound.', null, 'Brakes', 'SET', 'Vega Friction', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, 'ACM-BRK-0102', 'Brake Pad Set — Rear Axle', 'Juego de pastillas de freno — eje trasero', 'Jeu de plaquettes de frein — essieu arrière', 'Tata Motors', 'Ace / Intra', null, null, 'Brakes', 'SET', 'Vega Friction', null, 30, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'ACM-BRK-0103', 'Brake Shoe Kit — Rear', null, null, 'Mahindra', 'Bolero / Pickup', null, null, 'Brakes', 'SET', 'Vega Friction', null, 25, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'ACM-FLT-0104', 'Oil Filter — Spin-on', 'Filtro de aceite — roscado', 'Filtre à huile — vissé', 'Ashok Leyland', 'Dost / Partner', null, null, 'Filters', 'PCS', 'Filtec', null, 60, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 'ACM-FLT-0105', 'Fuel Filter — Inline', null, null, 'Ashok Leyland', 'Dost', null, null, 'Filters', 'PCS', 'Filtec', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'ACM-FLT-0106', 'Air Filter Element', null, null, 'Tata Motors', '407 / LPT 407', null, null, 'Filters', 'PCS', 'Filtec', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 'ACM-CLT-0107', 'Clutch Plate Assembly', 'Placa de embrague', null, 'Ashok Leyland', 'Eicher 11.10', null, null, 'Clutch Components', 'PCS', 'RotoLine', null, 30, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 'ACM-CLT-0108', 'Clutch Pressure Plate', null, null, 'Ashok Leyland', 'Eicher 11.10', null, null, 'Clutch Components', 'PCS', 'RotoLine', null, 60, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'ACM-BRG-0109', 'Clutch Release Bearing', null, null, 'Ashok Leyland', 'Eicher / Dost', null, null, 'Bearings', 'PCS', 'CrownBearing', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'ACM-BRG-0110', 'Wheel Bearing Kit — Rear', null, null, 'Mahindra', 'Bolero', null, null, 'Bearings', 'SET', 'CrownBearing', null, 30, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'ACM-SUS-0111', 'Shock Absorber — Front', 'Amortiguador delantero', null, 'Tata Motors', '407 / LPT', null, null, 'Suspension', 'PCS', 'ElastoTech', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'ACM-SUS-0112', 'Leaf Spring Bushing Kit', null, null, 'Tata Motors', '407 / LPT', null, null, 'Suspension', 'SET', 'ElastoTech', null, 50, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'ACM-STR-0113', 'Steering Tie Rod End', null, null, 'Mahindra', 'Bolero / Scorpio', null, null, 'Steering', 'PCS', 'RotoLine', null, 60, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('ccfc6c9e-3519-408f-89a4-1c64287fe275'::uuid, 'ACM-ENG-0114', 'Water Pump Assembly', null, null, 'Tata Motors', '407', null, null, 'Engine', 'PCS', 'HydraFlow', null, 30, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('cdfc6e31-3419-4efc-8aa4-1df7277fe0e2'::uuid, 'ACM-ENG-0115', 'Radiator Hose — Upper', null, null, 'Tata Motors', '407', null, null, 'Engine', 'PCS', 'ElastoTech', null, 30, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, 'ACM-ELC-0116', 'Headlamp Assembly — LH', null, null, 'Mahindra', 'Bolero', null, null, 'Electrical', 'PCS', 'Lumino', null, 20, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('48241ced-d9d9-4390-81e6-d203d79dc686'::uuid, 'ACM-ELC-0117', 'Tail Lamp Assembly — RH', null, null, 'Mahindra', 'Bolero', null, null, 'Electrical', 'PCS', 'Lumino', null, 20, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('02a6d86d-f323-4eec-8884-9e939fea605a'::uuid, 'ACM-HYD-0118', 'Clutch Master Cylinder', null, null, 'Tata Motors', '407', null, null, 'Hydraulic', 'PCS', 'HydraFlow', null, 40, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('c9fc67e5-3819-4548-8ea4-0b132b7fe72e'::uuid, 'ACM-ENG-0119', 'Exhaust Gasket', null, null, 'Ashok Leyland', 'Dost', null, null, 'Engine', 'PCS', 'ElastoTech', null, 60, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz),
  ('cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, 'ACM-ENG-0120', 'Piston Ring Set — Standard', null, null, 'Tata Motors', '407 NA', null, null, 'Engine', 'SET', 'CrownBearing', null, 45, 'cm', 'kg', true, true, '2026-09-02T06:00:00.000Z'::timestamptz, '2026-09-02T06:00:00.000Z'::timestamptz);

-- Product identifiers ------------------------------------------------------
insert into product_identifiers (id, product_id, identifier_type_id, value) values
  ('c2ed4163-480b-414a-8222-4675cdf5a5cc'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-12345'),
  ('6f10727a-0c7d-482f-865d-789415b9fd81'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500011'),
  ('fc77dbbd-868e-4106-8aa8-b52f400b7b18'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'ed078678-2d08-4fdb-8ba8-b856e4899489'::uuid, 'CML-BP-114'),
  ('f0e81c78-d8e9-4851-865a-b7fec9a28c57'::uuid, '662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-12346'),
  ('322ec415-4f3d-4018-8318-32cb609aeb06'::uuid, '662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500028'),
  ('18e4a1c1-19ae-4e08-82cc-ba675d9c05ae'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-12402'),
  ('69e2a00a-1397-49d1-89d8-67dc5225f9cb'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, '2bbfba5c-71f2-407f-8d0c-a8120004a57d'::uuid, 'MAN-BS-2231'),
  ('578ea40d-b2d7-48cc-812e-718f32512526'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-20551'),
  ('2a5202fa-2632-49cb-816a-8140d97f5349'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, '6c403440-5134-4aa9-8c44-4956387b00af'::uuid, 'SSP-OF-551'),
  ('4034e655-58b4-4bc8-820f-03dbe147ec36'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500035'),
  ('b6a0c3f4-68a8-4465-8119-7206cbed36af'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-20552'),
  ('fad6941f-427d-48ae-85cb-573d58fa5d44'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-20590'),
  ('cd40e246-c834-4f99-881d-7884425e2fc7'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, '660ecb42-8f9d-4c81-8181-86b4e0f5cc3b'::uuid, 'STGP-AF-590'),
  ('1ad5f88b-883d-442e-82bc-9aa53a1016d0'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500042'),
  ('a9657e75-0ce8-4848-8a01-e5fbb9bd2f9e'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-31210'),
  ('546b2715-84f2-402a-8e92-e0c770784f9c'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, '22e57cfb-47e0-4e20-8292-a4e94178e6ae'::uuid, 'AMS-CP-1210'),
  ('46459362-a12d-4f3f-8ab0-07ac36db1ac9'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-31211'),
  ('85bd36c7-8f33-42f6-82d4-a5a99d7b6ac0'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-41200'),
  ('46abf18b-b29d-41ce-8753-8491f9ab662c'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, '74d56eeb-009a-4086-850f-dd41b31b14ac'::uuid, 'IBR-RB-1200'),
  ('4810f2b9-dfad-430c-813d-144312ad520e'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-42233'),
  ('1da32937-6e88-4a10-8d14-cdb164f2d642'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'ab1e8129-58f2-43ca-8490-72bb375d77cc'::uuid, 'ACS-WB-2233'),
  ('cdf00ea9-ece2-4108-83b5-5c87c66a74ce'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500059'),
  ('e042cf5c-ec07-4f25-84b0-03d247f459ab'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-51100'),
  ('1dd0b6b2-f097-4fa1-87b6-87cc25e6fd23'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'f22543ef-cde7-4a54-8c97-39fdba07bc2a'::uuid, 'CYM-SA-1100'),
  ('eb6e6fa7-6adf-4c6e-8c94-e45973835fc0'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-52311'),
  ('9fd623d0-cd0c-49ad-8004-f0a261396b5f'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-60120'),
  ('9d428403-97cd-4f82-810e-9a4143ddc340'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, '78d8a110-4335-4025-8f27-9d2e016bc1f3'::uuid, 'MISC-TR-0120'),
  ('09757140-8168-46b5-8b9c-200e3e96a1cb'::uuid, 'ccfc6c9e-3519-408f-89a4-1c64287fe275'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-70233'),
  ('e63032e9-15bd-4d5c-823b-1db791cb3142'::uuid, 'cdfc6e31-3419-4efc-8aa4-1df7277fe0e2'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-71150'),
  ('90e8bb2c-0309-41e1-8df2-972aec5f97ef'::uuid, '47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-80210'),
  ('6da85421-e9ac-48c8-838d-35cf3d499d0e'::uuid, '47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, '61a56962-8d92-48ff-8158-5d143c6ab549'::uuid, '8901234500066'),
  ('8e6b0e45-d67b-4918-8f26-fd93408b5a66'::uuid, '48241ced-d9d9-4390-81e6-d203d79dc686'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-80231'),
  ('b07cdb95-e750-4a74-8bf3-cb53082fc97a'::uuid, '02a6d86d-f323-4eec-8884-9e939fea605a'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-91002'),
  ('a7aae7b5-e332-4040-833d-5cfbcf6c7c5e'::uuid, 'c9fc67e5-3819-4548-8ea4-0b132b7fe72e'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-71488'),
  ('2057ff75-4670-4180-8e00-5407a7b28db2'::uuid, 'cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, 'faad02ec-0876-4ad9-881b-f34eca0c95eb'::uuid, 'OE-72001'),
  ('adaf4056-4960-46c9-871f-c17c1e6dd487'::uuid, 'cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, '2bbfba5c-71f2-407f-8d0c-a8120004a57d'::uuid, 'MAN-PR-2001');

-- Product ↔ supplier and vendor codes --------------------------------------
insert into product_suppliers (id, product_id, supplier_id, supplier_part_no, is_preferred) values
  ('9058dd2f-95d6-460e-8665-e0c5fa4ffd3c'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, 'SBS-BP-778', true),
  ('c7f451bc-c263-4009-8108-b50e6f9ca2fb'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-12345', false),
  ('8e448dd4-30c7-42c5-8b75-540e0a7e0377'::uuid, '662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, 'ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, 'SBS-BP-779', false),
  ('5a75f751-fc80-4e78-87f8-d4634b7e8922'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, 'SBS-BS-2231', false),
  ('403c43d8-0022-47b9-818e-083e14bc99d7'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, '501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, 'FIL-OF-20551', true),
  ('753f6c6d-cb75-4a00-8e87-7eb3c952e4c6'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-OF-551', false),
  ('29a662b5-365f-4f4c-8fd8-a3bb9eb8e62a'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, '501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, 'FIL-FF-20552', false),
  ('f43b0cee-04bf-48bf-80e5-f6a8799da7f1'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, '501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, 'FIL-AF-20590', false),
  ('b88f3f91-f941-40d8-8f3c-0003cfffff92'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-CP-31210', false),
  ('e3e2dfc2-5d17-4043-84a8-d1984ef503a1'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-PP-31211', false),
  ('168858c3-fb51-4276-87eb-4ee1352a6064'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-RB-41200', true),
  ('d54354d0-d380-491d-81f8-c28accf51c0f'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-41200', false),
  ('a73c888e-6ac7-4d87-88fc-7150f045e731'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-42233', true),
  ('fb8b6845-3f3b-42ac-80f0-ad430daa7f6a'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-WB-42233', false),
  ('99b745a8-04f1-4b39-8311-b4fe2caf1107'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, 'ET-SA-51100', false),
  ('a18f5327-34d7-4276-8639-3bc10c2bc008'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, 'ET-LB-52311', false),
  ('6afe5c4c-d860-467d-8f54-1f925a0f04ab'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-TR-60120', false),
  ('5c157d47-35e5-4d76-8926-2b0d122c5f84'::uuid, 'ccfc6c9e-3519-408f-89a4-1c64287fe275'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-70233', false),
  ('7727b87d-d815-4ca0-81d7-350b682f61ee'::uuid, 'cdfc6e31-3419-4efc-8aa4-1df7277fe0e2'::uuid, 'a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, 'ET-RH-71150', false),
  ('fa057bcb-12c9-4ec2-849f-bfa9e1bd43f0'::uuid, '47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-80210', false),
  ('aaeb9bea-c5b6-44c3-8414-30987867e861'::uuid, '48241ced-d9d9-4390-81e6-d203d79dc686'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-80231', false),
  ('78bf4fcd-9b75-4658-8caa-0aff009e137a'::uuid, '02a6d86d-f323-4eec-8884-9e939fea605a'::uuid, '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, 'RL-CM-91002', false),
  ('a060f2d9-5f6a-4dcc-88e9-1bdf52481442'::uuid, 'c9fc67e5-3819-4548-8ea4-0b132b7fe72e'::uuid, 'a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, 'ET-EG-71488', false),
  ('365023e2-353e-44f3-88e3-aa044ee7fa05'::uuid, 'cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, 'CBT-72001', false);

-- Transactions -------------------------------------------------------------
insert into transactions (
  id, reference, type, status, transaction_date, supplier_id, buyer_id,
  source_warehouse_id, destination_warehouse_id, notes, created_at, updated_at, is_demo
) values
  ('3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, 'PUR-2026-0001', 'purchase', 'received', '2026-10-05', 'ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Opening friction stock for the export season.', '2026-10-05T09:00:00.000Z'::timestamptz, '2026-10-05T09:00:00.000Z'::timestamptz, true),
  ('fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'PUR-2026-0002', 'purchase', 'received', '2026-10-07', '501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Filter replenishment, consolidated pallet.', '2026-10-07T09:01:30.000Z'::timestamptz, '2026-10-07T09:01:30.000Z'::timestamptz, true),
  ('219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'TRF-2026-0001', 'transfer', 'completed', '2026-10-10', null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Rebalancing stock for the Chennai dispatch window.', '2026-10-10T09:03:00.000Z'::timestamptz, '2026-10-10T09:03:00.000Z'::timestamptz, true),
  ('a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'SAL-2026-0001', 'sale', 'dispatched', '2026-10-12', null, 'a57104a3-d782-4b2c-83da-9819c630ee4a'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, null, 'Order DMS-1042 — sea freight, Nhava Sheva.', '2026-10-12T09:04:30.000Z'::timestamptz, '2026-10-12T09:04:30.000Z'::timestamptz, true),
  ('4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'PUR-2026-0003', 'purchase', 'received', '2026-10-15', '1a47dec2-b631-47dd-8482-9ebc4c5d8627'::uuid, null, null, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Clutch and steering batch for stock.', '2026-10-15T09:06:00.000Z'::timestamptz, '2026-10-15T09:06:00.000Z'::timestamptz, true),
  ('f8c08f8b-10a1-4e6a-869f-a0599b608308'::uuid, 'SAL-2026-0002', 'sale', 'dispatched', '2026-10-18', null, 'a553df6a-5fe9-4803-80d9-02386fa78359'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, null, 'Workshop restock order AN-2208.', '2026-10-18T09:07:30.000Z'::timestamptz, '2026-10-18T09:07:30.000Z'::timestamptz, true),
  ('85f33f9c-b955-47b5-8376-fc5e818c7777'::uuid, 'ADJ-2026-0001', 'adjustment', 'completed', '2026-10-20', null, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Six brake pad sets damaged by water ingress during monsoon storage.', '2026-10-20T09:09:00.000Z'::timestamptz, '2026-10-20T09:09:00.000Z'::timestamptz, true),
  ('0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'PUR-2026-0004', 'purchase', 'received', '2026-10-22', 'a3793052-ba94-4e7d-8eeb-b570e99835f3'::uuid, null, null, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Suspension and rubber parts.', '2026-10-22T09:10:30.000Z'::timestamptz, '2026-10-22T09:10:30.000Z'::timestamptz, true),
  ('16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'TRF-2026-0002', 'transfer', 'completed', '2026-10-25', null, null, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Move fast-moving suspension parts closer to the Mumbai buyer.', '2026-10-25T09:12:00.000Z'::timestamptz, '2026-10-25T09:12:00.000Z'::timestamptz, true),
  ('faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, 'SAL-2026-0003', 'sale', 'dispatched', '2026-10-27', null, 'a57104a3-d782-4b2c-83da-9819c630ee4a'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, null, 'Order DMS-1051 — workshop consumables.', '2026-10-27T09:13:30.000Z'::timestamptz, '2026-10-27T09:13:30.000Z'::timestamptz, true),
  ('c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, 'PUR-2026-0005', 'purchase', 'received', '2026-10-29', 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Bearing and hydraulic stock.', '2026-10-29T09:15:00.000Z'::timestamptz, '2026-10-29T09:15:00.000Z'::timestamptz, true),
  ('3eefd9e0-d28c-4707-829c-1cdabc087559'::uuid, 'SAL-2026-0004', 'sale', 'dispatched', '2026-11-02', null, 'a553df6a-5fe9-4803-80d9-02386fa78359'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, null, 'Order AN-2241.', '2026-11-02T09:16:30.000Z'::timestamptz, '2026-11-02T09:16:30.000Z'::timestamptz, true),
  ('908d90cf-7337-42f0-8a4a-23c544f1295e'::uuid, 'ADJ-2026-0002', 'adjustment', 'completed', '2026-11-04', null, null, null, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Physical count found 8 additional air filter elements on the shelf.', '2026-11-04T09:18:00.000Z'::timestamptz, '2026-11-04T09:18:00.000Z'::timestamptz, true),
  ('d0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'PUR-2026-0006', 'purchase', 'received', '2026-11-05', '501d3f23-c19c-4b68-80d1-6db5ba2da482'::uuid, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Q4 filter replenishment.', '2026-11-05T09:19:30.000Z'::timestamptz, '2026-11-05T09:19:30.000Z'::timestamptz, true),
  ('944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'TRF-2026-0003', 'transfer', 'completed', '2026-11-07', null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Chennai workshop demand for filters and brake shoes.', '2026-11-07T09:21:00.000Z'::timestamptz, '2026-11-07T09:21:00.000Z'::timestamptz, true),
  ('81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'SAL-2026-0005', 'sale', 'dispatched', '2026-11-09', null, 'a57104a3-d782-4b2c-83da-9819c630ee4a'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, null, 'Order DMS-1063.', '2026-11-09T09:22:30.000Z'::timestamptz, '2026-11-09T09:22:30.000Z'::timestamptz, true),
  ('12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'PUR-2026-0007', 'purchase', 'received', '2026-11-10', 'ff40a839-b0d0-4716-834e-43b74e62f0b4'::uuid, null, null, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'Lighting and engine parts for the Chennai warehouse.', '2026-11-10T09:24:00.000Z'::timestamptz, '2026-11-10T09:24:00.000Z'::timestamptz, true),
  ('834ad6d6-828c-430d-8939-97443f188ce3'::uuid, 'PUR-2026-0008', 'purchase', 'draft', '2026-11-11', 'ac0da25e-5718-4a5d-8dd8-1cc020246997'::uuid, null, null, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'Awaiting vendor confirmation — no stock received yet.', '2026-11-11T09:25:30.000Z'::timestamptz, '2026-11-11T09:25:30.000Z'::timestamptz, true),
  ('9a8cd909-9b19-4366-835f-789bd3356cf0'::uuid, 'SAL-2026-0006', 'sale', 'draft', '2026-11-12', null, 'a553df6a-5fe9-4803-80d9-02386fa78359'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, null, 'Draft order — dispatch scheduled after buyer confirmation.', '2026-11-12T09:27:00.000Z'::timestamptz, '2026-11-12T09:27:00.000Z'::timestamptz, true);

-- Transaction line items ---------------------------------------------------
insert into transaction_items (id, transaction_id, product_id, quantity) values
  ('1513c9d5-0011-4756-8a2a-0a93e6c0c9ec'::uuid, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 240),
  ('1213c51c-ff11-45c3-8b2a-0c26e9c0cea5'::uuid, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, '662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, 160),
  ('1313c6af-fe11-4430-8c2a-0db9e8c0cd12'::uuid, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 120),
  ('0ed96a3e-c390-4ac9-8b4a-440c8b0a2f67'::uuid, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 300),
  ('0fd96bd1-c290-4936-8c4a-459f8a0a2dd4'::uuid, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 180),
  ('0cd96718-c190-47a3-8d4a-47328d0a328d'::uuid, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 220),
  ('98015895-8dae-4f42-807c-b5c77ef9deac'::uuid, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 80),
  ('9601556f-8bae-4c1c-827c-b8ed80f9e1d2'::uuid, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 40),
  ('60ef77b7-e188-4a94-8f0c-2cc1e49248ee'::uuid, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 40),
  ('62248692-2746-44e9-81cf-244cbbf8ec33'::uuid, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 60),
  ('d2f2ec90-1646-4eaf-8455-98fa3ec1d481'::uuid, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 50),
  ('db0f8b37-d60a-4234-862c-1f395ade7ef6'::uuid, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 90),
  ('d00f79e6-cd0a-4409-8f2c-2d6465de9047'::uuid, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 70),
  ('f4a591dd-9c08-49c6-8ad4-ba03944cded4'::uuid, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 120),
  ('22df4e68-d28e-4963-8504-92767393e381'::uuid, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 150),
  ('05778b8a-ed05-4e21-84d2-f22c58eb7f53'::uuid, 'f8c08f8b-10a1-4e6a-869f-a0599b608308'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 35),
  ('f8777713-e605-431c-8bd2-fd3165eb93ca'::uuid, 'f8c08f8b-10a1-4e6a-869f-a0599b608308'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 25),
  ('65a29053-94ff-46c8-87f5-cb156e604e72'::uuid, '85f33f9c-b955-47b5-8376-fc5e818c7777'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, -6),
  ('121f3147-6288-49d8-8b5f-81ed79e23806'::uuid, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 140),
  ('131f32da-6588-4e91-885f-7d3478e23673'::uuid, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 200),
  ('14669b88-a8e7-4feb-84d2-7b960d788589'::uuid, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'c9fc67e5-3819-4548-8ea4-0b132b7fe72e'::uuid, 100),
  ('1066953c-a4e7-499f-80d2-8e7a1978986d'::uuid, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'cdfc6e31-3419-4efc-8aa4-1df7277fe0e2'::uuid, 80),
  ('95290e18-34db-4807-8b51-90d2db7a1679'::uuid, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 40),
  ('982912d1-35db-499a-8a51-8f3fd87a11c0'::uuid, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 50),
  ('c6f8f48c-5f24-45cf-8319-71221569ff0d'::uuid, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 100),
  ('ebe48e05-e129-495a-8707-de1f860c772c'::uuid, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 30),
  ('e8e4894c-e029-47c7-8807-dfb2890c7be5'::uuid, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 35),
  ('69bff659-f0fc-40ca-85b5-010792f1d800'::uuid, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 45),
  ('11d4df70-a65e-479d-82f4-102a0e86d427'::uuid, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 110),
  ('1ed7327e-995b-448f-8ff6-30d801848119'::uuid, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 60),
  ('512a9338-4d8c-475d-834d-e976d5c998b3'::uuid, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, '02a6d86d-f323-4eec-8884-9e939fea605a'::uuid, 30),
  ('4117ac71-6c9d-4fbc-8209-e72bf9140986'::uuid, '3eefd9e0-d28c-4707-829c-1cdabc087559'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 40),
  ('34155963-79a0-42ca-8507-ad4d06165c94'::uuid, '3eefd9e0-d28c-4707-829c-1cdabc087559'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 30),
  ('07e0c138-6eb5-48e5-89dd-7d223fba5f0f'::uuid, '908d90cf-7337-42f0-8a4a-23c544f1295e'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 8),
  ('d61df4eb-d524-4812-8afc-71919b242eb0'::uuid, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 250),
  ('d81df811-d324-44ec-88fc-6e6b9d2431d6'::uuid, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 150),
  ('d51df358-d624-49a5-89fc-6ffe9c243043'::uuid, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 120),
  ('21fd0aec-8076-41ad-874e-2eeea1c33227'::uuid, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 60),
  ('23fd0e12-7e76-4e87-854e-2bc8a3c3354d'::uuid, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 30),
  ('daf26d08-0835-4555-877f-08f63f6038fb'::uuid, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 40),
  ('bee084c1-0538-4b88-8796-503b1df4cf5a'::uuid, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 40),
  ('bce0819b-0738-4eae-8996-53611bf4cc34'::uuid, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 25),
  ('92c2ab99-421c-44c4-866d-aa9fd6e1abd2'::uuid, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 15),
  ('9ef98ce5-bd60-4c88-888a-3d5fbad0b732'::uuid, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, '47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, 60),
  ('9df98b52-be60-4e1b-878a-3bccbbd0b8c5'::uuid, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, '48241ced-d9d9-4390-81e6-d203d79dc686'::uuid, 60),
  ('185d2979-15ce-4dbc-8c98-11c37ecf4fd6'::uuid, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'ccfc6c9e-3519-408f-89a4-1c64287fe275'::uuid, 25),
  ('a260414e-a3d6-490b-8e90-a8d47ccd0e19'::uuid, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, 40),
  ('597f98a1-118e-4f98-8386-bb27c4d313ae'::uuid, '834ad6d6-828c-430d-8939-97443f188ce3'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 100),
  ('b3e57794-2034-419d-8ed6-d2e25126b41b'::uuid, '9a8cd909-9b19-4366-835f-789bd3356cf0'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 10);

-- Inventory ledger (the source of truth) -----------------------------------
insert into inventory_movements (
  id, product_id, warehouse_id, movement_type, quantity_delta, transaction_id, note, created_at
) values
  ('9ebb744d-6821-46da-89f7-775bbe9eafe0'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 240, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, 'Goods received against PUR-2026-0001', '2026-10-05T09:00:00.000Z'::timestamptz),
  ('a5abea48-18f1-468b-8939-11aa09901005'::uuid, '662d9d6e-87e4-44bb-8724-961c246b4ae1'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 160, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, 'Goods received against PUR-2026-0001', '2026-10-05T09:00:00.000Z'::timestamptz),
  ('dc82484b-c5ba-4f88-8daa-df1df9e848f2'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 120, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, 'Goods received against PUR-2026-0001', '2026-10-05T09:00:00.000Z'::timestamptz),
  ('d6d0847a-c9ec-4669-8244-7e504ac9cfaf'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 300, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'Goods received against PUR-2026-0002', '2026-10-07T09:01:30.000Z'::timestamptz),
  ('ff0030ad-f7c4-4166-8ac2-e1b3ad9be05c'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 180, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'Goods received against PUR-2026-0002', '2026-10-07T09:01:30.000Z'::timestamptz),
  ('54c607a8-cc39-48b7-8601-aee20fb18441'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 220, 'fb5ff58f-a287-4812-84d8-2e5d38112780'::uuid, 'Goods received against PUR-2026-0002', '2026-10-07T09:01:30.000Z'::timestamptz),
  ('99ae9125-3550-4e20-8ce3-3443456ffcde'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -80, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('7fc72ce0-9856-4c33-8437-550ade3c9ff5'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 80, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('63ba863f-63a9-4012-8bae-05b9e057d7bc'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -40, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('ac01e9fe-6689-4ef1-8ead-81cc87fe7c37'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 40, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('89018747-25e2-475a-8ba9-5055eb030640'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -40, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('73242f66-0edb-4e39-8ea0-4e30128224d3'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 40, '219efe20-9a47-41f1-8be7-6cf28bf3e53b'::uuid, 'Transfer TRF-2026-0001', '2026-10-10T09:03:00.000Z'::timestamptz),
  ('753711a1-4fb7-4392-8541-a2c3e36e13a4'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -60, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'Goods dispatched against SAL-2026-0001', '2026-10-12T09:04:30.000Z'::timestamptz),
  ('7707197b-94dd-4024-8827-3825c84a86e6'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -50, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'Goods dispatched against SAL-2026-0001', '2026-10-12T09:04:30.000Z'::timestamptz),
  ('75b63c8f-2587-43e0-82d8-f031843d7c32'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 90, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'Goods received against PUR-2026-0003', '2026-10-15T09:06:00.000Z'::timestamptz),
  ('fd9c633a-a371-4c29-830b-75f8c92a2ab7'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 70, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'Goods received against PUR-2026-0003', '2026-10-15T09:06:00.000Z'::timestamptz),
  ('9adb685d-0bdb-4a32-8c5a-600386bce170'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 120, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'Goods received against PUR-2026-0003', '2026-10-15T09:06:00.000Z'::timestamptz),
  ('f10579e8-dda5-4347-8cb0-0c66538ae225'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 150, '4499aef6-d7f8-4bf3-811a-8ca4af6f5631'::uuid, 'Goods received against PUR-2026-0003', '2026-10-15T09:06:00.000Z'::timestamptz),
  ('750e1ed9-6c1d-451a-8d7d-89435e33b744'::uuid, 'da670d15-6f2b-4420-8093-25731c0fad9e'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'issue', -35, 'f8c08f8b-10a1-4e6a-869f-a0599b608308'::uuid, 'Goods dispatched against SAL-2026-0002', '2026-10-18T09:07:30.000Z'::timestamptz),
  ('f53befac-0a37-43cb-8b51-208287332881'::uuid, 'db670ea8-7e2b-4bbd-8d93-39ea170fa5bf'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'issue', -25, 'f8c08f8b-10a1-4e6a-869f-a0599b608308'::uuid, 'Goods dispatched against SAL-2026-0002', '2026-10-18T09:07:30.000Z'::timestamptz),
  ('6734e69e-6581-4fa3-8cae-0d6053e3f5d5'::uuid, '652d9bdb-88e4-464e-8a24-9ad5216b4628'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'adjustment', -6, '85f33f9c-b955-47b5-8376-fc5e818c7777'::uuid, 'Six brake pad sets damaged by water ingress during monsoon storage.', '2026-10-20T09:09:00.000Z'::timestamptz),
  ('7a745453-6e52-42c0-8bc8-6e611637f676'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 140, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'Goods received against PUR-2026-0004', '2026-10-22T09:10:30.000Z'::timestamptz),
  ('12d08f82-b744-4865-84bb-7c7cef24da87'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 200, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'Goods received against PUR-2026-0004', '2026-10-22T09:10:30.000Z'::timestamptz),
  ('8d2b17f0-e719-4f77-81e0-5a7ed9bf8985'::uuid, 'c9fc67e5-3819-4548-8ea4-0b132b7fe72e'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 100, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'Goods received against PUR-2026-0004', '2026-10-22T09:10:30.000Z'::timestamptz),
  ('d1a25314-9a3e-4103-8be3-297a0cb8a1a9'::uuid, 'cdfc6e31-3419-4efc-8aa4-1df7277fe0e2'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 80, '0d746345-bd8f-4e00-8ee4-96c71d08c192'::uuid, 'Goods received against PUR-2026-0004', '2026-10-22T09:10:30.000Z'::timestamptz),
  ('76d3d126-149a-4c87-8b04-770cf385c04d'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_out', -40, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('7def9c1d-e69f-4da6-8d94-642721f773e8'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_in', 40, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('b108cacd-d766-4e24-8859-514fb950c6a6'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_out', -50, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('9518cf68-f297-441f-83d5-bbae0ace409d'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_in', 50, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('3bf7183e-832d-450b-84a7-c550ea8574dd'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_out', -100, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('93cfb3d5-d3b2-44d2-89c2-4583527fd458'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_in', 100, '16ef14d6-23b7-46e7-800c-f90cd9a43d15'::uuid, 'Transfer TRF-2026-0002', '2026-10-25T09:12:00.000Z'::timestamptz),
  ('74224c9e-69fe-4bd9-87e4-2950320e57f3'::uuid, '2eda8cf2-3536-4d07-83ce-2fa07d53a225'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -30, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, 'Goods dispatched against SAL-2026-0003', '2026-10-27T09:13:30.000Z'::timestamptz),
  ('15d3d1f3-0ed9-4100-868d-e529905cd29e'::uuid, '2dda8b5f-3636-4e9a-86ce-34597a539d6c'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -35, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, 'Goods dispatched against SAL-2026-0003', '2026-10-27T09:13:30.000Z'::timestamptz),
  ('b0b9e86e-c6ea-47a5-83ad-307c54a2835b'::uuid, '53dd53c2-5f80-4acf-8127-1ab450324479'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -45, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, 'Goods dispatched against SAL-2026-0003', '2026-10-27T09:13:30.000Z'::timestamptz),
  ('5138dc0e-700c-4aaf-8899-185099675dd9'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 110, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, 'Goods received against PUR-2026-0005', '2026-10-29T09:15:00.000Z'::timestamptz),
  ('eacd90a4-4ac6-4239-879d-48beb703bfcb'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 60, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, 'Goods received against PUR-2026-0005', '2026-10-29T09:15:00.000Z'::timestamptz),
  ('e38c1b4e-97e6-4ea7-85d7-96fc2c652e65'::uuid, '02a6d86d-f323-4eec-8884-9e939fea605a'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 30, 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4'::uuid, 'Goods received against PUR-2026-0005', '2026-10-29T09:15:00.000Z'::timestamptz),
  ('b4b207cc-52c1-4465-8495-1f6e2a747f87'::uuid, 'ef03852d-d11b-40d4-889a-be8788b9845e'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -40, '3eefd9e0-d28c-4707-829c-1cdabc087559'::uuid, 'Goods dispatched against SAL-2026-0004', '2026-11-02T09:16:30.000Z'::timestamptz),
  ('1e3950ee-cc96-4783-83c9-31b0b2ba7df5'::uuid, '6200689f-ce1d-4ab2-8b97-a1f985bbbe3c'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -30, '3eefd9e0-d28c-4707-829c-1cdabc087559'::uuid, 'Goods dispatched against SAL-2026-0004', '2026-11-02T09:16:30.000Z'::timestamptz),
  ('520943ad-2143-4792-8a7c-fdf71a652e54'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'adjustment', 8, '908d90cf-7337-42f0-8a4a-23c544f1295e'::uuid, 'Physical count found 8 additional air filter elements on the shelf.', '2026-11-04T09:18:00.000Z'::timestamptz),
  ('59850619-3a25-4d3c-8d92-08778e1e80da'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 250, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'Goods received against PUR-2026-0006', '2026-11-05T09:19:30.000Z'::timestamptz),
  ('a98c5627-4d2b-47be-836e-d529ebb72988'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 150, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'Goods received against PUR-2026-0006', '2026-11-05T09:19:30.000Z'::timestamptz),
  ('93f42e16-4fc0-430f-853f-214411a0c28d'::uuid, 'c7348dd6-0b8e-451f-8314-0bb8ceebc259'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'receipt', 120, 'd0f33dea-5761-4891-81fa-a4d0d345bbc7'::uuid, 'Goods received against PUR-2026-0006', '2026-11-05T09:19:30.000Z'::timestamptz),
  ('9eedbc44-9f14-4303-8af3-a53a4e36fce9'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -60, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('1853e1bf-cff9-42ca-81cf-55995a841e1c'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 60, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('41fe7426-a2ed-4d79-8b0e-6688d30e7033'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -30, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('280c4d1d-84ed-428c-82d8-dbdba290911a'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 30, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('ee951ffc-917c-47af-8fcb-524ebf2a6f81'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'transfer_out', -40, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('b54a3b77-9087-4a8e-867a-e8c5c4faf954'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'transfer_in', 40, '944d1ed5-c104-48a2-8993-333fcfe741f4'::uuid, 'Transfer TRF-2026-0003', '2026-11-07T09:21:00.000Z'::timestamptz),
  ('310f5120-bb2f-4d65-8211-d7ca0841c707'::uuid, 'c8348f69-0a8e-438c-8414-0d4bcdebc0c6'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -40, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'Goods dispatched against SAL-2026-0005', '2026-11-09T09:22:30.000Z'::timestamptz),
  ('a2ab0eea-d183-46fb-8ea6-3e807f3ffe31'::uuid, 'c6348c43-0c8e-46b2-8614-1071cbebbda0'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -25, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'Goods dispatched against SAL-2026-0005', '2026-11-09T09:22:30.000Z'::timestamptz),
  ('d4cbbef4-83b6-4bed-8ca7-4d12f5f524a3'::uuid, '672d9f01-86e4-4328-8824-97af236b494e'::uuid, 'c2ea4149-d8f4-451a-8737-b997a42d4a40'::uuid, 'issue', -15, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'Goods dispatched against SAL-2026-0005', '2026-11-09T09:22:30.000Z'::timestamptz),
  ('28a17d23-fa08-42c2-8922-d325b4d2076c'::uuid, '47241b5a-dad9-4523-80e6-d070d89dc819'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 60, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'Goods received against PUR-2026-0007', '2026-11-10T09:24:00.000Z'::timestamptz),
  ('1f0aec00-d21f-4f15-85f1-ba92b906997f'::uuid, '48241ced-d9d9-4390-81e6-d203d79dc686'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 60, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'Goods received against PUR-2026-0007', '2026-11-10T09:24:00.000Z'::timestamptz),
  ('a9be1c97-5ed8-485e-8fd7-79110fda4780'::uuid, 'ccfc6c9e-3519-408f-89a4-1c64287fe275'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 25, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'Goods received against PUR-2026-0007', '2026-11-10T09:24:00.000Z'::timestamptz),
  ('f7b32910-ce3b-4671-88bd-e2661553f087'::uuid, 'cafa2ae1-bf11-4b08-87ab-85532a822432'::uuid, 'bfea3c90-d7f4-4387-8837-bb2aa72d4ef9'::uuid, 'receipt', 40, '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae'::uuid, 'Goods received against PUR-2026-0007', '2026-11-10T09:24:00.000Z'::timestamptz);

-- Rebuild balances from the ledger -----------------------------------------
select rebuild_inventory_balances();

-- Placeholder document attachments (no files in storage) --------------------
insert into documents (
  id, transaction_id, file_name, file_type, file_size, storage_path,
  is_placeholder, notes, uploaded_at, is_demo
) values
  ('86f826e0-2008-4afd-8687-7e9eb9826a1b'::uuid, '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad'::uuid, 'supplier-invoice-SBS-8841.pdf', 'application/pdf', 184320, null, true, 'Placeholder — attach the signed supplier invoice.', '2026-10-05T09:00:00.000Z'::timestamptz, true),
  ('01807c35-25ce-4e08-85b0-b2ff8a5935ba'::uuid, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'commercial-invoice-DMS-1042.pdf', 'application/pdf', 262144, null, true, 'Placeholder — attach the commercial invoice.', '2026-10-12T09:04:30.000Z'::timestamptz, true),
  ('00807aa2-26ce-4f9b-84b0-b16c8b59374d'::uuid, 'a6b3ed21-1d08-4188-8927-21238ef8dfea'::uuid, 'packing-list-DMS-1042.pdf', 'application/pdf', 96256, null, true, 'Placeholder — attach the packing list.', '2026-10-12T09:04:30.000Z'::timestamptz, true),
  ('02def8b3-a3d1-474a-83b3-9c418bb7b238'::uuid, 'faace087-6e7f-4c86-88c1-56cdfb4281bc'::uuid, 'bill-of-lading-DMS-1051.pdf', 'application/pdf', 311296, null, true, 'Placeholder — attach the bill of lading.', '2026-10-27T09:13:30.000Z'::timestamptz, true),
  ('8f2bf7a4-15db-4bff-8ce4-ce9e19828cf9'::uuid, '81c1577c-b6b3-49f3-8a3d-463e9865a0d5'::uuid, 'commercial-invoice-DMS-1063.pdf', 'application/pdf', 238592, null, true, 'Placeholder — attach the commercial invoice.', '2026-11-09T09:22:30.000Z'::timestamptz, true);

-- Audit log -----------------------------------------------------------------
insert into audit_logs (id, action, entity_type, entity_id, details, created_at) values
  ('6a0d66dc-acc9-4727-8893-7b424513541d'::uuid, 'transaction.created', 'transaction', '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad', '{"reference":"PUR-2026-0001","type":"purchase","status":"received"}'::jsonb, '2026-10-05T09:00:00.000Z'::timestamptz),
  ('3b19beda-6ddb-4da1-8fc2-14908f13aae7'::uuid, 'purchase.received', 'transaction', '3a691f0a-ac3c-4c97-80bc-1d30871ce0ad', '{"reference":"PUR-2026-0001"}'::jsonb, '2026-10-05T09:00:00.000Z'::timestamptz),
  ('bda7a5d3-c820-45e0-80db-3cf9d7341806'::uuid, 'transaction.created', 'transaction', 'fb5ff58f-a287-4812-84d8-2e5d38112780', '{"reference":"PUR-2026-0002","type":"purchase","status":"received"}'::jsonb, '2026-10-07T09:01:30.000Z'::timestamptz),
  ('86da784d-0543-423e-8048-a7d3950c73c4'::uuid, 'purchase.received', 'transaction', 'fb5ff58f-a287-4812-84d8-2e5d38112780', '{"reference":"PUR-2026-0002"}'::jsonb, '2026-10-07T09:01:30.000Z'::timestamptz),
  ('ec5b3966-786e-4be1-882c-e35850a92073'::uuid, 'transaction.created', 'transaction', '219efe20-9a47-41f1-8be7-6cf28bf3e53b', '{"reference":"TRF-2026-0001","type":"transfer","status":"completed"}'::jsonb, '2026-10-10T09:03:00.000Z'::timestamptz),
  ('4a050f24-45dd-4b3b-808b-10d60ed48eed'::uuid, 'transfer.completed', 'transaction', '219efe20-9a47-41f1-8be7-6cf28bf3e53b', '{"reference":"TRF-2026-0001"}'::jsonb, '2026-10-10T09:03:00.000Z'::timestamptz),
  ('368258fd-6369-406a-8d02-ae5fce965afc'::uuid, 'transaction.created', 'transaction', 'a6b3ed21-1d08-4188-8927-21238ef8dfea', '{"reference":"SAL-2026-0001","type":"sale","status":"dispatched"}'::jsonb, '2026-10-12T09:04:30.000Z'::timestamptz),
  ('18ca6ec7-3243-49b8-8054-c6f9b162fafa'::uuid, 'sale.dispatched', 'transaction', 'a6b3ed21-1d08-4188-8927-21238ef8dfea', '{"reference":"SAL-2026-0001"}'::jsonb, '2026-10-12T09:04:30.000Z'::timestamptz),
  ('73586c20-cfa3-4d93-8496-1c5e38dfa6c1'::uuid, 'transaction.created', 'transaction', '4499aef6-d7f8-4bf3-811a-8ca4af6f5631', '{"reference":"PUR-2026-0003","type":"purchase","status":"received"}'::jsonb, '2026-10-15T09:06:00.000Z'::timestamptz),
  ('e0b98a7e-da1f-4d0d-853a-bddca94bc71b'::uuid, 'purchase.received', 'transaction', '4499aef6-d7f8-4bf3-811a-8ca4af6f5631', '{"reference":"PUR-2026-0003"}'::jsonb, '2026-10-15T09:06:00.000Z'::timestamptz),
  ('fd6a8567-539f-469c-888c-f595cb224e4a'::uuid, 'transaction.created', 'transaction', 'f8c08f8b-10a1-4e6a-869f-a0599b608308', '{"reference":"SAL-2026-0002","type":"sale","status":"dispatched"}'::jsonb, '2026-10-18T09:07:30.000Z'::timestamptz),
  ('75c8fee1-22b2-479a-8890-b3df95b01298'::uuid, 'sale.dispatched', 'transaction', 'f8c08f8b-10a1-4e6a-869f-a0599b608308', '{"reference":"SAL-2026-0002"}'::jsonb, '2026-10-18T09:07:30.000Z'::timestamptz),
  ('35a66aaa-8e0b-49bd-87fc-b714e8436407'::uuid, 'transaction.created', 'transaction', '85f33f9c-b955-47b5-8376-fc5e818c7777', '{"reference":"ADJ-2026-0001","type":"adjustment","status":"completed"}'::jsonb, '2026-10-20T09:09:00.000Z'::timestamptz),
  ('defe14f8-6993-4787-8205-ea32d1485681'::uuid, 'adjustment.applied', 'transaction', '85f33f9c-b955-47b5-8376-fc5e818c7777', '{"reference":"ADJ-2026-0001"}'::jsonb, '2026-10-20T09:09:00.000Z'::timestamptz),
  ('799f1b21-c573-4326-8810-a36baba24f40'::uuid, 'transaction.created', 'transaction', '0d746345-bd8f-4e00-8ee4-96c71d08c192', '{"reference":"PUR-2026-0004","type":"purchase","status":"received"}'::jsonb, '2026-10-22T09:10:30.000Z'::timestamptz),
  ('2153437b-319d-47e4-89a6-f7853db6119e'::uuid, 'purchase.received', 'transaction', '0d746345-bd8f-4e00-8ee4-96c71d08c192', '{"reference":"PUR-2026-0004"}'::jsonb, '2026-10-22T09:10:30.000Z'::timestamptz),
  ('1f105d84-4ea9-448f-8810-ad3a2ba1c1e5'::uuid, 'transaction.created', 'transaction', '16ef14d6-23b7-46e7-800c-f90cd9a43d15', '{"reference":"TRF-2026-0002","type":"transfer","status":"completed"}'::jsonb, '2026-10-25T09:12:00.000Z'::timestamptz),
  ('e51e63e2-5f3f-4b69-8828-89c83788922f'::uuid, 'transfer.completed', 'transaction', '16ef14d6-23b7-46e7-800c-f90cd9a43d15', '{"reference":"TRF-2026-0002"}'::jsonb, '2026-10-25T09:12:00.000Z'::timestamptz),
  ('8ed7ea5b-3beb-4ac8-87b0-5f719466302e'::uuid, 'transaction.created', 'transaction', 'faace087-6e7f-4c86-88c1-56cdfb4281bc', '{"reference":"SAL-2026-0003","type":"sale","status":"dispatched"}'::jsonb, '2026-10-27T09:13:30.000Z'::timestamptz),
  ('ea923435-83fb-4546-8e8b-6e8be9d40bac'::uuid, 'sale.dispatched', 'transaction', 'faace087-6e7f-4c86-88c1-56cdfb4281bc', '{"reference":"SAL-2026-0003"}'::jsonb, '2026-10-27T09:13:30.000Z'::timestamptz),
  ('2da45763-80da-4792-8586-89a5ae775fe4'::uuid, 'transaction.created', 'transaction', 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4', '{"reference":"PUR-2026-0005","type":"purchase","status":"received"}'::jsonb, '2026-10-29T09:15:00.000Z'::timestamptz),
  ('f5503c5d-506f-4660-81c0-0deff14b3042'::uuid, 'purchase.received', 'transaction', 'c8edfb29-c593-4ef2-8911-ca83b57bb1a4', '{"reference":"PUR-2026-0005"}'::jsonb, '2026-10-29T09:15:00.000Z'::timestamptz),
  ('6ccf966c-35fc-4f89-88b7-18ee04f3cabb'::uuid, 'transaction.created', 'transaction', '3eefd9e0-d28c-4707-829c-1cdabc087559', '{"reference":"SAL-2026-0004","type":"sale","status":"dispatched"}'::jsonb, '2026-11-02T09:16:30.000Z'::timestamptz),
  ('a48dd26a-0931-45e3-8c9b-636cf9396995'::uuid, 'sale.dispatched', 'transaction', '3eefd9e0-d28c-4707-829c-1cdabc087559', '{"reference":"SAL-2026-0004"}'::jsonb, '2026-11-02T09:16:30.000Z'::timestamptz),
  ('c285ef4d-74fe-4828-806b-973b4d3f4c6e'::uuid, 'transaction.created', 'transaction', '908d90cf-7337-42f0-8a4a-23c544f1295e', '{"reference":"ADJ-2026-0002","type":"adjustment","status":"completed"}'::jsonb, '2026-11-04T09:18:00.000Z'::timestamptz),
  ('758f5857-ab80-4ba6-825c-421553788aec'::uuid, 'adjustment.applied', 'transaction', '908d90cf-7337-42f0-8a4a-23c544f1295e', '{"reference":"ADJ-2026-0002"}'::jsonb, '2026-11-04T09:18:00.000Z'::timestamptz),
  ('71c9c376-fdaf-426f-89ef-2c646a0ebd25'::uuid, 'transaction.created', 'transaction', 'd0f33dea-5761-4891-81fa-a4d0d345bbc7', '{"reference":"PUR-2026-0006","type":"purchase","status":"received"}'::jsonb, '2026-11-05T09:19:30.000Z'::timestamptz),
  ('2e645834-1ed9-4949-8a6e-08c2289d356f'::uuid, 'purchase.received', 'transaction', 'd0f33dea-5761-4891-81fa-a4d0d345bbc7', '{"reference":"PUR-2026-0006"}'::jsonb, '2026-11-05T09:19:30.000Z'::timestamptz),
  ('07754037-a1d0-45ae-8ea4-55c97926cee8'::uuid, 'transaction.created', 'transaction', '944d1ed5-c104-48a2-8993-333fcfe741f4', '{"reference":"TRF-2026-0003","type":"transfer","status":"completed"}'::jsonb, '2026-11-07T09:21:00.000Z'::timestamptz),
  ('890c1cf1-57ae-452c-89e3-0f23ef50a066'::uuid, 'transfer.completed', 'transaction', '944d1ed5-c104-48a2-8993-333fcfe741f4', '{"reference":"TRF-2026-0003"}'::jsonb, '2026-11-07T09:21:00.000Z'::timestamptz),
  ('0caf3730-390b-4765-80a8-32d22e17ba2f'::uuid, 'transaction.created', 'transaction', '81c1577c-b6b3-49f3-8a3d-463e9865a0d5', '{"reference":"SAL-2026-0005","type":"sale","status":"dispatched"}'::jsonb, '2026-11-09T09:22:30.000Z'::timestamptz),
  ('c29e6a8e-a563-4baf-8a53-92a01aa2bf09'::uuid, 'sale.dispatched', 'transaction', '81c1577c-b6b3-49f3-8a3d-463e9865a0d5', '{"reference":"SAL-2026-0005"}'::jsonb, '2026-11-09T09:22:30.000Z'::timestamptz),
  ('e8d1e871-0ecc-4d24-898f-86af75306652'::uuid, 'transaction.created', 'transaction', '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae', '{"reference":"PUR-2026-0007","type":"purchase","status":"received"}'::jsonb, '2026-11-10T09:24:00.000Z'::timestamptz),
  ('c3d58f8b-f581-4a82-83c5-9789d130ba20'::uuid, 'purchase.received', 'transaction', '12a3dd0b-b3c3-48e0-8404-b7c129ce78ae', '{"reference":"PUR-2026-0007"}'::jsonb, '2026-11-10T09:24:00.000Z'::timestamptz),
  ('4932363a-5629-41fb-849e-9b68d32c8949'::uuid, 'transaction.created', 'transaction', '834ad6d6-828c-430d-8939-97443f188ce3', '{"reference":"PUR-2026-0008","type":"purchase","status":"draft"}'::jsonb, '2026-11-11T09:25:30.000Z'::timestamptz),
  ('c9322c6b-d88c-43ca-8fa3-a3dd84f6a13c'::uuid, 'transaction.created', 'transaction', '9a8cd909-9b19-4366-835f-789bd3356cf0', '{"reference":"SAL-2026-0006","type":"sale","status":"draft"}'::jsonb, '2026-11-12T09:27:00.000Z'::timestamptz);

-- Reference counters, so new documents continue the seeded sequence ---------
insert into transaction_counters (prefix, year, last_value) values
  ('PUR', 2026, 8),
  ('TRF', 2026, 3),
  ('SAL', 2026, 6),
  ('ADJ', 2026, 2);

commit;

-- Sanity check: expected 20 products, 2 warehouses, 19 transactions.
select
  (select count(*) from products) as products,
  (select count(*) from warehouses) as warehouses,
  (select count(*) from transactions) as transactions,
  (select count(*) from inventory_movements) as movements,
  (select coalesce(sum(quantity), 0) from inventory_balances) as total_stock;
