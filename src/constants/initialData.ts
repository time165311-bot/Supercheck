import { ListConfig, RoomDef } from '../types';

/**
 * INITIAL_MASTER_DATA
 * ผู้ใช้สามารถนำเนื้อหาทั้งหมดจากไฟล์ master_app_data.json ที่ดาวน์โหลดมาวางทับค่าตัวแปรนี้ได้
 * เพื่อให้ AI Studio Preview โหลดและซิงค์ข้อมูลให้เหมือนกับหน้าเว็บจริง 100%
 */
export const INITIAL_MASTER_DATA: any = null;

export const ROOMS: RoomDef[] = [
  { id: 'or3', n: 'OR 3', l: 'OR 3', x: 255, y: 595, w: 130, h: 325, c: '#0ea5e9', m: 1, seed: 1 },
  { id: 'or2', n: 'OR 2', l: 'OR 2', x: 385, y: 595, w: 147, h: 325, c: '#0ea5e9', m: 1, seed: 1 },
  { id: 'or1', n: 'OR 1', l: 'OR 1', x: 532, y: 595, w: 152, h: 325, c: '#0ea5e9', m: 1, seed: 1 },
  { id: 'pacu', n: 'ห้องพักฟื้น', l: 'พัก|ฟื้น', x: 684, y: 605, w: 100, h: 315, c: '#8b5cf6', m: 1, seed: 1 },
  { id: 'ster', n: 'ห้องเก็บ Sterile', l: 'Sterile', x: 788, y: 605, w: 78, h: 315, c: '#64748b', m: 1, seed: 0 },
  { id: 'mn1', n: 'MINOR 1', l: 'MINOR|1', x: 866, y: 610, w: 85, h: 310, c: '#06b6d4', m: 1, seed: 1 },
  { id: 'mn2', n: 'MINOR 2', l: 'MINOR|2', x: 953, y: 610, w: 92, h: 310, c: '#06b6d4', m: 1, seed: 1 },
  { id: 'mn3', n: 'MINOR 3', l: 'MINOR 3', x: 1053, y: 515, w: 138, h: 150, c: '#06b6d4', m: 1, seed: 1 },
  { id: 'tool', n: 'ห้องจัดเครื่องมือ', l: 'จัด|เครื่องมือ', x: 313, y: 920, w: 150, h: 100, c: '#0ea5e9', m: 1, seed: 0 },
  { id: 'sup', n: 'ห้องเก็บพัสดุ', l: 'เก็บ|พัสดุ', x: 1088, y: 928, w: 98, h: 100, c: '#64748b', m: 1, seed: 0 },
  { id: 'anes', n: 'ห้องวิสัญญี', l: 'ห้อง|วิสัญญี', x: 782, y: 1028, w: 164, h: 200, c: '#f59e0b', m: 1, seed: 0 },
  { id: 'prep', n: 'ห้องเตรียมก่อนผ่าตัด', l: 'เตรียม|ก่อนผ่าตัด', x: 778, y: 1228, w: 160, h: 240, c: '#3b82f6', m: 1, seed: 0 },
  { id: 'linen', n: 'ห้องผ้า', l: 'ห้องผ้า', x: 775, y: 1468, w: 158, h: 140, c: '#64748b', m: 1, seed: 0 },
  { id: 'store', n: 'ห้องเก็บของ', l: 'ห้อง|เก็บของ', x: 771, y: 1608, w: 158, h: 138, c: '#64748b', m: 1, seed: 1 },
  { id: 'recv', n: 'ห้องรับผู้ป่วย', l: 'รับผู้ป่วย', x: 536, y: 1420, w: 142, h: 140, c: '#3b82f6', m: 1, seed: 0 },
  { id: 'nurse', n: 'เคาน์เตอร์พยาบาล', l: 'เคาน์เตอร์', x: 534, y: 1176, w: 146, h: 50, c: '#3b82f6', m: 1, seed: 0 },
  { id: 'd1', n: '', l: 'น้ำชาย', x: 88, y: 1120, w: 105, h: 150, c: '#cbd5e1', m: 0 },
  { id: 'd2', n: '', l: 'น้ำหญิง', x: 96, y: 1270, w: 98, h: 147, c: '#cbd5e1', m: 0 },
  { id: 'd3', n: '', l: 'อาหาร', x: 108, y: 1513, w: 95, h: 187, c: '#cbd5e1', m: 0 },
  { id: 'd4', n: '', l: 'พัก จนท.', x: 205, y: 1700, w: 125, h: 92, c: '#cbd5e1', m: 0 },
  { id: 'd5', n: '', l: 'เปลี่ยนชุดชาย', x: 320, y: 1223, w: 145, h: 98, c: '#cbd5e1', m: 0 },
  { id: 'd6', n: '', l: 'เปลี่ยนชุดหญิง', x: 320, y: 1321, w: 145, h: 97, c: '#cbd5e1', m: 0 },
  { id: 'd7', n: '', l: 'หัวหน้า', x: 535, y: 1322, w: 72, h: 95, c: '#cbd5e1', m: 0 },
  { id: 'd8', n: '', l: 'บันไดหนีไฟ', x: 1098, y: 665, w: 88, h: 263, c: '#cbd5e1', m: 0 },
  { id: 'd9', n: '', l: 'ลิฟท์', x: 400, y: 1560, w: 68, h: 230, c: '#cbd5e1', m: 0 },
  { id: 'd10', n: '', l: 'ลิฟท์ด้านนอก', x: 536, y: 1560, w: 142, h: 230, c: '#cbd5e1', m: 0 },
];

export const CORRIDORS: [number, number, number, number][] = [
  [165, 490, 888, 115],
  [165, 490, 100, 630],
  [265, 1020, 515, 205],
  [193, 1120, 127, 440],
  [193, 1418, 343, 142],
  [465, 1226, 70, 194],
  [463, 920, 221, 100],
  [684, 920, 404, 108],
  [1045, 665, 53, 263],
  [680, 1020, 98, 780],
];

export const CORRIDOR_LABELS: [string, number, number][] = [
  ['ทางเดินหน้า OR', 573, 978],
  ['ทางเดินหน้า MINOR', 886, 980],
  ['ทางเดินหลัก', 470, 1108],
  ['ทางเดินรอบห้องผ่าตัด', 560, 555],
];

// Helper to get formatted sample future dates
export const getSampleExpDate = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
};

export type SubExpDef = { label: string; exp: string; qty: number; hasNoExp?: boolean };
export const makeSubItemDef = (defs: SubExpDef[]) => ({
  checkType: 'sub_items' as const,
  subItems: defs.map((d) => d.label),
  subItemQuantities: defs.map((d) => d.qty),
  subExps: defs.map((d) => ({
    label: d.label,
    exp: d.hasNoExp ? '-' : d.exp,
    qty: d.qty,
    hasNoExp: Boolean(d.hasNoExp || !d.exp || d.exp === '-'),
  })),
  exp: defs.every((d) => d.hasNoExp || !d.exp || d.exp === '-')
    ? ''
    : defs.map((d) => `${d.label}: ${d.hasNoExp || !d.exp ? '-' : d.exp}`).join(', '),
});

// ==========================================
// 1. รายการอุปกรณ์ กระเป๋ายา Emergency (BAG - มาตรฐาน 22 รายการ)
// ==========================================
export const buildStandard22BagItems = () => {
  const makeSubItem = makeSubItemDef;

  const air = 'อุปกรณ์ช่วยหายใจ (Airway)';
  const iv = 'อุปกรณ์ให้สารน้ำและฉีดยา (IV & Injection)';
  const sol = 'เวชภัณฑ์และสารน้ำ (Solutions & Dressing)';

  return [
    {
      id: 'BAG-01',
      code: 'BAG-01',
      no: '1',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Laryngoscope blade No.3',
      qty: '1 อัน',
      unitText: '1 อัน',
      spec: 'ใบมีดส่องกล่องเสียงเบอร์ 3',
      source: 'เงินบำรุง',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-02',
      code: 'BAG-02',
      no: '2',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Endotracheal tube No. 4.5, 5, 5.5, 6, 6.5, 7, 7.5',
      qty: 'อย่างละ 1 เส้น',
      unitText: 'อย่างละ 1 เส้น',
      spec: 'ท่อช่วยหายใจปลอดเชื้อพร้อม cuff เบอร์ 4.5, 5, 5.5, 6, 6.5, 7, 7.5',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'No.4.5', exp: '2029-05-01', qty: 1 },
        { label: 'No.5', exp: '2027-01-01', qty: 1 },
        { label: 'No.5.5', exp: '2028-12-01', qty: 1 },
        { label: 'No.6', exp: '2029-07-01', qty: 1 },
        { label: 'No.6.5', exp: '2029-07-01', qty: 1 },
        { label: 'No.7', exp: '2028-12-01', qty: 1 },
        { label: 'No.7.5', exp: '2028-12-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'BAG-03',
      code: 'BAG-03',
      no: '3',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Stylet ผู้ใหญ่/เด็ก',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ลวดนำทางท่อช่วยหายใจ (ผู้ใหญ่/เด็ก)',
      source: 'เงินบำรุง',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'ผู้ใหญ่', exp: '-', qty: 1, hasNoExp: true },
        { label: 'เด็ก', exp: '-', qty: 1, hasNoExp: true },
      ]),
      img: '',
    },
    {
      id: 'BAG-04',
      code: 'BAG-04',
      no: '4',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Oral airway No. 2, 3, 4',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ท่อเปิดทางเดินหายใจทางปากเบอร์ 2, 3, 4',
      source: 'คลังพัสดุ',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'No.2', exp: '2027-12-01', qty: 1 },
        { label: 'No.3', exp: '2030-05-26', qty: 1 },
        { label: 'No.4', exp: '2027-12-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'BAG-05',
      code: 'BAG-05',
      no: '5',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Syring blow cuff',
      qty: '2 อัน',
      unitText: '2 อัน',
      spec: 'กระบอกฉีดยาสำหรับ blow cuff',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-06',
      code: 'BAG-06',
      no: '6',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Tape ติด tube',
      qty: '1 อัน',
      unitText: '1 อัน',
      spec: 'เทปสำหรับยึดท่อช่วยหายใจ',
      source: 'คลังพัสดุ',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-07',
      code: 'BAG-07',
      no: '7',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Suction No. 14, 12, 10',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'สายดูดเสมหะปลอดเชื้อเบอร์ 14, 12, 10',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'No.14', exp: '2028-07-25', qty: 2 },
        { label: 'No.12', exp: '2029-02-28', qty: 2 },
        { label: 'No.10', exp: '2028-11-21', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-08',
      code: 'BAG-08',
      no: '8',
      groupName: air,
      category: air,
      location: air,
      type: 'bag',
      name: 'Stethoscope',
      qty: '1 อัน',
      unitText: '1 อัน',
      spec: 'หูฟังตรวจฟังเสียงปอดและหัวใจ',
      source: 'เงินบำรุง',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-09',
      code: 'BAG-09',
      no: '9',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'IV set ผู้ใหญ่/เด็ก',
      qty: '1 set',
      unitText: '1 set',
      spec: 'ชุดให้สารน้ำทางหลอดเลือดดำ (ผู้ใหญ่/เด็ก)',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'ผู้ใหญ่', exp: '2027-07-01', qty: 1 },
        { label: 'เด็ก', exp: '2027-09-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'BAG-10',
      code: 'BAG-10',
      no: '10',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'Extension tube ผู้ใหญ่/เด็ก / T-way',
      qty: '1, 1 / 2 อัน',
      unitText: '1, 1 / 2 อัน',
      spec: 'สายเพิ่มความยาวสายน้ำเกลือผู้ใหญ่/เด็ก และ Three-way',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'ผู้ใหญ่', exp: '2027-12-01', qty: 1 },
        { label: 'เด็ก', exp: '2027-09-01', qty: 1 },
        { label: 'T-way', exp: '2028-11-01', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-11',
      code: 'BAG-11',
      no: '11',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'หัวเข็ม No. 18, 20, 21, 25',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'หัวเข็มฉีดยาปลอดเชื้อเบอร์ 18, 20, 21, 25',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'No.18', exp: '2029-12-01', qty: 2 },
        { label: 'No.20', exp: '2029-11-03', qty: 2 },
        { label: 'No.21', exp: '2027-09-01', qty: 2 },
        { label: 'No.25', exp: '2027-12-31', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-12',
      code: 'BAG-12',
      no: '12',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'Syring 3cc, 5cc, 10cc',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'กระบอกฉีดยาพลาสติกปลอดเชื้อ 3cc, 5cc, 10cc',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: '3cc', exp: '2029-12-01', qty: 2 },
        { label: '5cc', exp: '2027-04-01', qty: 2 },
        { label: '10cc', exp: '2028-12-01', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-13',
      code: 'BAG-13',
      no: '13',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'IV catheter No. 18, 20, 22, 24',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'เข็มแทงเปิดเส้นหลอดเลือดดำปลอดเชื้อเบอร์ 18, 20, 22, 24',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'No.18', exp: '2030-07-01', qty: 2 },
        { label: 'No.20', exp: '2029-06-30', qty: 2 },
        { label: 'No.22', exp: '2028-09-01', qty: 2 },
        { label: 'No.24', exp: '2030-01-01', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-14',
      code: 'BAG-14',
      no: '14',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'bag',
      name: 'Tourniquet',
      qty: '1 อัน',
      unitText: '1 อัน',
      spec: 'สายรัดแขนสำหรับเปิดเส้นหลอดเลือดดำ',
      source: 'เงินบำรุง',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-15',
      code: 'BAG-15',
      no: '15',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'Alcohol',
      qty: '1 อัน',
      unitText: '1 อัน',
      spec: 'แอลกอฮอล์สำหรับเช็ดทำความสะอาดฆ่าเชื้อ',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-16',
      code: 'BAG-16',
      no: '16',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: '5% D/N/2 500CC',
      qty: '1 ขวด',
      unitText: '1 ขวด',
      spec: 'สารน้ำ 5% Dextrose in 0.45% Sodium Chloride 500 cc',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '2027-05-01',
      img: '',
    },
    {
      id: 'BAG-17',
      code: 'BAG-17',
      no: '17',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: '0.9% NSS 100 CC. / 500cc / 10cc',
      qty: '1 / 1 ขวด',
      unitText: '1 / 1 ขวด',
      spec: 'สารละลายน้ำเกลือนอร์มัลซาไลน์ปลอดเชื้อ',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '2029-12-01',
      img: '',
    },
    {
      id: 'BAG-18',
      code: 'BAG-18',
      no: '18',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'Sterile water 10 cc.',
      qty: '1 / 1 / 2 ขวด',
      unitText: '1 / 1 / 2 ขวด',
      spec: 'น้ำกลั่นปราศจากเชื้อ เบอร์ 10, เบอร์ 20, เบอร์ 21',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'เบอร์ 10', exp: '2028-04-01', qty: 1 },
        { label: 'เบอร์ 20', exp: '2029-09-01', qty: 1 },
        { label: 'เบอร์ 21', exp: '2027-01-01', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'BAG-19',
      code: 'BAG-19',
      no: '19',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'Tensoplast',
      qty: '3 ขวด',
      unitText: '3 ขวด',
      spec: 'พลาสเตอร์ปิดแผลสำเร็จรูป',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '2027-02-01',
      img: '',
    },
    {
      id: 'BAG-20',
      code: 'BAG-20',
      no: '20',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'Betadine, Ammonia',
      qty: '3 อัน',
      unitText: '3 อัน',
      spec: 'น้ำยาฆ่าเชื้อเบตาดีนและแอมโมเนียหอม',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '',
      img: '',
    },
    {
      id: 'BAG-21',
      code: 'BAG-21',
      no: '21',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'สำลีแห้ง, ถุงมือ',
      qty: '1, 1 ขวด',
      unitText: '1, 1 ขวด',
      spec: 'สำลีแห้งและถุงมือแพทย์ปลอดเชื้อ',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      ...makeSubItem([
        { label: 'สำลีแห้ง', exp: '2027-03-06', qty: 1 },
        { label: 'ถุงมือ', exp: '2027-04-10', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'BAG-22',
      code: 'BAG-22',
      no: '22',
      groupName: sol,
      category: sol,
      location: sol,
      type: 'bag',
      name: 'Micropore, Transpore, เชือก, ใบเลื่อย',
      qty: '1, 1 อัน',
      unitText: '1, 1 อัน',
      spec: 'เทปแต่งแผลทางการแพทย์ไมโครพอร์ ทรานสพอร์ เชือก และใบเลื่อย',
      source: 'คลังยา',
      date: '1 ม.ค. 68',
      checkType: 'single' as const,
      exp: '2026-12-01',
      img: '',
    },
  ];
};

export const EMERGENCY_BAG_MASTER_ITEMS = buildStandard22BagItems().map((it, idx) => ({
  id: idx + 1,
  name: it.name,
  amount: it.qty,
  defaultExp: it.exp,
}));

export const buildStandard22BagListConfig = (): ListConfig => {
  const groups: Record<string, any[]> = {};
  buildStandard22BagItems().forEach(({ groupName, ...item }) => {
    if (!groups[groupName]) groups[groupName] = [];
    groups[groupName].push(item);
  });
  return {
    title: 'เช็คกระเป๋าอีเมอร์เจนซี่',
    sheet: 'กระเป๋า Emergency',
    groups,
  };
};

// ==========================================
// 2. รายการอุปกรณ์ รถ Emergency (CAR - มาตรฐาน 38 รายการ ปรับปรุง มิย.69)
// ==========================================
export const buildStandard44CrashCartItems = () => {
  const air = 'อุปกรณ์สำหรับใส่ท่อช่วยหายใจ';
  const iv = 'อุปกรณ์สำหรับให้สารละลายทางหลอดเลือดดำ';
  const ready = 'วัสดุและอุปกรณ์เตรียมพร้อมใช้';

  return [
    // --- หมวดที่ 1: อุปกรณ์สำหรับใส่ท่อช่วยหายใจ (18 รายการ) ---
    {
      id: 'CART-01',
      code: 'CART-01',
      no: '1',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '1. Laryngoscope + blade No. 1, 2, 3, 4',
      qty: 'No.1,2,4 อย่างละ 1 / No.3 จำนวน 2 อัน',
      unitText: 'No.1,2,4 อย่างละ 1 / No.3 จำนวน 2 อัน',
      spec: 'ชุดส่องกล่องเสียงด้ามพร้อมใบมีดเบอร์ 1, 2, 3 และ 4 (ใบมีดเบอร์ 3 ตรวจนับจริง 2 อัน)',
      source: 'เงินบำรุง',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 1', exp: '-', qty: 1, hasNoExp: true },
        { label: 'No. 2', exp: '-', qty: 1, hasNoExp: true },
        { label: 'No. 3', exp: '-', qty: 2, hasNoExp: true },
        { label: 'No. 4', exp: '-', qty: 1, hasNoExp: true },
      ]),
      img: '',
    },
    {
      id: 'CART-02',
      code: 'CART-02',
      no: '2',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '2. Endotracheal tube No. 4.5, 5, 6, 6.5, 7, 7.5',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ท่อช่วยหายใจปลอดเชื้อเบอร์ 4.5, 5, 6, 6.5, 7 และ 7.5',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 4.5', exp: '2029-03-11', qty: 1 },
        { label: 'No. 5', exp: '2027-01-01', qty: 1 },
        { label: 'No. 6', exp: '2029-07-01', qty: 1 },
        { label: 'No. 6.5', exp: '2029-07-01', qty: 1 },
        { label: 'No. 7', exp: '2028-12-01', qty: 1 },
        { label: 'No. 7.5', exp: '2028-02-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'CART-03',
      code: 'CART-03',
      no: '3',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '3. LMA No. 2, 3, 4',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'หน้ากากครอบกล่องเสียง LMA เบอร์ 2, 3, 4',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 2', exp: '2028-03-28', qty: 1 },
        { label: 'No. 3', exp: '2029-09-09', qty: 1 },
        { label: 'No. 4', exp: '2029-09-09', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'CART-04',
      code: 'CART-04',
      no: '4',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '4. Oral airway No. 2, 3, 4',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ท่อเปิดทางเดินหายใจทางปากเบอร์ 2, 3, 4',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 2', exp: '2030-09-04', qty: 1 },
        { label: 'No. 3', exp: '2030-05-24', qty: 1 },
        { label: 'No. 4', exp: '2027-12-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'CART-05',
      code: 'CART-05',
      no: '5',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '5. Nasal airway No. 6.5, 7, 7.5',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ท่อเปิดทางเดินหายใจทางจมูกเบอร์ 6.5, 7, 7.5',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 6.5', exp: '2030-09-09', qty: 1 },
        { label: 'No. 7', exp: '2027-10-27', qty: 1 },
        { label: 'No. 7.5', exp: '2028-06-01', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'CART-06',
      code: 'CART-06',
      no: '6',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '6. Ambu bag (เด็ก, ผู้ใหญ่)',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ลูกสูบช่วยหายใจกู้ชีพสำหรับเด็กและผู้ใหญ่',
      source: 'เงินงบประมาณ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'เด็ก', exp: '2027-05-04', qty: 1 },
        { label: 'ผู้ใหญ่', exp: '2027-04-29', qty: 1 },
      ]),
      img: '',
    },
    {
      id: 'CART-07',
      code: 'CART-07',
      no: '7',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '7. Face Mask No. 1, 2, 3, 4',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'หน้ากากครอบจมูกและปากเบอร์ 1, 2, 3 และ 4',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 1', exp: '-', qty: 1, hasNoExp: true },
        { label: 'No. 2', exp: '-', qty: 1, hasNoExp: true },
        { label: 'No. 3', exp: '-', qty: 1, hasNoExp: true },
        { label: 'No. 4', exp: '-', qty: 1, hasNoExp: true },
      ]),
      img: '',
    },
    { id: 'CART-08', code: 'CART-08', no: '8', groupName: air, category: air, location: air, type: 'cart', name: '8. O2 Cannula (ผู้ใหญ่)', qty: '1 อัน', unitText: '1 อัน', spec: 'สายออกซิเจนแคนนูลาสำหรับผู้ใหญ่', source: 'คลังพัสดุ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-10-01', img: '' },
    {
      id: 'CART-09',
      code: 'CART-09',
      no: '9',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '9. O2 mask (เด็ก, ผู้ใหญ่)',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'หน้ากากให้ออกซิเจนชนิดเด็กและผู้ใหญ่',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'เด็ก', exp: '2028-06-25', qty: 1 },
        { label: 'ผู้ใหญ่', exp: '2030-09-01', qty: 1 },
      ]),
      img: '',
    },
    { id: 'CART-10', code: 'CART-10', no: '10', groupName: air, category: air, location: air, type: 'cart', name: '10. Set พ่นยา', qty: '1 อัน', unitText: '1 อัน', spec: 'ชุดอุปกรณ์สำหรับพ่นยาขยายหลอดลม (Nebulizer kit)', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-12-19', img: '' },
    { id: 'CART-11', code: 'CART-11', no: '11', groupName: air, category: air, location: air, type: 'cart', name: '11. สายต่อออกซิเจน', qty: '1 อัน', unitText: '1 อัน', spec: 'สายต่อออกซิเจนสำหรับถัง/แหล่งจ่ายออกซิเจน', source: 'คลังพัสดุ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2029-12-01', img: '' },
    {
      id: 'CART-12',
      code: 'CART-12',
      no: '12',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '12. สาย Suction No. 10, 12, 14',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'สายดูดเสมหะปลอดเชื้อเบอร์ 10, 12, 14 (ตรวจนับจริงอย่างละ 2 อัน)',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 10', exp: '2028-01-26', qty: 2 },
        { label: 'No. 12', exp: '2026-12-13', qty: 2 },
        { label: 'No. 14', exp: '2028-07-29', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'CART-13',
      code: 'CART-13',
      no: '13',
      groupName: air,
      category: air,
      location: air,
      type: 'cart',
      name: '13. Stylet (ใหญ่, กลาง, เล็ก)',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'ลวดนำทางท่อช่วยหายใจ (ใหญ่, กลาง, เล็ก)',
      source: 'เงินบำรุง',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'ใหญ่', exp: '2027-04-01', qty: 1 },
        { label: 'กลาง', exp: '2027-04-01', qty: 1 },
        { label: 'เล็ก', exp: '2027-04-01', qty: 1 },
      ]),
      img: '',
    },
    { id: 'CART-14', code: 'CART-14', no: '14', groupName: air, category: air, location: air, type: 'cart', name: '14. Magill forceps', qty: '1 อัน', unitText: '1 อัน', spec: 'คีมคีบสิ่งแปลกปลอมในทางเดินหายใจ', source: 'เงินบำรุง', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-04-01', img: '' },
    { id: 'CART-15', code: 'CART-15', no: '15', groupName: air, category: air, location: air, type: 'cart', name: '15. K-Y jelly', qty: '1 หลอด', unitText: '1 หลอด', spec: 'เจลหล่อลื่นปลอดเชื้อ', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-10-01', img: '' },
    { id: 'CART-16', code: 'CART-16', no: '16', groupName: air, category: air, location: air, type: 'cart', name: '16. Tape สำหรับยึดท่อช่วยหายใจ', qty: '4 เส้น', unitText: '4 เส้น', spec: 'สายยาง/เทปรัดยึดท่อช่วยหายใจ', source: 'คลังพัสดุ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-17', code: 'CART-17', no: '17', groupName: air, category: air, location: air, type: 'cart', name: '17. Syringe blow cuff', qty: '2 อัน', unitText: '2 อัน', spec: 'กระบอกฉีดยาสำหรับสูบลม cuff ETT', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-18', code: 'CART-18', no: '18', groupName: air, category: air, location: air, type: 'cart', name: '18. Stethoscope', qty: '1 อัน', unitText: '1 อัน', spec: 'หูฟังตรวจฟังเสียงปอดและหัวใจ', source: 'เงินบำรุง', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },

    // --- หมวดที่ 2: อุปกรณ์สำหรับให้สารละลายทางหลอดเลือดดำ (13 รายการ) ---
    {
      id: 'CART-19',
      code: 'CART-19',
      no: '19',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '1. IV Catheter No. 18, 20, 22, 24',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'เข็มเปิดเส้นหลอดเลือดดำเบอร์ 18, 20, 22 และ 24',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 18', exp: '2027-04-30', qty: 2 },
        { label: 'No. 20', exp: '2028-09-30', qty: 2 },
        { label: 'No. 22', exp: '2028-09-30', qty: 2 },
        { label: 'No. 24', exp: '2028-01-01', qty: 2 },
      ]),
      img: '',
    },
    {
      id: 'CART-20',
      code: 'CART-20',
      no: '20',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '2. IV Set (ใหญ่, เล็ก)',
      qty: 'อย่างละ 2 อัน',
      unitText: 'อย่างละ 2 อัน',
      spec: 'ชุดให้สารน้ำทางหลอดเลือดดำ (ใหญ่, เล็ก)',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'ใหญ่', exp: '2027-02-01', qty: 2 },
        { label: 'เล็ก', exp: '2027-08-01', qty: 2 },
      ]),
      img: '',
    },
    { id: 'CART-21', code: 'CART-21', no: '21', groupName: iv, category: iv, location: iv, type: 'cart', name: '3. Three way', qty: '3 อัน', unitText: '3 อัน', spec: 'ข้อต่อ 3 ทางสำหรับให้สารน้ำและยา', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2028-11-01', img: '' },
    {
      id: 'CART-22',
      code: 'CART-22',
      no: '22',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '4. Tourniquet, ใบเลื่อย, transpore',
      qty: 'อย่างละ 1 อัน',
      unitText: 'อย่างละ 1 อัน',
      spec: 'สายรัดแขน ใบเลื่อยตัดแอมพูล และพลาสเตอร์ transpore',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'Tourniquet', exp: '-', qty: 1, hasNoExp: true },
        { label: 'ใบเลื่อย', exp: '-', qty: 1, hasNoExp: true },
        { label: 'transpore', exp: '-', qty: 1, hasNoExp: true },
      ]),
      img: '',
    },
    {
      id: 'CART-23',
      code: 'CART-23',
      no: '23',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '5. Extension tube (ผู้ใหญ่, เด็ก) / Extension with T',
      qty: 'อย่างละ 2 อัน / 3 อัน',
      unitText: 'อย่างละ 2 อัน / 3 อัน',
      spec: 'สายต่อเพิ่มความยาวให้สารน้ำ (ผู้ใหญ่, เด็ก) และ Extension with T (ตรวจนับจริง 2, 2, 3 อัน)',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'ผู้ใหญ่', exp: '2027-07-01', qty: 2 },
        { label: 'เด็ก', exp: '2027-09-01', qty: 2 },
        { label: 'Extension with T', exp: '2027-10-01', qty: 3 },
      ]),
      img: '',
    },
    {
      id: 'CART-24',
      code: 'CART-24',
      no: '24',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '6. เข็มฉีดยา No. 18, 20, 21, 22, 24',
      qty: 'อย่างละ 5 อัน',
      unitText: 'อย่างละ 5 อัน',
      spec: 'เข็มฉีดยาปลอดเชื้อเบอร์ 18, 20, 21, 22 และ 24 (เบอร์ 18, 20, 21 ตรวจนับจริงอย่างละ 5 อัน)',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'No. 18', exp: '2029-12-01', qty: 5 },
        { label: 'No. 20', exp: '2029-01-01', qty: 5 },
        { label: 'No. 21', exp: '2028-10-01', qty: 5 },
        { label: 'No. 22', exp: '2027-09-01', qty: 5 },
        { label: 'No. 24', exp: '2027-12-01', qty: 5 },
      ]),
      img: '',
    },
    {
      id: 'CART-25',
      code: 'CART-25',
      no: '25',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '7. Syringe ขนาด 3, 5, 10 cc.',
      qty: 'อย่างละ 5 อัน',
      unitText: 'อย่างละ 5 อัน',
      spec: 'กระบอกฉีดยาปลอดเชื้อขนาด 3, 5 และ 10 cc.',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: '3 cc.', exp: '2029-06-01', qty: 5 },
        { label: '5 cc.', exp: '2030-04-01', qty: 5 },
        { label: '10 cc.', exp: '2028-12-01', qty: 5 },
      ]),
      img: '',
    },
    {
      id: 'CART-26',
      code: 'CART-26',
      no: '26',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '8. ถุงมือสะอาด, เชือก',
      qty: '3 คู่, 1 เส้น',
      unitText: '3 คู่, 1 เส้น',
      spec: 'ถุงมือสะอาด 3 คู่ และเชือก 1 เส้น',
      source: 'คลังพัสดุ',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'ถุงมือสะอาด (คู่)', exp: '-', qty: 3, hasNoExp: true },
        { label: 'เชือก (เส้น)', exp: '-', qty: 1, hasNoExp: true },
      ]),
      img: '',
    },
    { id: 'CART-27', code: 'CART-27', no: '27', groupName: iv, category: iv, location: iv, type: 'cart', name: '9. Alcohol', qty: '2 แผง', unitText: '2 แผง', spec: 'แผ่นแอลกอฮอล์ฆ่าเชื้อ', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-05-01', img: '' },
    { id: 'CART-28', code: 'CART-28', no: '28', groupName: iv, category: iv, location: iv, type: 'cart', name: '10. 5% D/N/2 500 ML', qty: '1 bag', unitText: '1 bag', spec: 'สารน้ำ 5% Dextrose in 0.45% NaCl ขนาด 500 ML', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2029-04-01', img: '' },
    { id: 'CART-29', code: 'CART-29', no: '29', groupName: iv, category: iv, location: iv, type: 'cart', name: '11. 0.9% NSS 1000 ML', qty: '1 bag', unitText: '1 bag', spec: 'สารน้ำ 0.9% Normal Saline Solution ขนาด 1000 ML', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2028-04-01', img: '' },
    {
      id: 'CART-30',
      code: 'CART-30',
      no: '30',
      groupName: iv,
      category: iv,
      location: iv,
      type: 'cart',
      name: '12. Acetar 1000 ml. / 5% D/W 500ml',
      qty: '1 bag / 3 bag',
      unitText: '1 bag / 3 bag',
      spec: 'สารน้ำ Acetar 1000 ml. (1 bag) และ 5% D/W 500ml (3 bag)',
      source: 'คลังยา',
      date: '2 พ.ย. 69',
      ...makeSubItemDef([
        { label: 'Acetar 1000 ml.', exp: '2028-03-01', qty: 1 },
        { label: '5% D/W 500ml', exp: '2027-01-31', qty: 3 },
      ]),
      img: '',
    },
    { id: 'CART-31', code: 'CART-31', no: '31', groupName: iv, category: iv, location: iv, type: 'cart', name: '13. น้ำกลั่น', qty: '3 amp', unitText: '3 amp', spec: 'น้ำกลั่นปลอดเชื้อสำหรับฉีด (Sterile water)', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },

    // --- หมวดที่ 3: วัสดุและอุปกรณ์เตรียมพร้อมใช้ (7 รายการ) ---
    { id: 'CART-32', code: 'CART-32', no: '32', groupName: ready, category: ready, location: ready, type: 'cart', name: '1. เครื่องวัดสัญญาณชีพ', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องติดตามสัญญาณชีพผู้ป่วย', source: 'เงินงบประมาณ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-33', code: 'CART-33', no: '33', groupName: ready, category: ready, location: ready, type: 'cart', name: '2. เครื่องดูดเสมหะ', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องดูดเสมหะพร้อมอุปกรณ์', source: 'เงินงบประมาณ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-34', code: 'CART-34', no: '34', groupName: ready, category: ready, location: ready, type: 'cart', name: '3. Flow meter', qty: '1 อัน', unitText: '1 อัน', spec: 'อุปกรณ์ควบคุมอัตราการไหลของออกซิเจน', source: 'เงินบำรุง', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-35', code: 'CART-35', no: '35', groupName: ready, category: ready, location: ready, type: 'cart', name: '4. O2 tank', qty: '2 tank', unitText: '2 tank', spec: 'ปริมาณแรงดันไม่ต่ำกว่า 500 PSI (บันทึกค่าล่าสุด 1450, 1700 PSI)', source: 'เงินบำรุง', date: '2 พ.ย. 69', checkType: 'single' as const, exp: 'แรงดัน ≥ 500 psi', readingUnit: 'psi', readingMin: 500, readingCount: 2, readingDefault: '1450, 1700', img: '' },
    { id: 'CART-36', code: 'CART-36', no: '36', groupName: ready, category: ready, location: ready, type: 'cart', name: '5. เครื่อง Defibrillator', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องกระตุกหัวใจไฟฟ้าพร้อมใช้งาน', source: 'เงินงบประมาณ', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-37', code: 'CART-37', no: '37', groupName: ready, category: ready, location: ready, type: 'cart', name: '6. กล่องยาฉุกเฉิน Emergency drug', qty: '1 กล่อง', unitText: '1 กล่อง', spec: 'กล่องยาฉุกเฉินปิดผนึกพร้อมใช้งาน', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-04-28', img: '' },
    { id: 'CART-38', code: 'CART-38', no: '38', groupName: ready, category: ready, location: ready, type: 'cart', name: '7. กล่องยาฉุกเฉิน High alert and urgency drug', qty: '1 กล่อง', unitText: '1 กล่อง', spec: 'กล่องยาความเสี่ยงสูงและยาเร่งด่วน', source: 'คลังยา', date: '2 พ.ย. 69', checkType: 'single' as const, exp: '2027-01-13', img: '' },
  ];
};

export const INITIAL_CRASH_CART_ITEMS = buildStandard44CrashCartItems();

export const EMERGENCY_CAR_MASTER_ITEMS = buildStandard44CrashCartItems().map((it, idx) => ({
  category: it.groupName,
  id: idx + 1,
  name: it.name,
  amount: it.qty,
  defaultExp: it.exp,
}));

export const buildStandard44CrashCartListConfig = (): ListConfig => {
  const groups: Record<string, any[]> = {};
  buildStandard44CrashCartItems().forEach(({ groupName, ...item }) => {
    if (!groups[groupName]) groups[groupName] = [];
    groups[groupName].push(item);
  });
  return {
    title: 'เช็ครถอีเมอร์เจนซี่',
    sheet: 'รถ Emergency',
    groups,
  };
};

export const DEFAULT_LISTS: Record<'bag' | 'cart' | string, ListConfig> = {
  bag: buildStandard22BagListConfig(),
  cart: buildStandard44CrashCartListConfig(),
};

export const GAS_SCRIPT_V5 = `/* ============================================================
   ระบบตรวจเช็กอุปกรณ์วิสัญญี — Google Apps Script (V5.3)
   คุณสมบัติ:
   1. ปฏิทิน Quick Jump รายเดือน กดเลือกวันที่เพื่อดูว่าวันนั้นบันทึกหมวดใดไว้บ้าง (ครุภัณฑ์/กระเป๋า/รถ/คลังยา) แล้ววาร์ปไปชีตนั้นทันที
   2. ชื่อชีตกระเป๋า/รถ/คลังยา ใช้รูปแบบรายเดือน (เช่น กระเป๋า_EMER_ธ.ค.69) อัปเดตทับชีตเดิมได้ต่อเนื่องทุกสัปดาห์
   3. ระบายสีแดงเฉพาะบรรทัดย่อยในคอลัมน์ EXP ที่ใกล้หมดอายุจริง และจัดรูปแบบ Audit Log / Ctrl+P ไร้ขอบจาง
   ============================================================ */

var WORKBOOK_MODE = 'SEPARATE_SHEETS';

var CFG = {
  font: 'Sarabun',
  fallbackFont: 'Sarabun',
  bodySize: 10,
  minRows: 10,
  // 14 คอลัมน์: ลำดับ | หมายเลขพัสดุ (ยาวบรรทัดเดียว) | SAP | รายการ | สเปก | แหล่งเงิน | ว/ด/ป | จำนวน | ภาษี% | ราคา | สถานที่ตั้ง | ใช้งานได้ | ใช้งานไม่ได้ | ไม่พบรายการ
  colWidths: [50, 166, 78, 122, 134, 66, 72, 56, 50, 94, 92, 62, 58, 68]
};
var NCOL = 14;
var HR = 6;
var SHEET_AUDIT = 'Audit Log';
var AUDIT_HEAD = ['เวลาบันทึก (Timestamp)', 'บัญชีผู้ใช้ (Username)', 'ชื่อ-นามสกุล', 'การกระทำ (Action)', 'รายละเอียด / ไอเทมที่แก้ไข', 'สถานที่ / ห้อง'];

// ----------------- 1. เมนูระบบ & ปฏิทิน Quick Jump (ข้างเมนูความช่วยเหลือ) -----------------
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    var mainMenu = ui.createMenu('🏥 ระบบงานวิสัญญี');
    mainMenu.addItem('📅 ปฏิทิน Quick Jump (ดูย้อนหลังรายวัน)', 'openQuickJumpDialog');
    mainMenu.addSeparator();

    var jumpMenu = ui.createMenu('⚡ วาร์ปชีตล่าสุดตามหมวด');
    jumpMenu.addItem('🏢 ชีตล่าสุด: ครุภัณฑ์', 'jumpToLatestEquipment');
    jumpMenu.addItem('🎒 ชีตล่าสุด: กระเป๋า Emergency', 'jumpToLatestBag');
    jumpMenu.addItem('🛒 ชีตล่าสุด: รถ Emergency', 'jumpToLatestCart');
    jumpMenu.addItem('💊 ชีตล่าสุด: คลังยา & สารน้ำ', 'jumpToLatestDrug');
    jumpMenu.addSeparator();
    jumpMenu.addItem('📋 ชีตประวัติบันทึก (Audit Log)', 'jumpToAuditLog');

    mainMenu.addSubMenu(jumpMenu);
    mainMenu.addToUi();
  } catch (e) {}
}

function jumpToLatestEquipment() { jumpToCategorySheet_('ครุภัณฑ์'); }
function jumpToLatestBag() { jumpToCategorySheet_('กระเป๋า'); }
function jumpToLatestCart() { jumpToCategorySheet_('รถ'); }
function jumpToLatestDrug() { jumpToCategorySheet_('คลังยา'); }
function jumpToAuditLog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_AUDIT);
  if (sh) ss.setActiveSheet(sh);
  else ss.toast('ยังไม่มีชีต Audit Log', 'แจ้งเตือน', 3);
}

function jumpToCategorySheet_(keyword) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var targetSheet = null;
  for (var i = sheets.length - 1; i >= 0; i--) {
    if (sheets[i].getName().indexOf(keyword) === 0) {
      targetSheet = sheets[i];
      break;
    }
  }
  if (targetSheet) {
    ss.setActiveSheet(targetSheet);
    ss.toast('วาร์ปไปยัง: ' + targetSheet.getName(), 'Quick Jump', 2);
  } else {
    ss.toast('ยังไม่มีการบันทึกข้อมูลในหมวด ' + keyword, 'ไม่พบชีต', 3);
  }
}

function getJumpSheetCatalog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets();
  var props = null;
  try { props = PropertiesService.getDocumentProperties(); } catch (e) {}
  var out = [];

  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    var name = sh.getName();
    var category = 'other';
    if (name.indexOf('กระเป๋า') === 0) category = 'bag';
    else if (name.indexOf('รถ') === 0) category = 'cart';
    else if (name.indexOf('คลังยา') === 0) category = 'drug';
    else if (name.indexOf('ครุภัณฑ์') === 0) category = 'eq';
    else if (name === SHEET_AUDIT) category = 'audit';

    var isoDate = '';
    try {
      if (props) {
        var savedIso = props.getProperty('SHEET_DATE_' + name);
        if (savedIso) isoDate = savedIso;
      }
    } catch (pe) {}

    if (!isoDate) {
      var m = name.match(/(\\d{2})(\\d{2})(\\d{4})(?:_รอบ\\d+)?$/);
      if (m) {
        var dd = m[1];
        var mm = m[2];
        var yyyy = parseInt(m[3], 10);
        if (yyyy > 2400) yyyy -= 543;
        isoDate = yyyy + '-' + mm + '-' + dd;
      }
    }

    out.push({
      name: name,
      category: category,
      isoDate: isoDate
    });
  }
  return out.reverse();
}

function activateSheetFromQuickJump(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) return { ok: false, message: 'ไม่พบชีต: ' + sheetName };
  ss.setActiveSheet(sh);
  ss.toast('เปิดชีต: ' + sheetName, 'Quick Jump', 2);
  return { ok: true, name: sheetName };
}

function openQuickJumpDialog() {
  var catalogJson = JSON.stringify(getJumpSheetCatalog());
  var todayIso = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  var htmlStr = ''
    + '<!DOCTYPE html><html><head><meta charset="utf-8">'
    + '<style>'
    + '*{box-sizing:border-box;font-family:"Sarabun","Noto Sans Thai",Arial,sans-serif;}'
    + 'body{margin:0;padding:14px;background:#f8fafc;color:#0f172a;}'
    + '.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px;box-shadow:0 2px 10px rgba(15,23,42,.05);}'
    + '.cal-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:10px;}'
    + '.cal-mid{display:flex;align-items:center;gap:6px;flex:1;justify-content:center;}'
    + '.cal-sel{padding:6px 8px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font-size:13px;font-weight:800;cursor:pointer;outline:none;}'
    + '.cal-sel:focus{border-color:#0f172a;}'
    + '.nav-btn{padding:6px 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#334155;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}'
    + '.nav-btn:hover{background:#f1f5f9;}'
    + '.legend{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:11px;color:#475569;align-items:center;}'
    + '.lg-item{display:inline-flex;align-items:center;gap:4px;}'
    + '.dot{width:8px;height:8px;border-radius:999px;display:inline-block;}'
    + '.dot-eq{background:#2563eb;}.dot-bag{background:#f59e0b;}.dot-cart{background:#e11d48;}.dot-drug{background:#10b981;}'
    + '.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:12px;}'
    + '.dow{text-align:center;font-size:11px;font-weight:700;color:#64748b;padding:4px 0;}'
    + '.day-cell{min-height:46px;border:1px solid #e2e8f0;border-radius:9px;padding:4px 3px;background:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:space-between;transition:all .12s;}'
    + '.day-cell:hover{border-color:#94a3b8;background:#f8fafc;}'
    + '.day-cell.empty-pad{border-color:transparent;background:transparent;cursor:default;}'
    + '.day-cell.has-data{background:#f8fafc;border-color:#cbd5e1;}'
    + '.day-cell.is-today{border-color:#3b82f6;}'
    + '.day-cell.is-selected{background:#0f172a;border-color:#0f172a;color:#fff;}'
    + '.day-num{font-size:12px;font-weight:700;line-height:1.1;}'
    + '.dots-row{display:flex;gap:3px;flex-wrap:wrap;justify-content:center;min-height:8px;}'
    + '.panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}'
    + '.panel-title{font-size:13px;font-weight:800;color:#0f172a;}'
    + '.tab-btn{padding:4px 9px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#334155;font-size:11.5px;font-weight:700;cursor:pointer;}'
    + '.tab-btn.active{background:#0f172a;color:#fff;border-color:#0f172a;}'
    + '.list{max-height:178px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:10px;background:#fff;}'
    + '.item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-bottom:1px solid #f1f5f9;cursor:pointer;font-size:12.5px;}'
    + '.item:last-child{border-bottom:none;}'
    + '.item:hover{background:#f1f5f9;}'
    + '.item-left{display:flex;align-items:center;gap:8px;min-width:0;flex:1;}'
    + '.item-name{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
    + '.badge{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;white-space:nowrap;}'
    + '.b-eq{background:#dbeafe;color:#1d4ed8;}.b-bag{background:#fef3c7;color:#b45309;}.b-cart{background:#ffe4e6;color:#be123c;}.b-drug{background:#d1fae5;color:#047857;}.b-audit{background:#e2e8f0;color:#334155;}.b-other{background:#f1f5f9;color:#475569;}'
    + '.empty{padding:22px 12px;text-align:center;color:#64748b;font-size:12.5px;}'
    + '.status{margin-top:8px;font-size:12px;font-weight:700;color:#047857;min-height:18px;}'
    + '</style></head><body>'
    + '<div class="card">'
    + '  <div class="cal-top">'
    + '    <button type="button" id="prevMonBtn" class="nav-btn" title="เดือนก่อน">◀</button>'
    + '    <div class="cal-mid">'
    + '      <select id="monthSelect" class="cal-sel"></select>'
    + '      <select id="yearSelect" class="cal-sel"></select>'
    + '    </div>'
    + '    <button type="button" id="nextMonBtn" class="nav-btn" title="เดือนถัดไป">▶</button>'
    + '    <button type="button" id="todayBtn" class="nav-btn">วันนี้</button>'
    + '  </div>'
    + '  <div class="legend">'
    + '    <span class="lg-item"><span class="dot dot-eq"></span>ครุภัณฑ์</span>'
    + '    <span class="lg-item"><span class="dot dot-bag"></span>กระเป๋า</span>'
    + '    <span class="lg-item"><span class="dot dot-cart"></span>รถ E-Cart</span>'
    + '    <span class="lg-item"><span class="dot dot-drug"></span>คลังยา</span>'
    + '    <button type="button" id="auditJumpBtn" class="tab-btn" style="margin-left:auto;">📋 Audit Log</button>'
    + '  </div>'
    + '  <div id="calGrid" class="cal-grid"></div>'
    + '  <div class="panel-head">'
    + '    <div id="selectedDateLabel" class="panel-title"></div>'
    + '    <button type="button" id="toggleAllBtn" class="tab-btn">ดูชีตทั้งหมด</button>'
    + '  </div>'
    + '  <div id="sheetList" class="list"></div>'
    + '  <div id="statusMsg" class="status"></div>'
    + '</div>'
    + '<script>'
    + 'var ALL_SHEETS = ' + catalogJson + ';'
    + 'var TODAY_ISO = "' + todayIso + '";'
    + 'var THAI_MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];'
    + 'var DOW_LABELS = ["อา.","จ.","อ.","พ.","พฤ.","ศ.","ส."];'
    + 'var catLabels = { eq:"ครุภัณฑ์", bag:"กระเป๋า", cart:"รถ E-Cart", drug:"คลังยา", audit:"Audit Log", other:"ชีต" };'
    + 'var badgeClasses = { eq:"b-eq", bag:"b-bag", cart:"b-cart", drug:"b-drug", audit:"b-audit", other:"b-other" };'
    + 'var byDate = {};'
    + 'var latestRecordedIso = "";'
    + 'var todayYear = parseInt(TODAY_ISO.split("-")[0], 10) || 2026;'
    + 'var minYear = todayYear - 10;'
    + 'var maxYear = todayYear + 40;'
    + 'for(var i=0;i<ALL_SHEETS.length;i++){'
    + '  var s = ALL_SHEETS[i];'
    + '  if(s.isoDate){'
    + '    if(!byDate[s.isoDate]) byDate[s.isoDate] = [];'
    + '    byDate[s.isoDate].push(s);'
    + '    if(!latestRecordedIso || s.isoDate > latestRecordedIso) latestRecordedIso = s.isoDate;'
    + '    var yVal = parseInt(s.isoDate.split("-")[0], 10);'
    + '    if(yVal && yVal < minYear) minYear = yVal;'
    + '    if(yVal && yVal > maxYear) maxYear = yVal;'
    + '  }'
    + '}'
    + 'var selectedDate = byDate[TODAY_ISO] ? TODAY_ISO : (latestRecordedIso || TODAY_ISO);'
    + 'var initParts = selectedDate.split("-");'
    + 'var viewYear = parseInt(initParts[0], 10);'
    + 'var viewMonth = parseInt(initParts[1], 10) - 1;'
    + 'var showAllMode = false;'
    + 'function initMonthYearSelects(){'
    + '  var mSel = document.getElementById("monthSelect");'
    + '  mSel.innerHTML = "";'
    + '  for(var m=0;m<12;m++){'
    + '    var opt = document.createElement("option");'
    + '    opt.value = String(m);'
    + '    opt.textContent = THAI_MONTHS[m];'
    + '    mSel.appendChild(opt);'
    + '  }'
    + '  rebuildYearOptions();'
    + '}'
    + 'function rebuildYearOptions(){'
    + '  if(viewYear < minYear) minYear = viewYear;'
    + '  if(viewYear > maxYear) maxYear = viewYear;'
    + '  var ySel = document.getElementById("yearSelect");'
    + '  ySel.innerHTML = "";'
    + '  for(var y=minYear;y<=maxYear;y++){'
    + '    var opt = document.createElement("option");'
    + '    opt.value = String(y);'
    + '    opt.textContent = "พ.ศ. " + (y + 543);'
    + '    ySel.appendChild(opt);'
    + '  }'
    + '}'
    + 'function pad2(n){ return n < 10 ? "0" + n : String(n); }'
    + 'function formatThaiDate(iso){'
    + '  if(!iso) return "ทุกวันที่";'
    + '  var p = iso.split("-");'
    + '  if(p.length !== 3) return iso;'
    + '  return parseInt(p[2], 10) + " " + THAI_MONTHS[parseInt(p[1], 10) - 1] + " " + (parseInt(p[0], 10) + 543);'
    + '}'
    + 'function goSheet(name){'
    + '  var st = document.getElementById("statusMsg");'
    + '  st.style.color = "#047857";'
    + '  st.textContent = "กำลังเปิดชีต " + name + "...";'
    + '  google.script.run.withSuccessHandler(function(res){'
    + '    if(res && res.ok){ google.script.host.close(); }'
    + '    else { st.style.color="#dc2626"; st.textContent = (res && res.message) || "ไม่สามารถเปิดชีตได้"; }'
    + '  }).activateSheetFromQuickJump(name);'
    + '}'
    + 'function renderCalendar(){'
    + '  if(viewYear < minYear || viewYear > maxYear) rebuildYearOptions();'
    + '  document.getElementById("monthSelect").value = String(viewMonth);'
    + '  document.getElementById("yearSelect").value = String(viewYear);'
    + '  var grid = document.getElementById("calGrid");'
    + '  grid.innerHTML = "";'
    + '  for(var d=0; d<7; d++){'
    + '    var h = document.createElement("div");'
    + '    h.className = "dow";'
    + '    h.textContent = DOW_LABELS[d];'
    + '    grid.appendChild(h);'
    + '  }'
    + '  var firstDow = new Date(viewYear, viewMonth, 1).getDay();'
    + '  var daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();'
    + '  for(var p=0; p<firstDow; p++){'
    + '    var pad = document.createElement("div");'
    + '    pad.className = "day-cell empty-pad";'
    + '    grid.appendChild(pad);'
    + '  }'
    + '  for(var day=1; day<=daysInMonth; day++){'
    + '    (function(dayNum){'
    + '      var iso = viewYear + "-" + pad2(viewMonth + 1) + "-" + pad2(dayNum);'
    + '      var daySheets = byDate[iso] || [];'
    + '      var cell = document.createElement("div");'
    + '      var cls = "day-cell";'
    + '      if(daySheets.length > 0) cls += " has-data";'
    + '      if(iso === TODAY_ISO) cls += " is-today";'
    + '      if(!showAllMode && iso === selectedDate) cls += " is-selected";'
    + '      cell.className = cls;'
    + '      var numEl = document.createElement("div");'
    + '      numEl.className = "day-num";'
    + '      numEl.textContent = String(dayNum);'
    + '      cell.appendChild(numEl);'
    + '      var dots = document.createElement("div");'
    + '      dots.className = "dots-row";'
    + '      var seenCat = {};'
    + '      var order = ["eq","bag","cart","drug"];'
    + '      for(var k=0;k<daySheets.length;k++){ seenCat[daySheets[k].category] = true; }'
    + '      for(var c=0;c<order.length;c++){'
    + '        if(seenCat[order[c]]){'
    + '          var dot = document.createElement("span");'
    + '          dot.className = "dot dot-" + order[c];'
    + '          dots.appendChild(dot);'
    + '        }'
    + '      }'
    + '      cell.appendChild(dots);'
    + '      cell.onclick = function(){'
    + '        showAllMode = false;'
    + '        selectedDate = iso;'
    + '        renderAll();'
    + '      };'
    + '      grid.appendChild(cell);'
    + '    })(day);'
    + '  }'
    + '}'
    + 'function renderList(){'
    + '  var listEl = document.getElementById("sheetList");'
    + '  var labelEl = document.getElementById("selectedDateLabel");'
    + '  var toggleBtn = document.getElementById("toggleAllBtn");'
    + '  toggleBtn.className = showAllMode ? "tab-btn active" : "tab-btn";'
    + '  listEl.innerHTML = "";'
    + '  var items = showAllMode ? ALL_SHEETS : (byDate[selectedDate] || []);'
    + '  if(showAllMode){'
    + '    labelEl.textContent = "ชีตทั้งหมด (" + items.length + ")";'
    + '  } else {'
    + '    labelEl.textContent = "บันทึกวันที่ " + formatThaiDate(selectedDate) + " (" + items.length + ")";'
    + '  }'
    + '  if(items.length === 0){'
    + '    var emptyDiv = document.createElement("div");'
    + '    emptyDiv.className = "empty";'
    + '    emptyDiv.textContent = "ยังไม่มีการบันทึกข้อมูลในวันที่นี้";'
    + '    listEl.appendChild(emptyDiv);'
    + '    return;'
    + '  }'
    + '  for(var i=0;i<items.length;i++){'
    + '    (function(it){'
    + '      var row = document.createElement("div");'
    + '      row.className = "item";'
    + '      var left = document.createElement("div");'
    + '      left.className = "item-left";'
    + '      var badge = document.createElement("span");'
    + '      badge.className = "badge " + (badgeClasses[it.category] || "b-other");'
    + '      badge.textContent = catLabels[it.category] || "ชีต";'
    + '      var nameSpan = document.createElement("span");'
    + '      nameSpan.className = "item-name";'
    + '      nameSpan.textContent = it.name;'
    + '      left.appendChild(badge);'
    + '      left.appendChild(nameSpan);'
    + '      var goLbl = document.createElement("span");'
    + '      goLbl.style.fontSize = "11px";'
    + '      goLbl.style.fontWeight = "700";'
    + '      goLbl.style.color = "#64748b";'
    + '      goLbl.textContent = "เปิด →";'
    + '      row.appendChild(left);'
    + '      row.appendChild(goLbl);'
    + '      row.onclick = function(){ goSheet(it.name); };'
    + '      listEl.appendChild(row);'
    + '    })(items[i]);'
    + '  }'
    + '}'
    + 'function renderAll(){ renderCalendar(); renderList(); }'
    + 'initMonthYearSelects();'
    + 'document.getElementById("monthSelect").onchange = function(){ viewMonth = parseInt(this.value, 10); renderAll(); };'
    + 'document.getElementById("yearSelect").onchange = function(){ viewYear = parseInt(this.value, 10); renderAll(); };'
    + 'document.getElementById("prevMonBtn").onclick = function(){ viewMonth--; if(viewMonth < 0){ viewMonth = 11; viewYear--; } renderAll(); };'
    + 'document.getElementById("nextMonBtn").onclick = function(){ viewMonth++; if(viewMonth > 11){ viewMonth = 0; viewYear++; } renderAll(); };'
    + 'document.getElementById("todayBtn").onclick = function(){'
    + '  showAllMode = false; selectedDate = TODAY_ISO;'
    + '  var tp = TODAY_ISO.split("-"); viewYear = parseInt(tp[0], 10); viewMonth = parseInt(tp[1], 10) - 1;'
    + '  renderAll();'
    + '};'
    + 'document.getElementById("toggleAllBtn").onclick = function(){ showAllMode = !showAllMode; renderAll(); };'
    + 'document.getElementById("auditJumpBtn").onclick = function(){ goSheet("Audit Log"); };'
    + 'renderAll();'
    + '</script></body></html>';

  var html = HtmlService.createHtmlOutput(htmlStr).setWidth(560).setHeight(590);
  SpreadsheetApp.getUi().showModalDialog(html, '📅 ปฏิทิน Quick Jump — เลือกวันที่เพื่อดูบันทึกและเปิดชีต');
}

// ----------------- 2. Webhook Handlers (doGet / doPost) -----------------
function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return json_({
    status: 'ok',
    message: ss ? ('เชื่อมต่อสำเร็จ - ไฟล์: ' + ss.getName()) : 'สคริปต์ยังไม่ได้ผูกกับ Google Sheet',
    spreadsheetUrl: ss ? ss.getUrl() : '',
    spreadsheetName: ss ? ss.getName() : ''
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    var contents = (e && e.postData && e.postData.contents) || '{}';
    var data = JSON.parse(contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return fail_('สคริปต์ไม่ได้ผูกกับ Google Sheet', 'setup');

    var act = String(data.a || data.action || '');
    if (act === 'audit') return doAuditLog_(ss, data);

    var res = doLog_(ss, data);
    doAuditLog_(ss, {
      user: data.user || 'system',
      name: data.who || data.user || 'เจ้าหน้าที่วิสัญญี',
      action: 'บันทึกผลการตรวจสอบ',
      details: 'ส่งรายงานตรวจเช็ค ' + (data.title || data.sheet || data.type) + ' (' + (data.rows ? data.rows.length : 0) + ' รายการ)',
      location: data.title || data.location || '-'
    });
    return res;
  } catch (err) {
    return fail_(String(err));
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function normalizeHeaderName_(label) {
  return String(label || '')
    .toLowerCase()
    .replace(/\\s+/g, '')
    .replace(/[\\n\\r().:/-]/g, '');
}

function buildHeaderColumnMap_(sheet, headerRowIdx) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var rawHeaders = sheet.getRange(headerRowIdx, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var c = 0; c < rawHeaders.length; c++) {
    var norm = normalizeHeaderName_(rawHeaders[c]);
    if (norm) colMap[norm] = c;
  }
  return { colMap: colMap, width: lastCol };
}

function writeValueByHeaderAliases_(rowArr, colMap, aliases, value) {
  for (var i = 0; i < aliases.length; i++) {
    var key = normalizeHeaderName_(aliases[i]);
    if (Object.prototype.hasOwnProperty.call(colMap, key)) {
      rowArr[colMap[key]] = value;
      return true;
    }
  }
  return false;
}

function doAuditLog_(ss, d) {
  var sh = ss.getSheetByName(SHEET_AUDIT);
  if (!sh) {
    sh = ss.insertSheet(SHEET_AUDIT);
    sh.getRange(1, 1, 1, AUDIT_HEAD.length).setValues([AUDIT_HEAD])
      .setFontFamily(CFG.fallbackFont)
      .setFontSize(10)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setBackground('#f1f5f9')
      .setFontColor('#0f172a')
      .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
    sh.setRowHeight(1, 26);
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 155);
    sh.setColumnWidth(2, 120);
    sh.setColumnWidth(3, 145);
    sh.setColumnWidth(4, 155);
    sh.setColumnWidth(5, 320);
    sh.setColumnWidth(6, 145);
  }
  var hdrInfo = buildHeaderColumnMap_(sh, 1);
  var rowOut = new Array(Math.max(hdrInfo.width, AUDIT_HEAD.length));
  for (var idx = 0; idx < rowOut.length; idx++) rowOut[idx] = '';

  var mappedCount = 0;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['เวลาบันทึก', 'Timestamp', 'เวลา'], now_())) mappedCount++;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['บัญชีผู้ใช้', 'Username', 'user'], String(d.user || '-'))) mappedCount++;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['ชื่อ-นามสกุล', 'ชื่อผู้ตรวจ', 'name'], String(d.name || d.user || '-'))) mappedCount++;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['การกระทำ', 'Action', 'กิจกรรม'], String(d.action || '-'))) mappedCount++;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['รายละเอียด', 'ไอเทมที่แก้ไข', 'details'], String(d.details || '-'))) mappedCount++;
  if (writeValueByHeaderAliases_(rowOut, hdrInfo.colMap, ['สถานที่', 'ห้อง', 'location'], String(d.location || '-'))) mappedCount++;

  if (mappedCount >= 2) {
    sh.appendRow(rowOut);
  } else {
    sh.appendRow([
      now_(),
      String(d.user || '-'),
      String(d.name || d.user || '-'),
      String(d.action || '-'),
      String(d.details || '-'),
      String(d.location || '-')
    ]);
  }
  try {
    var lastAuditRow = sh.getLastRow();
    var auditCols = Math.max(hdrInfo.width, AUDIT_HEAD.length);
    var auditRowRange = sh.getRange(lastAuditRow, 1, 1, auditCols);
    auditRowRange
      .setFontFamily(CFG.fallbackFont)
      .setFontSize(10)
      .setVerticalAlignment('middle')
      .setWrap(true)
      .setBackground(lastAuditRow % 2 === 0 ? '#ffffff' : '#f8fafc')
      .setBorder(true, true, true, true, true, true, '#e2e8f0', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(lastAuditRow, 1, 1, 2).setHorizontalAlignment('center');
    sh.getRange(lastAuditRow, 3, 1, 2).setHorizontalAlignment('left');
    sh.getRange(lastAuditRow, 5, 1, 2).setHorizontalAlignment('left');
  } catch (ae) {}
  return ok_({ logged: true });
}

function doLog_(ss, d) {
  var rows = d.rows || [];
  var typeKey = String(d.type || '').toLowerCase();

  var extraInfo = {};
  if (typeKey === 'drug' || typeKey === 'ยา' || typeKey === 'คลังยา') {
    writeDrugReport_(ss, d);
  } else if (typeKey === 'bag' || typeKey === 'กระเป๋า' || typeKey === 'cart' || typeKey === 'รถ' || typeKey === 'รถฉุกเฉิน') {
    writeEmergencyReport_(ss, d);
  } else {
    var eqRes = writeReport_(ss, d);
    if (eqRes && eqRes.signatureStatus) extraInfo.signatureStatus = eqRes.signatureStatus;
    if (eqRes && eqRes.signatureWarning) extraInfo.signatureWarning = eqRes.signatureWarning;
  }
  var resp = { count: rows.length, type: typeKey };
  if (extraInfo.signatureStatus) resp.signatureStatus = extraInfo.signatureStatus;
  if (extraInfo.signatureWarning) resp.message = 'อัปเดตข้อมูลสำเร็จ (ลายเซ็น: ' + extraInfo.signatureWarning + ')';
  return ok_(resp);
}

function shortThaiMonthYear_(dateStr) {
  var s = String(dateStr || now_());
  var m = s.match(/^(\\d{4})-(\\d{1,2})/);
  var yearNum = m ? parseInt(m[1], 10) : new Date().getFullYear();
  var monthIdx = m ? (parseInt(m[2], 10) - 1) : new Date().getMonth();
  var shortMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  if (monthIdx < 0 || monthIdx > 11) monthIdx = new Date().getMonth();
  var beShort = String(yearNum < 2400 ? yearNum + 543 : yearNum).slice(-2);
  return shortMonths[monthIdx] + beShort;
}

function shortThaiDate_(val) {
  if (!val) return '';
  var s = String(val).trim();
  if (!s || s === '-' || s === 'ว/ด/ป' || s.indexOf('...') > -1) return s;
  var iso = s.match(/^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})/);
  if (iso) {
    var y = parseInt(iso[1], 10);
    var beShort = String(y < 2400 ? y + 543 : y).slice(-2);
    var m = ('0' + parseInt(iso[2], 10)).slice(-2);
    var d = ('0' + parseInt(iso[3], 10)).slice(-2);
    return d + '/' + m + '/' + beShort;
  }
  var dmy = s.match(/^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})/);
  if (dmy) {
    var d2 = ('0' + parseInt(dmy[1], 10)).slice(-2);
    var m2 = ('0' + parseInt(dmy[2], 10)).slice(-2);
    var y2 = parseInt(dmy[3], 10);
    var be2 = y2 < 100 ? String(y2) : String(y2 < 2400 ? y2 + 543 : y2).slice(-2);
    return d2 + '/' + m2 + '/' + be2;
  }
  return s;
}

function computeSheetName_(d) {
  if (d.sheetName && String(d.sheetName).trim()) {
    return String(d.sheetName).trim();
  }
  var typeKey = String(d.type || 'eq').toLowerCase();
  var dateStr = String(d.date || now_());
  var m = dateStr.match(/^(\\d{4})(?:-(\\d{2}))?(?:-(\\d{2}))?/);
  var yearVal = m && m[1] ? m[1] : new Date().getFullYear().toString();
  var monthVal = m && m[2] ? m[2] : ('0' + (new Date().getMonth() + 1)).slice(-2);
  var dayVal = m && m[3] ? m[3] : ('0' + new Date().getDate()).slice(-2);
  var thaiYear = String(parseInt(yearVal, 10) + 543);
  var dateCode = dayVal + monthVal + thaiYear;
  var monthTag = shortThaiMonthYear_(dateStr);

  var locCode = 'ทุกห้อง';
  var rawTitle = String(d.title || d.location || d.sheet || '');
  if (rawTitle.indexOf('OR 1') > -1 || rawTitle.indexOf('OR1') > -1) locCode = 'OR1';
  else if (rawTitle.indexOf('OR 2') > -1 || rawTitle.indexOf('OR2') > -1) locCode = 'OR2';
  else if (rawTitle.indexOf('OR 3') > -1 || rawTitle.indexOf('OR3') > -1) locCode = 'OR3';
  else if (rawTitle.indexOf('PACU') > -1 || rawTitle.indexOf('พักฟื้น') > -1) locCode = 'PACU';
  else if (rawTitle.indexOf('Sterile') > -1) locCode = 'Sterile';
  else if (rawTitle.indexOf('MINOR 1') > -1 || rawTitle.indexOf('MINOR1') > -1) locCode = 'MINOR1';
  else if (rawTitle.indexOf('MINOR 2') > -1 || rawTitle.indexOf('MINOR2') > -1) locCode = 'MINOR2';
  else if (rawTitle.indexOf('MINOR 3') > -1 || rawTitle.indexOf('MINOR3') > -1) locCode = 'MINOR3';

  if (typeKey === 'bag' || typeKey === 'กระเป๋า') {
    return 'กระเป๋า_EMER_' + monthTag;
  } else if (typeKey === 'cart' || typeKey === 'รถ' || typeKey === 'รถฉุกเฉิน') {
    return 'รถ_EMER_' + monthTag;
  } else if (typeKey === 'drug' || typeKey === 'ยา' || typeKey === 'คลังยา') {
    var catSub = d.category === 'quarterly' ? '3เดือน' : d.category === 'adhoc' ? 'ครั้งคราว' : d.category === 'all' ? 'ทั้งหมด' : 'เดือน';
    return 'คลังยา_' + catSub + '_' + monthTag;
  } else {
    return 'ครุภัณฑ์_' + locCode + '_' + dateCode;
  }
}

function getUniqueSheet_(ss, baseName) {
  var targetName = baseName;
  var count = 1;
  while (ss.getSheetByName(targetName)) {
    count++;
    targetName = baseName + '_รอบ' + count;
  }
  return ss.insertSheet(targetName);
}

function saveSheetMetadata_(sheetName, dateStr) {
  try {
    var isoMatch = String(dateStr || '').match(/^(\\d{4}-\\d{2}-\\d{2})/);
    if (isoMatch) {
      PropertiesService.getDocumentProperties().setProperty('SHEET_DATE_' + sheetName, isoMatch[1]);
    }
  } catch (e) {}
}

function clearAndUnmergeSheet_(sh) {
  try {
    sh.getRange(1, 1, Math.max(sh.getMaxRows(), 1), Math.max(sh.getMaxColumns(), 1)).breakApart();
  } catch (be) {}
  sh.clear();
}

function getOrUpsertSheet_(ss, baseName, reportKey, dateStr) {
  var targetSheet = null;
  if (reportKey) {
    try {
      var props = PropertiesService.getDocumentProperties();
      var mappedName = props.getProperty('RK_' + reportKey);
      if (mappedName) {
        var existingMapped = ss.getSheetByName(mappedName);
        if (existingMapped) {
          clearAndUnmergeSheet_(existingMapped);
          targetSheet = existingMapped;
        }
      }
    } catch (e) {}
    if (!targetSheet) {
      var existingByBase = ss.getSheetByName(baseName);
      if (existingByBase) {
        clearAndUnmergeSheet_(existingByBase);
        try {
          PropertiesService.getDocumentProperties().setProperty('RK_' + reportKey, existingByBase.getName());
        } catch (e) {}
        targetSheet = existingByBase;
      }
    }
  }
  if (!targetSheet) {
    targetSheet = getUniqueSheet_(ss, baseName);
    if (reportKey) {
      try {
        PropertiesService.getDocumentProperties().setProperty('RK_' + reportKey, targetSheet.getName());
      } catch (e) {}
    }
  }
  saveSheetMetadata_(targetSheet.getName(), dateStr);
  return targetSheet;
}

function applyA4PrintStyle_(sheet, frozenHeaderRows, exactCols, exactLastRow) {
  try { sheet.setPageSetUp(SpreadsheetApp.PageSize.A4, SpreadsheetApp.Orientation.LANDSCAPE); } catch (pe) {}
  try { sheet.setHideGridlines(true); } catch (ge) {}
  try {
    if (frozenHeaderRows && frozenHeaderRows > 0) {
      sheet.setFrozenRows(frozenHeaderRows);
    }
  } catch (fe) {}
  try {
    if (exactCols && sheet.getMaxColumns() > exactCols) {
      sheet.deleteColumns(exactCols + 1, sheet.getMaxColumns() - exactCols);
    }
  } catch (ce) {}
  try {
    if (exactLastRow && sheet.getMaxRows() > exactLastRow) {
      sheet.deleteRows(exactLastRow + 1, sheet.getMaxRows() - exactLastRow);
    }
  } catch (re) {}
}

// ----------------- 3. เขียนชีตรายงานครุภัณฑ์ (14 คอลัมน์ ตรง PDF 100%) -----------------
function writeReport_(ss, data) {
  var baseSheetName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseSheetName, data.reportKey, data.date);

  if (sheet.getMaxColumns() < NCOL) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), NCOL - sheet.getMaxColumns());
  }

  for (var c = 0; c < NCOL; c++) sheet.setColumnWidth(c + 1, CFG.colWidths[c]);

  var clinic = data.clinicName || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
  var reportTitle = data.title || 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์';
  var dateTh = thaiDate_(data.date);
  var who = data.who || '-';

  // Row 1: หัวเอกสาร
  cell_(sheet, 'A1:N1', reportTitle, 14, true, 'center');
  sheet.setRowHeight(1, 28);

  // Row 2: หน่วยงาน + ณ วันที่
  cell_(sheet, 'A2:N2', clinic + ' • ณ วันที่ ' + (dateTh || '-'), 10.5, false, 'center')
    .setFontColor('#475569');
  sheet.setRowHeight(2, 20);

  // Row 3: แถวเว้นระยะแบบผสานเต็มแถว (ไม่มีกรอบกริดจางตอน Ctrl+P)
  sheet.getRange('A3:N3').merge().setValue('');
  sheet.setRowHeight(3, 8);

  // Row 4: แถบเมตาซ้าย-ขวา (เหมือน PDF Preview)
  cell_(sheet, 'A4:F4', clinic, 10.5, true, 'left');
  cell_(sheet, 'G4:N4', 'วัน, เดือน, ปี ที่สำรวจ: ' + (dateTh || '-') + '   |   ผู้ตรวจ: ' + who, 10.5, true, 'right');
  sheet.setRowHeight(4, 22);

  // Row 5: แถวเว้นระยะแบบผสานเต็มแถว
  sheet.getRange('A5:N5').merge().setValue('');
  sheet.setRowHeight(5, 8);

  // Row 6-8: ตาราง 14 คอลัมน์ (หัวตาราง 3 ชั้นแบบประสานเซลล์)
  var heads = [
    'ลำดับ', 'หมายเลขพัสดุ', 'รหัส SAP', 'รายการ',
    'มาตรฐาน/สเปก', 'แหล่งเงิน', 'ว/ด/ป ได้มา',
    'จำนวน', 'ภาษี%', 'ราคา (บาท)', 'สถานที่ตั้ง'
  ];
  for (var i = 0; i < heads.length; i++) {
    var h = sheet.getRange(HR, i + 1, 3, 1);
    h.merge();
    h.setValue(heads[i]);
  }
  sheet.getRange(HR, 12, 1, 3).merge().setValue('ผลการตรวจสอบพัสดุ');
  sheet.getRange(HR + 1, 12, 1, 2).merge().setValue('พบรายการ');
  sheet.getRange(HR + 1, 14, 2, 1).merge().setValue('ไม่พบ\\nรายการ');
  sheet.getRange(HR + 2, 12).setValue('ใช้งานได้');
  sheet.getRange(HR + 2, 13).setValue('ใช้งาน\\nไม่ได้');

  sheet.getRange(HR, 1, 3, NCOL)
       .setFontFamily(CFG.font)
       .setHorizontalAlignment('center').setVerticalAlignment('middle')
       .setWrap(true).setFontWeight('bold').setFontSize(10)
       .setBackground('#f1f5f9').setFontColor('#0f172a');
  sheet.setRowHeight(HR, 22);
  sheet.setRowHeight(HR + 1, 20);
  sheet.setRowHeight(HR + 2, 28);

  var rows = data.rows || [];
  var total = Math.max(rows.length, CFG.minRows);
  var startNo = parseInt(data.startNo, 10) || 1;
  var tax = (data.tax !== undefined && data.tax !== '') ? String(data.tax) : '7';
  var out = [];
  var statusColors = [];

  for (var n = 0; n < total; n++) {
    var r = rows[n];
    if (!r) {
      out.push(['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      statusColors.push(['#000000', '#000000', '#000000']);
      continue;
    }
    var res = String(r.res || r.status || '');
    var noteStr = String(r.note || '');
    var isNotFound = res.indexOf('ไม่พบ') > -1 || res.indexOf('สูญหาย') > -1 || res.indexOf('ส่งคืน') > -1 || noteStr.indexOf('สูญหาย') > -1 || noteStr.indexOf('ส่งคืน') > -1;
    var isUnusable = !isNotFound && (res.indexOf('ไม่ได้') > -1 || res.indexOf('ชำรุด') > -1 || res.indexOf('ผิดปกติ') > -1);
    var ok = !isNotFound && !isUnusable ? '✓' : '';
    var bad = isUnusable ? '✓' : '';
    var miss = isNotFound ? '✓' : '';

    var loc = String(r.location || '-').trim() || '-';
    var rawPrice = String(r.price || '').replace(/\\s*บาท\\s*$/g, '').trim();

    out.push([
      startNo + n,
      r.code || '-',
      r.sap || '-',
      r.name || '-',
      r.spec || '-',
      r.source || '-',
      r.date || '-',
      r.qty || '1',
      r.tax !== undefined && r.tax !== '' ? String(r.tax) : tax,
      rawPrice || '-',
      loc,
      ok, bad, miss
    ]);
    statusColors.push(['#15803d', '#b91c1c', '#b45309']);
  }

  var ds = HR + 3;
  var signRow = ds + total + 2;
  if (sheet.getMaxRows() < signRow + 2) {
    sheet.insertRowsAfter(sheet.getMaxRows(), (signRow + 2) - sheet.getMaxRows());
  }

  var body = sheet.getRange(ds, 1, total, NCOL);
  body.setNumberFormat('@');
  body.setValues(out);
  body.setFontFamily(CFG.font).setWrap(true).setVerticalAlignment('middle').setFontSize(9.5).setHorizontalAlignment('center');
  // ให้หมายเลขพัสดุ, SAP และราคาเรียงบรรทัดเดียวไม่ห่อบรรทัด
  sheet.getRange(ds, 2, total, 1).setWrap(false).setHorizontalAlignment('center');
  sheet.getRange(ds, 3, total, 1).setWrap(false).setHorizontalAlignment('center');
  sheet.getRange(ds, 4, total, 2).setHorizontalAlignment('left');
  sheet.getRange(ds, 10, total, 1).setWrap(false).setHorizontalAlignment('right');
  sheet.getRange(ds, 11, total, 1).setHorizontalAlignment('left');
  sheet.getRange(ds, 12, total, 3).setFontSize(12).setFontWeight('bold').setFontColors(statusColors);

  // วาดเส้นขอบสีขาวให้พื้นที่นอกตารางทั้งหมดก่อน เพื่อไม่ให้เกิดเส้นตารางสีเทาจางเวลา Ctrl+P
  sheet.getRange(1, 1, signRow + 1, NCOL)
       .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(HR, 1, 3 + total, NCOL)
       .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  // ผสานแถวเว้นระยะก่อนลายเซ็น + แยกครึ่งซ้าย/ขวา (A:G ผู้ตรวจสอบ | H:N หัวหน้างาน)
  var sigImgRow = ds + total + 1;
  sheet.getRange(ds + total, 1, 1, NCOL).merge().setValue('');
  sheet.setRowHeight(ds + total, 14);
  sheet.getRange(sigImgRow, 1, 1, 7).merge().setValue('')
       .setHorizontalAlignment('center').setVerticalAlignment('bottom');
  sheet.getRange(sigImgRow, 8, 1, 7).merge().setValue('')
       .setHorizontalAlignment('center').setVerticalAlignment('bottom');
  sheet.getRange(signRow, 1, 1, 7).merge().setValue('ลงชื่อ .................................................... ผู้ตรวจสอบ');
  sheet.getRange(signRow + 1, 1, 1, 7).merge().setValue('(' + (who !== '-' ? who : '....................................................') + ')');
  sheet.getRange(signRow, 8, 1, 7).merge().setValue('ลงชื่อ .................................................... หัวหน้างาน');
  sheet.getRange(signRow + 1, 8, 1, 7).merge().setValue('(....................................................)');
  sheet.getRange(signRow, 1, 2, NCOL)
       .setFontFamily(CFG.font).setFontSize(10)
       .setHorizontalAlignment('center').setVerticalAlignment('top').setWrap(false);
  sheet.setRowHeight(signRow, 18);
  sheet.setRowHeight(signRow + 1, 18);

  // ลบรูปภาพลอยเก่าบนชีตก่อน เพื่อไม่ให้ลายเซ็นซ้อนทับเวลาอัปเดตซ้ำ
  try {
    var existingImgs = sheet.getImages();
    for (var ii = 0; ii < existingImgs.length; ii++) {
      existingImgs[ii].remove();
    }
  } catch (errImgClear) {}

  // แทรกรูปลายเซ็นดิจิทัลของผู้ตรวจสอบจัดกึ่งกลางในเซลล์ A:G ชิดเหนือเส้นประ (ถ้ามีส่งมา)
  var sigStatus = 'none';
  var sigWarning = '';
  var sigRaw = String(data.signature || '').trim();
  if (sigRaw) {
    var isValidDataImg = /^data:image\\/[a-zA-Z0-9.+-]+;base64,/.test(sigRaw);
    var isValidHttpImg = /^https?:\\/\\//i.test(sigRaw);
    if (!isValidDataImg && !isValidHttpImg) {
      sigStatus = 'invalid';
      sigWarning = 'รูปแบบไฟล์ลายเซ็นไม่รองรับ';
    } else {
      var sigRowH = 28;
      sheet.setRowHeight(sigImgRow, sigRowH);
      var cellImgOk = false;
      // วิธีหลัก: ฝังรูปลงในเซลล์โดยตรง (ไม่เลื่อนหลุดและพิมพ์ PDF ชัดเสมอ)
      try {
        if (typeof SpreadsheetApp.newCellImage === 'function') {
          var cellImg = SpreadsheetApp.newCellImage()
            .setSourceUrl(sigRaw)
            .setAltTextTitle('ลายเซ็นผู้ตรวจสอบ')
            .build();
          sheet.getRange(sigImgRow, 1)
               .setHorizontalAlignment('center')
               .setVerticalAlignment('bottom')
               .setValue(cellImg);
          cellImgOk = true;
          sigStatus = 'cell_image';
        }
      } catch (errCellImg) {
        cellImgOk = false;
      }

      // วิธีสำรอง: หากฝังในเซลล์ไม่ได้ ให้วางแบบรูปภาพลอยชิดขอบล่างของแถวลายเซ็น
      if (!cellImgOk) {
        try {
          var sigBlob = null;
          var mData = /^data:(image\\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(sigRaw);
          if (mData) {
            var sigBytes = Utilities.base64Decode(mData[2]);
            sigBlob = Utilities.newBlob(sigBytes, mData[1], 'signature.png');
          } else if (isValidHttpImg) {
            sigBlob = UrlFetchApp.fetch(sigRaw).getBlob();
          }
          if (sigBlob) {
            var inserted = sheet.insertImage(sigBlob, 4, sigImgRow, 0, 0);
            var maxW = 150;
            var maxH = 26;
            var oW = inserted.getWidth() || maxW;
            var oH = inserted.getHeight() || maxH;
            var ratio = Math.min(maxW / oW, maxH / oH, 1);
            var drawW = Math.max(40, Math.round(oW * ratio));
            var drawH = Math.max(14, Math.round(oH * ratio));
            var offsetY = Math.max(0, sigRowH - drawH);
            inserted.setWidth(drawW).setHeight(drawH).setAnchorCellYOffset(offsetY);
            sigStatus = 'over_grid';
          }
        } catch (errSig) {
          sigStatus = 'error';
          sigWarning = String(errSig && errSig.message ? errSig.message : 'ไม่สามารถแทรกรูปลายเซ็นได้');
        }
      }
      try { SpreadsheetApp.flush(); } catch (errFlush) {}
    }
  } else {
    sheet.setRowHeight(sigImgRow, 20);
  }

  applyA4PrintStyle_(sheet, HR + 2, NCOL, signRow + 1);
  return { sheet: sheet, signatureStatus: sigStatus, signatureWarning: sigWarning };
}

// ----------------- 4. เขียนชีตกระเป๋า / รถ Emergency (ตรง PDF 100% + ประสานเซลล์หมวดหมู่ + 4-5 สัปดาห์ + ผู้ตรวจสอบ 1-2) -----------------
function writeEmergencyReport_(ss, data) {
  var isCart = String(data.type || '').toLowerCase().indexOf('cart') > -1 || String(data.type || '').indexOf('รถ') > -1;
  var baseName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseName, data.reportKey, data.date);

  var totalWk = parseInt(data.totalWednesdays, 10) || (data.isBlankForm ? 5 : 4);
  if (totalWk < 4) totalWk = 4;
  if (totalWk > 5) totalWk = 5;
  var nCols = 3 + totalWk; // รายการ + จำนวนตั้งต้น + (4 or 5 weeks) + EXP

  if (sheet.getMaxColumns() < nCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), nCols - sheet.getMaxColumns());
  }

  sheet.setColumnWidth(1, totalWk === 4 ? 265 : 235);
  sheet.setColumnWidth(2, 116); // กว้างพอให้ "จำนวนตั้งต้น" อยู่บรรทัดเดียวเสมอ
  for (var wCol = 1; wCol <= totalWk; wCol++) {
    sheet.setColumnWidth(2 + wCol, 78);
  }
  sheet.setColumnWidth(nCols, 172);

  var clinic = data.clinicName || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
  var dateTh = thaiDate_(data.date);
  var who = data.who || '';
  var activeWk = parseInt(data.week, 10) || 1;
  var isBlankForm = !!data.isBlankForm;
  var monthYearText = data.monthYear || (dateTh || '-');

  var mainTitle = data.title || (isCart
    ? 'ตารางตรวจเช็ครถ Emergency ประจำเดือน ' + monthYearText
    : 'ตารางตรวจเช็คกระเป๋า Emergency ประจำเดือน ' + monthYearText);

  // Header 2 rows (Row 4-5) - ปรับให้ทุกสัปดาห์ใช้โทนสีเทา-ดำเดียวกันทั้งหมด
  sheet.getRange(1, 1, 1, nCols).merge().setValue(mainTitle)
    .setFontFamily(CFG.font).setFontSize(14).setFontWeight('bold')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  sheet.setRowHeight(1, 28);

  var leftMetaCols = Math.max(2, Math.floor(nCols / 2));
  var rightMetaCols = nCols - leftMetaCols;
  sheet.getRange(2, 1, 1, leftMetaCols).merge()
    .setValue('หน่วยงาน/วอร์ด: ' + (isBlankForm ? '....................................................' : clinic))
    .setFontFamily(CFG.font).setFontSize(10.5).setFontWeight('bold').setHorizontalAlignment('left').setVerticalAlignment('middle');
  sheet.getRange(2, leftMetaCols + 1, 1, rightMetaCols).merge()
    .setValue('ประจำเดือน: ' + monthYearText + (!isBlankForm && who ? '   |   ผู้ตรวจ: ' + who : ''))
    .setFontFamily(CFG.font).setFontSize(10.5).setFontWeight('normal').setHorizontalAlignment('right').setVerticalAlignment('middle');
  sheet.setRowHeight(2, 22);

  // แถว 3: ผสานเซลล์เว้นระยะเต็มความกว้าง (ไม่ให้เกิดกรอบขาว/กริดจางเวลา Ctrl+P)
  sheet.getRange(3, 1, 1, nCols).merge().setValue('');
  sheet.setRowHeight(3, 8);

  sheet.getRange(4, 1, 2, 1).merge().setValue('รายการ');
  sheet.getRange(4, 2, 2, 1).merge().setValue('จำนวนตั้งต้น');
  sheet.getRange(4, 3, 1, totalWk).merge().setValue('สัปดาห์ที่ตรวจ');
  sheet.getRange(4, nCols, 2, 1).merge().setValue('วันหมดอายุ (EXP)');

  for (var w = 1; w <= totalWk; w++) {
    var rawWd = (data.weekDates && data.weekDates[w]) ? data.weekDates[w] : '';
    var dateLabel = isBlankForm
      ? '.../.../...'
      : (rawWd && rawWd !== '-' && rawWd !== 'ว/ด/ป'
          ? shortThaiDate_(rawWd)
          : (activeWk === w && data.date ? shortThaiDate_(data.date) : '-'));
    sheet.getRange(5, 2 + w).setValue('สัปดาห์ที่ ' + w + '\\n' + dateLabel);
  }

  sheet.getRange(4, 1, 2, nCols)
       .setFontFamily(CFG.font).setHorizontalAlignment('center').setVerticalAlignment('middle')
       .setWrap(true).setFontWeight('bold').setFontSize(10).setBackground('#f1f5f9').setFontColor('#0f172a');
  // บังคับให้ "จำนวนตั้งต้น" อยู่บรรทัดเดียวเสมอ
  sheet.getRange(4, 2, 2, 1).setWrap(false);
  sheet.setRowHeight(4, 22);
  sheet.setRowHeight(5, 30);

  // Build body rows with Group Banners (merged across nCols)
  var rows = data.rows || [];
  var startRow = 6;
  var renderedRows = [];
  var groupBannerIndices = [];
  var expRichRows = [];
  var badWeekCoords = [];
  var lastGroup = null;

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r) continue;
    var gName = String(r.group || 'เวชภัณฑ์และอุปกรณ์ทั่วไป').trim();
    if (gName && gName !== '-' && gName !== lastGroup) {
      lastGroup = gName;
      var bannerArr = [gName];
      for (var bc = 1; bc < nCols; bc++) bannerArr.push('');
      groupBannerIndices.push(renderedRows.length);
      renderedRows.push(bannerArr);
    }

    var weekVals = r.weekVals || {};
    var rowLine = [r.name || '-', r.qty || '1'];
    var curRowOffset = renderedRows.length;

    for (var wk = 1; wk <= totalWk; wk++) {
      var val = weekVals[wk] !== undefined ? String(weekVals[wk]) : (isBlankForm ? '' : (activeWk === wk ? String(r.val || '-') : '-'));
      if (val === '✗' || val.toLowerCase() === 'fail' || (val.toLowerCase().indexOf('psi') > -1 && parseInt(val.replace(/\\D/g, ''), 10) < 500)) {
        badWeekCoords.push({ rowOffset: curRowOffset, colIdx: 2 + wk });
      }
      rowLine.push(val);
    }
    var expTextVal = r.exp || '-';
    rowLine.push(expTextVal);
    if (expTextVal && expTextVal !== '-') {
      expRichRows.push({
        rowOffset: curRowOffset,
        text: expTextVal,
        redLines: Array.isArray(r.expRedLines) ? r.expRedLines : null,
        expHasRed: !!r.expHasRed
      });
    }
    renderedRows.push(rowLine);
  }

  if (renderedRows.length === 0) {
    var emptyArr = ['ไม่มีข้อมูลรายการ'];
    for (var ec = 1; ec < nCols; ec++) emptyArr.push('');
    renderedRows.push(emptyArr);
  }

  // Footer 2 rows: ผู้ตรวจสอบ 1 & ผู้ตรวจสอบ 2 (เหมือน PDF)
  var insp1Offset = renderedRows.length;
  var insp1Row = ['ผู้ตรวจสอบ 1', '-'];
  var insp2Row = ['ผู้ตรวจสอบ 2', '-'];
  var inspectors1Map = data.inspectors1 || {};
  var inspectors2Map = data.inspectors2 || {};
  for (var fw = 1; fw <= totalWk; fw++) {
    insp1Row.push(isBlankForm ? '' : (inspectors1Map[fw] || (fw === activeWk ? who : '')));
    insp2Row.push(isBlankForm ? '' : (inspectors2Map[fw] || ''));
  }
  insp1Row.push('-');
  insp2Row.push('-');
  renderedRows.push(insp1Row);
  renderedRows.push(insp2Row);

  var totalRowsCount = renderedRows.length;
  var lastUsedRow = startRow + totalRowsCount - 1;
  if (sheet.getMaxRows() < lastUsedRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), lastUsedRow - sheet.getMaxRows());
  }

  // วาดเส้นขอบสีขาวทั่วทั้งหมดก่อน แล้วค่อยลงตารางจริงเพื่อไม่ให้เกิดขอบจางเวลา Ctrl+P
  sheet.getRange(1, 1, lastUsedRow, nCols)
       .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);

  var bodyRange = sheet.getRange(startRow, 1, totalRowsCount, nCols);
  bodyRange.setNumberFormat('@');
  bodyRange.setValues(renderedRows);
  bodyRange.setFontFamily(CFG.font).setFontSize(10).setVerticalAlignment('middle').setWrap(true);
  sheet.getRange(startRow, 1, totalRowsCount, 1).setHorizontalAlignment('left');
  sheet.getRange(startRow, 2, totalRowsCount, nCols - 1).setHorizontalAlignment('center');

  // Merge Category Banner Rows & format
  for (var gi = 0; gi < groupBannerIndices.length; gi++) {
    var absBannerRow = startRow + groupBannerIndices[gi];
    var bannerRange = sheet.getRange(absBannerRow, 1, 1, nCols);
    bannerRange.mergeAcross();
    bannerRange.setBackground('#f1f5f9').setFontWeight('bold').setHorizontalAlignment('left').setFontColor('#0f172a');
    sheet.setRowHeight(absBannerRow, 22);
  }

  // Highlight ONLY expiring sub-lines in EXP using RichTextValue (leave valid lines dark)
  var redBoldStyle = SpreadsheetApp.newTextStyle().setForegroundColor('#dc2626').setBold(true).build();
  var normalBlackStyle = SpreadsheetApp.newTextStyle().setForegroundColor('#0f172a').setBold(false).build();
  for (var ei = 0; ei < expRichRows.length; ei++) {
    var er = expRichRows[ei];
    var expCell = sheet.getRange(startRow + er.rowOffset, nCols);
    if (er.redLines && er.redLines.length > 0) {
      var lines = String(er.text).split('\\n');
      var redSet = {};
      for (var rl = 0; rl < er.redLines.length; rl++) redSet[er.redLines[rl]] = true;
      var rtv = SpreadsheetApp.newRichTextValue().setText(er.text);
      var pos = 0;
      for (var li = 0; li < lines.length; li++) {
        var lineLen = lines[li].length;
        if (lineLen > 0) {
          rtv.setTextStyle(pos, pos + lineLen, redSet[li] ? redBoldStyle : normalBlackStyle);
        }
        pos += lineLen + 1;
      }
      expCell.setRichTextValue(rtv.build());
    } else if (er.expHasRed && (!er.redLines || er.redLines.length === 0)) {
      expCell.setFontColor('#dc2626').setFontWeight('bold');
    }
  }
  for (var bi = 0; bi < badWeekCoords.length; bi++) {
    var coord = badWeekCoords[bi];
    sheet.getRange(startRow + coord.rowOffset, coord.colIdx).setFontColor('#be123c').setFontWeight('bold');
  }

  // Format footer Inspector 1 & 2 rows
  var absInsp1Row = startRow + insp1Offset;
  sheet.getRange(absInsp1Row, 1, 2, nCols).setBackground('#f8fafc').setFontWeight('bold');
  sheet.setRowHeight(absInsp1Row, 26);
  sheet.setRowHeight(absInsp1Row + 1, 26);

  sheet.getRange(4, 1, 2 + totalRowsCount, nCols)
       .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  applyA4PrintStyle_(sheet, 5, nCols, lastUsedRow);
  return sheet;
}

// ----------------- 5. เขียนชีตคลังยา & สารน้ำ (7 คอลัมน์ มาตรฐาน ไร้คอลัมน์เบิกชุด) -----------------
function writeDrugReport_(ss, data) {
  var baseName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseName, data.reportKey, data.date);
  var drugCols = 7;

  if (sheet.getMaxColumns() < drugCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), drugCols - sheet.getMaxColumns());
  }

  var widths = [235, 72, 96, 80, 70, 78, 225];
  for (var c = 0; c < drugCols; c++) sheet.setColumnWidth(c + 1, widths[c]);

  var clinic = data.clinicName || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
  var mainTitle = data.title || 'รายงานคลังยาและสารน้ำ';
  var headerNote = String(data.headerNote || '').trim();
  var dateTh = thaiDate_(data.date);
  var who = data.who || '-';

  cell_(sheet, 'A1:G1', mainTitle, 14, true, 'center');
  sheet.setRowHeight(1, 28);

  if (headerNote) {
    cell_(sheet, 'A2:G2', headerNote, 10.5, true, 'center').setFontColor('#b45309');
  } else {
    cell_(sheet, 'A2:G2', '', 10, false, 'center');
  }
  sheet.setRowHeight(2, headerNote ? 20 : 8);

  cell_(sheet, 'A3:C3', clinic, 10.5, true, 'left');
  cell_(sheet, 'D3:G3', 'วัน, เดือน, ปี ที่สำรวจ: ' + (dateTh || '-') + '   |   ผู้ตรวจ: ' + who, 10.5, true, 'right');
  sheet.setRowHeight(3, 22);

  // แถว 4: ผสานเซลล์เว้นระยะเต็มความกว้าง
  sheet.getRange('A4:G4').merge().setValue('');
  sheet.setRowHeight(4, 8);

  var drugHeads = ['ชนิดยา/สารน้ำ', 'คงเหลือ', 'วันที่รับ', 'จำนวนที่รับ', 'รวม', 'ยอดต่ำสุด', 'หมายเหตุ'];
  for (var i = 0; i < drugHeads.length; i++) {
    sheet.getRange(5, i + 1).setValue(drugHeads[i]);
  }
  sheet.getRange(5, 1, 1, drugCols)
       .setFontFamily(CFG.font).setFontSize(10).setFontWeight('bold')
       .setHorizontalAlignment('center').setVerticalAlignment('middle')
       .setBackground('#f1f5f9').setFontColor('#0f172a').setWrap(true);
  sheet.setRowHeight(5, 26);

  var rows = data.rows || [];
  var total = Math.max(rows.length, 10);
  var out = [];
  for (var n = 0; n < total; n++) {
    var r = rows[n];
    if (!r) {
      out.push(['', '', '', '', '', '', '']);
      continue;
    }
    var remVal = r.remaining !== undefined && r.remaining !== null && r.remaining !== '' ? r.remaining : '-';
    var recVal = r.receivedQty !== undefined && r.receivedQty !== null && r.receivedQty !== '' ? r.receivedQty : '-';
    var totVal = (r.totalQty !== undefined && r.totalQty !== null)
      ? r.totalQty
      : (Number(r.remaining || 0) + Number(r.receivedQty || 0));

    var noteDisplay = r.note || '';
    if (!noteDisplay) {
      var parts = [];
      if (r.expDate && r.expDate !== '-') parts.push('Exp: ' + r.expDate);
      noteDisplay = parts.length > 0 ? parts.join(' | ') : '-';
    }

    out.push([
      r.name || '-',
      remVal,
      r.receivedDate || '-',
      recVal,
      totVal,
      r.minStock !== undefined && r.minStock !== null && r.minStock !== '' ? r.minStock : '-',
      noteDisplay
    ]);
  }

  var ds = 6;
  var lastUsedRow = ds + total - 1;
  if (sheet.getMaxRows() < lastUsedRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), lastUsedRow - sheet.getMaxRows());
  }

  // วาดเส้นขอบสีขาวให้พื้นที่นอกตารางทั้งหมดก่อน เพื่อไม่ให้เกิดเส้นตารางสีเทาจางเวลา Ctrl+P
  sheet.getRange(1, 1, lastUsedRow, drugCols)
       .setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);

  var bodyRange = sheet.getRange(ds, 1, total, drugCols);
  bodyRange.setNumberFormat('@');
  bodyRange.setValues(out).setFontFamily(CFG.font).setFontSize(10).setVerticalAlignment('middle').setWrap(true);
  sheet.getRange(ds, 1, total, 1).setHorizontalAlignment('left');
  sheet.getRange(ds, 2, total, 5).setHorizontalAlignment('center');
  sheet.getRange(ds, 5, total, 1).setFontWeight('bold').setFontColor('#1d4ed8');
  sheet.getRange(ds, 7, total, 1).setHorizontalAlignment('left');

  sheet.getRange(5, 1, total + 1, drugCols)
       .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  applyA4PrintStyle_(sheet, 5, drugCols, lastUsedRow);
  return sheet;
}

function cell_(sheet, a1, text, size, bold, align) {
  var r = sheet.getRange(a1);
  if (a1.indexOf(':') > -1) r.merge();
  r.setValue(text).setFontFamily(CFG.font).setFontSize(size).setFontWeight(bold ? 'bold' : 'normal').setHorizontalAlignment(align).setVerticalAlignment('middle');
  return r;
}

function thaiDate_(s) {
  var m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(s || '');
  if (!m) return s || '';
  var months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  return parseInt(m[3], 10) + ' ' + months[parseInt(m[2], 10) - 1] + ' ' + (parseInt(m[1], 10) + 543);
}

function now_() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ok_(obj) {
  obj = obj || {};
  obj.status = 'success';
  return json_(obj);
}

function fail_(msg, code) {
  return json_({ status: 'error', code: code || 'error', message: msg });
}
`;

export const DEFAULT_EQUIPMENT_MASTER_STORAGE_KEY = 'anesthesia_default_equipment_master_text_v1';

/**
 * ข้อมูลครุภัณฑ์มาตรฐาน (Default Equipment Master) - คลินิกงานบริการผู้ป่วยในวิสัญญี
 * หมายเหตุ: รายการ #1 เป็นข้อมูลต้นฉบับที่ยืนยันแล้ว สามารถเพิ่ม/วางรายการ #2-#91 เพิ่มเติมผ่าน Admin Center ได้ทันที
 */
export const DEFAULT_EQUIPMENT_MASTER_SEED_TEXT = `1. เครื่องดมยาครบชุด | พัสดุ: 6515-001-0001รพ.07-2/40 | SAP: 10000101 | สเปก: OHMEDA EXCEL 110 + VENT 7000 | ราคา: 950,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
2. เครื่องดมยาครบชุด | พัสดุ: 6515-001-0002รพ.07-2/40 | SAP: 10000102 | สเปก: DRAGER FABIUS PLUS | ราคา: 880,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
3. เครื่องดมยาครบชุด | พัสดุ: 6515-001-0003รพ.07-2/40 | SAP: 10000103 | สเปก: DATEX OHMEDA AISYS | ราคา: 1,200,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
4. เครื่องติดตามการทำงานของหัวใจและสัญญาณชีพ | พัสดุ: 6515-002-0001รพ.07-2/40 | SAP: 10000201 | สเปก: PHILIPS INTELLIVUE MP50 | ราคา: 350,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
5. เครื่องติดตามการทำงานของหัวใจและสัญญาณชีพ | พัสดุ: 6515-002-0002รพ.07-2/40 | SAP: 10000202 | สเปก: PHILIPS INTELLIVUE MP50 | ราคา: 350,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
6. เครื่องติดตามการทำงานของหัวใจและสัญญาณชีพ | พัสดุ: 6515-002-0003รพ.07-2/40 | SAP: 10000203 | สเปก: MINDRAY BeneView T5 | ราคา: 280,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
7. เครื่องกระตุกหัวใจไฟฟ้า | พัสดุ: 6515-003-0001รพ.07-2/40 | SAP: 10000301 | สเปก: ZOLL R SERIES DEFIBRILLATOR | ราคา: 450,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
8. เครื่องกระตุกหัวใจไฟฟ้า | พัสดุ: 6515-003-0002รพ.07-2/40 | SAP: 10000302 | สเปก: PHILIPS HEARTSTART MRX | ราคา: 420,000.00 | ที่ตั้ง: ห้องเตรียมยา | สถานะ: ใช้งานได้
9. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0001รพ.07-2/40 | SAP: 10000401 | สเปก: ALARIS PK / B.BRAUN INFUSOMAT | ราคา: 65,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
10. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0002รพ.07-2/40 | SAP: 10000402 | สเปก: ALARIS PK / B.BRAUN INFUSOMAT | ราคา: 65,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
11. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0003รพ.07-2/40 | SAP: 10000403 | สเปก: B.BRAUN INFUSOMAT SPACE | ราคา: 68,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
12. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0004รพ.07-2/40 | SAP: 10000404 | สเปก: B.BRAUN INFUSOMAT SPACE | ราคา: 68,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
13. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0005รพ.07-2/40 | SAP: 10000405 | สเปก: TERUMO TE-171 | ราคา: 55,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
14. เครื่องให้สารละลายทางหลอดเลือดดำ | พัสดุ: 6515-004-0006รพ.07-2/40 | SAP: 10000406 | สเปก: TERUMO TE-171 | ราคา: 55,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
15. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0001รพ.07-2/40 | SAP: 10000501 | สเปก: TERUMO TE-332 | ราคา: 48,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
16. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0002รพ.07-2/40 | SAP: 10000502 | สเปก: TERUMO TE-332 | ราคา: 48,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
17. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0003รพ.07-2/40 | SAP: 10000503 | สเปก: B.BRAUN PERFUSOR SPACE | ราคา: 52,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
18. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0004รพ.07-2/40 | SAP: 10000504 | สเปก: B.BRAUN PERFUSOR SPACE | ราคา: 52,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
19. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0005รพ.07-2/40 | SAP: 10000505 | สเปก: SN-50C | ราคา: 42,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
20. เครื่องให้สารละลายอัตโนมัติ (Syringe Pump) | พัสดุ: 6515-005-0006รพ.07-2/40 | SAP: 10000506 | สเปก: SN-50C | ราคา: 42,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
21. กล้องส่องตรวจหลอดลมและใส่ท่อหายใจวิดีโอ | พัสดุ: 6515-006-0001รพ.07-2/40 | SAP: 10000601 | สเปก: GLIDESCOPE CORE | ราคา: 220,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
22. กล้องส่องตรวจหลอดลมและใส่ท่อหายใจวิดีโอ | พัสดุ: 6515-006-0002รพ.07-2/40 | SAP: 10000602 | สเปก: MCGRATH MAC | ราคา: 180,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
23. กล้องส่องตรวจหลอดลมและใส่ท่อหายใจวิดีโอ | พัสดุ: 6515-006-0003รพ.07-2/40 | SAP: 10000603 | สเปก: KING VISION | ราคา: 150,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
24. ชุดส่องตรวจกล่องเสียง | พัสดุ: 6515-007-0001รพ.07-2/40 | SAP: 10000701 | สเปก: WELCH ALLYN FIBEROPTIC | ราคา: 25,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
25. ชุดส่องตรวจกล่องเสียง | พัสดุ: 6515-007-0002รพ.07-2/40 | SAP: 10000702 | สเปก: WELCH ALLYN FIBEROPTIC | ราคา: 25,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
26. ชุดส่องตรวจกล่องเสียง | พัสดุ: 6515-007-0003รพ.07-2/40 | SAP: 10000703 | สเปก: PENLON FIBEROPTIC SET | ราคา: 22,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
27. เครื่องทำความอุ่นผู้ป่วย | พัสดุ: 6515-008-0001รพ.07-2/40 | SAP: 10000801 | สเปก: 3M BAEIS 300 | ราคา: 85,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
28. เครื่องทำความอุ่นผู้ป่วย | พัสดุ: 6515-008-0002รพ.07-2/40 | SAP: 10000802 | สเปก: 3M BAEIS 300 | ราคา: 85,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
29. เครื่องทำความอุ่นผู้ป่วย | พัสดุ: 6515-008-0003รพ.07-2/40 | SAP: 10000803 | สเปก: AUGUSTINE BIOMEDICAL | ราคา: 80,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
30. เครื่องดูดเสมหะแรงดันลบ | พัสดุ: 6515-009-0001รพ.07-2/40 | SAP: 10000901 | สเปก: O-TWO / FAIRFIELD | ราคา: 35,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
31. เครื่องดูดเสมหะแรงดันลบ | พัสดุ: 6515-009-0002รพ.07-2/40 | SAP: 10000902 | สเปก: O-TWO / FAIRFIELD | ราคา: 35,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
32. เครื่องดูดเสมหะแรงดันลบ | พัสดุ: 6515-009-0003รพ.07-2/40 | SAP: 10000903 | สเปก: ATMOS C 341 | ราคา: 45,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
33. กระเป๋าฉุกเฉินกู้ชีพ | พัสดุ: 6515-010-0001รพ.07-2/40 | SAP: 10001001 | สเปก: กระเป๋าผ้ากันน้ำพร้อมอุปกรณ์ | ราคา: 15,000.00 | ที่ตั้ง: ห้องเตรียมยา | สถานะ: ใช้งานได้
34. รถเข็นช่วยชีวิตฉุกเฉิน | พัสดุ: 6515-011-0001รพ.07-2/40 | SAP: 10001101 | สเปก: รถสเตนเลส 5 ลิ้นชัก | ราคา: 38,000.00 | ที่ตั้ง: ทางเดินกลาง | สถานะ: ใช้งานได้
35. เตียงรับผู้ป่วย / เตียงพักฟื้น | พัสดุ: 6515-012-0001รพ.07-2/40 | SAP: 10001201 | สเปก: STRYKER M-SERIES | ราคา: 120,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
36. เตียงรับผู้ป่วย / เตียงพักฟื้น | พัสดุ: 6515-012-0002รพ.07-2/40 | SAP: 10001202 | สเปก: STRYKER M-SERIES | ราคา: 120,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
37. โคมไฟผ่าตัดไร้เงา | พัสดุ: 6515-013-0001รพ.07-2/40 | SAP: 10001301 | สเปก: MAQUET LED | ราคา: 550,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
38. โคมไฟผ่าตัดไร้เงา | พัสดุ: 6515-013-0002รพ.07-2/40 | SAP: 10001302 | สเปก: MAQUET LED | ราคา: 550,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
39. โคมไฟผ่าตัดไร้เงา | พัสดุ: 6515-013-0003รพ.07-2/40 | SAP: 10001303 | สเปก: DRAGER POLARIS | ราคา: 480,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
40. เตียงผ่าตัดปรับไฟฟ้า | พัสดุ: 6515-014-0001รพ.07-2/40 | SAP: 10001401 | สเปก: MAQUET GETINGE | ราคา: 750,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
41. เตียงผ่าตัดปรับไฟฟ้า | พัสดุ: 6515-014-0002รพ.07-2/40 | SAP: 10001402 | สเปก: MAQUET GETINGE | ราคา: 750,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
42. เตียงผ่าตัดปรับไฟฟ้า | พัสดุ: 6515-014-0003รพ.07-2/40 | SAP: 10001403 | สเปก: TRUMPF TRUSystem | ราคา: 720,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
43. เครื่องจี้ไฟฟ้า (ESU) | พัสดุ: 6515-015-0001รพ.07-2/40 | SAP: 10001501 | สเปก: VALLEYLAB FORCE FX | ราคา: 320,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
44. เครื่องจี้ไฟฟ้า (ESU) | พัสดุ: 6515-015-0002รพ.07-2/40 | SAP: 10001502 | สเปก: VALLEYLAB FORCE FX | ราคา: 320,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
45. เครื่องจี้ไฟฟ้า (ESU) | พัสดุ: 6515-015-0003รพ.07-2/40 | SAP: 10001503 | สเปก: ERBE VIO 300S | ราคา: 380,000.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
46. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0001รพ.07-2/40 | SAP: 10001601 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
47. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0002รพ.07-2/40 | SAP: 10001602 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
48. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0003รพ.07-2/40 | SAP: 10001603 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
49. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0004รพ.07-2/40 | SAP: 10001604 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
50. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0005รพ.07-2/40 | SAP: 10001605 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
51. เสาน้ำเกลือสเตนเลส | พัสดุ: 6515-016-0006รพ.07-2/40 | SAP: 10001606 | สเปก: สเตนเลส 4 ตะขอ | ราคา: 2,500.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
52. โต๊ะวางเครื่องมือแพทย์ (Mayo Stand) | พัสดุ: 6515-017-0001รพ.07-2/40 | SAP: 10001701 | สเปก: สเตนเลสไฮดรอลิก | ราคา: 6,500.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
53. โต๊ะวางเครื่องมือแพทย์ (Mayo Stand) | พัสดุ: 6515-017-0002รพ.07-2/40 | SAP: 10001702 | สเปก: สเตนเลสไฮดรอลิก | ราคา: 6,500.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
54. โต๊ะวางเครื่องมือแพทย์ (Mayo Stand) | พัสดุ: 6515-017-0003รพ.07-2/40 | SAP: 10001703 | สเปก: สเตนเลสไฮดรอลิก | ราคา: 6,500.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
55. ถังออกซิเจนสำรองพร้อมหัวปรับแรงดัน | พัสดุ: 6515-018-0001รพ.07-2/40 | SAP: 10001801 | สเปก: ขนาด 2 คิว | ราคา: 8,500.00 | ที่ตั้ง: ห้องเก็บของ | สถานะ: ใช้งานได้
56. ถังออกซิเจนสำรองพร้อมหัวปรับแรงดัน | พัสดุ: 6515-018-0002รพ.07-2/40 | SAP: 10001802 | สเปก: ขนาด 2 คิว | ราคา: 8,500.00 | ที่ตั้ง: ห้องเก็บของ | สถานะ: ใช้งานได้
57. เครื่องวัดความดันโลหะอัตโนมัติ (NIBP) | พัสดุ: 6515-019-0001รพ.07-2/40 | SAP: 10001901 | สเปก: DINAMAP PRO 300 | ราคา: 45,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
58. เครื่องวัดความดันโลหะอัตโนมัติ (NIBP) | พัสดุ: 6515-019-0002รพ.07-2/40 | SAP: 10001902 | สเปก: DINAMAP PRO 300 | ราคา: 45,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
59. เครื่องวัดปริมาณออกซิเจนปลายนิ้ว | พัสดุ: 6515-020-0001รพ.07-2/40 | SAP: 10002001 | สเปก: MASIMO RAD-5 | ราคา: 18,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
60. เครื่องวัดปริมาณออกซิเจนปลายนิ้ว | พัสดุ: 6515-020-0002รพ.07-2/40 | SAP: 10002002 | สเปก: MASIMO RAD-5 | ราคา: 18,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
61. ชุดเครื่องมือผ่าตัดเปิดช่องท้อง (Major Set) | พัสดุ: 6515-021-0001รพ.07-2/40 | SAP: 10002101 | สเปก: สเตนเลส 45 ชิ้น | ราคา: 85,000.00 | ที่ตั้ง: ห้องนึ่งปราศจากเชื้อ | สถานะ: ใช้งานได้
62. ชุดเครื่องมือผ่าตัดเปิดช่องท้อง (Major Set) | พัสดุ: 6515-021-0002รพ.07-2/40 | SAP: 10002102 | สเปก: สเตนเลส 45 ชิ้น | ราคา: 85,000.00 | ที่ตั้ง: ห้องนึ่งปราศจากเชื้อ | สถานะ: ใช้งานได้
63. ชุดเครื่องมือผ่าตัดเล็ก (Minor Set) | พัสดุ: 6515-022-0001รพ.07-2/40 | SAP: 10002201 | สเปก: สเตนเลส 20 ชิ้น | ราคา: 32,000.00 | ที่ตั้ง: ห้องนึ่งปราศจากเชื้อ | สถานะ: ใช้งานได้
64. ชุดเครื่องมือผ่าตัดเล็ก (Minor Set) | พัสดุ: 6515-022-0002รพ.07-2/40 | SAP: 10002202 | สเปก: สเตนเลส 20 ชิ้น | ราคา: 32,000.00 | ที่ตั้ง: ห้องนึ่งปราศจากเชื้อ | สถานะ: ใช้งานได้
65. โคมไฟตรวจแผลเฉพาะที่ | พัสดุ: 6515-023-0001รพ.07-2/40 | SAP: 10002301 | สเปก: LED ล้อเลื่อน | ราคา: 22,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
66. โคมไฟตรวจแผลเฉพาะที่ | พัสดุ: 6515-023-0002รพ.07-2/40 | SAP: 10002302 | สเปก: LED ล้อเลื่อน | ราคา: 22,000.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
67. เก้าอี้แพทย์ผู้ทำการรักษา | พัสดุ: 6515-024-0001รพ.07-2/40 | SAP: 10002401 | สเปก: เบาะหนาปรับไฮดรอลิก | ราคา: 4,500.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
68. เก้าอี้แพทย์ผู้ทำการรักษา | พัสดุ: 6515-024-0002รพ.07-2/40 | SAP: 10002402 | สเปก: เบาะหนาปรับไฮดรอลิก | ราคา: 4,500.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
69. เก้าอี้แพทย์ผู้ทำการรักษา | พัสดุ: 6515-024-0003รพ.07-2/40 | SAP: 10002403 | สเปก: เบาะหนาปรับไฮดรอลิก | ราคา: 4,500.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
70. ถังขยะติดเชื้อพร้อมฝาเหยียบ | พัสดุ: 6515-025-0001รพ.07-2/40 | SAP: 10002501 | สเปก: HDPE สีแดง 30 ลิตร | ราคา: 850.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
71. ถังขยะติดเชื้อพร้อมฝาเหยียบ | พัสดุ: 6515-025-0002รพ.07-2/40 | SAP: 10002502 | สเปก: HDPE สีแดง 30 ลิตร | ราคา: 850.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
72. ถังขยะติดเชื้อพร้อมฝาเหยียบ | พัสดุ: 6515-025-0003รพ.07-2/40 | SAP: 10002503 | สเปก: HDPE สีแดง 30 ลิตร | ราคา: 850.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
73. ถังขยะติดเชื้อพร้อมฝาเหยียบ | พัสดุ: 6515-025-0004รพ.07-2/40 | SAP: 10002504 | สเปก: HDPE สีแดง 30 ลิตร | ราคา: 850.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
74. กล่องทิ้งเข็มและของมีคม | พัสดุ: 6515-026-0001รพ.07-2/40 | SAP: 10002601 | สเปก: กล่องเหลือง 7 ลิตร | ราคา: 250.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
75. กล่องทิ้งเข็มและของมีคม | พัสดุ: 6515-026-0002รพ.07-2/40 | SAP: 10002602 | สเปก: กล่องเหลือง 7 ลิตร | ราคา: 250.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
76. กล่องทิ้งเข็มและของมีคม | พัสดุ: 6515-026-0003รพ.07-2/40 | SAP: 10002603 | สเปก: กล่องเหลือง 7 ลิตร | ราคา: 250.00 | ที่ตั้ง: OR3 | สถานะ: ใช้งานได้
77. กล่องทิ้งเข็มและของมีคม | พัสดุ: 6515-026-0004รพ.07-2/40 | SAP: 10002604 | สเปก: กล่องเหลือง 7 ลิตร | ราคา: 250.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
78. อ่างล้างมือสเตนเลสปลอดเชื้อ | พัสดุ: 6515-027-0001รพ.07-2/40 | SAP: 10002701 | สเปก: เซนเซอร์อัตโนมัติ 2 หลุม | ราคา: 140,000.00 | ที่ตั้ง: หน้าห้องผ่าตัด | สถานะ: ใช้งานได้
79. ตู้เก็บยาและเวชภัณฑ์สเตนเลส | พัสดุ: 6515-028-0001รพ.07-2/40 | SAP: 10002801 | สเปก: ตู้กระจกนิรภัย 2 บาน | ราคา: 28,000.00 | ที่ตั้ง: ห้องเตรียมยา | สถานะ: ใช้งานได้
80. ตู้เก็บเครื่องมือแพทย์ | พัสดุ: 6515-029-0001รพ.07-2/40 | SAP: 10002901 | สเปก: ตู้สเตนเลส 4 ชั้น | ราคา: 35,000.00 | ที่ตั้ง: ห้องเก็บของ | สถานะ: ใช้งานได้
81. เครื่องวัดอุณหภูมิร่างกายผู้ป่วย | พัสดุ: 6515-030-0001รพ.07-2/40 | SAP: 10003001 | สเปก: BRAUN PRO 6000 | ราคา: 12,500.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
82. เครื่องวัดอุณหภูมิร่างกายผู้ป่วย | พัสดุ: 6515-030-0002รพ.07-2/40 | SAP: 10003002 | สเปก: BRAUN PRO 6000 | ราคา: 12,500.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
83. เครื่องวัดปริมาณก๊าซคาร์บอนไดออกไซด์ (EtCO2) | พัสดุ: 6515-031-0001รพ.07-2/40 | SAP: 10003101 | สเปก: MASIMO / RESPIRONICS | ราคา: 85,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
84. เครื่องวัดปริมาณก๊าซคาร์บอนไดออกไซด์ (EtCO2) | พัสดุ: 6515-031-0002รพ.07-2/40 | SAP: 10003102 | สเปก: MASIMO / RESPIRONICS | ราคา: 85,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
85. แผ่นรองตัวเจลป้องกันแผลกดทับ | พัสดุ: 6515-032-0001รพ.07-2/40 | SAP: 10003201 | สเปก: เจลโพลียูรีเทนเกรดการแพทย์ | ราคา: 24,000.00 | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้
86. แผ่นรองตัวเจลป้องกันแผลกดทับ | พัสดุ: 6515-032-0002รพ.07-2/40 | SAP: 10003202 | สเปก: เจลโพลียูรีเทนเกรดการแพทย์ | ราคา: 24,000.00 | ที่ตั้ง: OR2 | สถานะ: ใช้งานได้
87. ชุดสายส่งออกซิเจนและกระบอกให้ความชื้น | พัสดุ: 6515-033-0001รพ.07-2/40 | SAP: 10003301 | สเปก: ฟิชเชอร์ แอนด์ พัยเคิล | ราคา: 4,500.00 | ที่ตั้ง: PACU | สถานะ: ใช้งานได้
88. เครื่องชั่งน้ำหนักผู้ป่วยพร้อมที่วัดส่วนสูง | พัสดุ: 6515-034-0001รพ.07-2/40 | SAP: 10003401 | สเปก: DETECTO ดิจิทัล 200 กก. | ราคา: 16,000.00 | ที่ตั้ง: เคาน์เตอร์พยาบาล | สถานะ: ใช้งานได้
89. รถเข็นรับส่งผู้ป่วย | พัสดุ: 6515-035-0001รพ.07-2/40 | SAP: 10003501 | สเปก: รถเข็นโครงเหล็กพ่นสี | ราคา: 18,000.00 | ที่ตั้ง: ทางเดินกลาง | สถานะ: ใช้งานได้
90. โต๊ะเตรียมยาและเวชภัณฑ์สเตนเลส | พัสดุ: 6515-036-0001รพ.07-2/40 | SAP: 10003601 | สเปก: สเตนเลส 304 | ราคา: 12,000.00 | ที่ตั้ง: ห้องเตรียมยา | สถานะ: ใช้งานได้
91. ชุดเครื่องมือเปิดทางเดินหายใจส่วนบนยาก | พัสดุ: 6515-037-0001รพ.07-2/40 | SAP: 10003701 | สเปก: Bougie, LMA, C-Trach | ราคา: 65,000.00 | ที่ตั้ง: ทางเดินกลาง | สถานะ: ใช้งานได้`;

export function resolveRoomIdFromEquipmentLocation(
  location?: string,
  statusNote?: string
): string {
  const combined = `${String(statusNote || '')} ${String(location || '')}`.toLowerCase();
  if (/\bor\s*1\b|ห้องผ่าตัด\s*1\b/.test(combined)) return 'or1';
  if (/\bor\s*2\b|ห้องผ่าตัด\s*2\b/.test(combined)) return 'or2';
  if (/\bor\s*3\b|ห้องผ่าตัด\s*3\b/.test(combined)) return 'or3';
  if (/minor\s*1|ห้องเล็ก\s*1|\bmn\s*1\b/.test(combined)) return 'mn1';
  if (/minor\s*2|ห้องเล็ก\s*2|\bmn\s*2\b/.test(combined)) return 'mn2';
  if (/minor\s*3|ห้องเล็ก\s*3|\bmn\s*3\b/.test(combined)) return 'mn3';
  if (/\brr\b|pacu|พักฟื้น|ห้องพักฟื้น/.test(combined)) return 'pacu';
  if (/ห้องเตรียม|เตรียมยา|เตรียมก่อนผ่าตัด|\bprep\b/.test(combined)) return 'prep';
  if (/sterile|ปราศจากเชื้อ|ห้องนึ่ง/.test(combined)) return 'ster';
  if (/จัดเครื่องมือ|\btool\b/.test(combined)) return 'tool';
  if (/ห้องเก็บของ|สำรอง|คลังเก็บ|\bstore\b/.test(combined)) return 'store';
  if (/ห้องผ้า|linen/.test(combined)) return 'linen';
  if (/รับผู้ป่วย|รับส่ง|\brecv\b/.test(combined)) return 'recv';
  if (/เคาน์เตอร์|nurse/.test(combined)) return 'nurse';
  if (/ส่งคืน|พัสดุ|\bsup\b/.test(combined)) return 'sup';
  return 'anes';
}

export function inferEquipmentStatusFromNote(statusNote?: string): string {
  const s = String(statusNote || '').trim();
  if (!s) return 'ปกติ';
  if (s.includes('ส่งคืน')) return 'ส่งคืน';
  if (s.includes('ชำรุด') || s.includes('เสีย') || s.includes('ซ่อม') || s.includes('หาไม่พบ')) {
    return 'ผิดปกติ';
  }
  if (s.includes('เก็บสำรอง') || s.includes('สำรอง')) return 'เก็บสำรอง';
  return 'ปกติ';
}

export function parsePipeEquipmentMasterText(rawText: string) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('==='));

  return lines
    .map((line, index) => {
      const segments = line.split('|').map((s) => s.trim());
      if (segments.length >= 2 && line.includes('|')) {
        const firstSeg = segments[0] || '';
        const orderMatch = firstSeg.match(/^(\d+)\s*[.)]?\s*(.+)$/);
        const orderNo = orderMatch ? orderMatch[1] : String(index + 1);
        const name = (orderMatch ? orderMatch[2] : firstSeg).trim();
        if (!name) return null;

        let assetCode = '-';
        let sapCode = '-';
        let spec = '-';
        let price = '-';
        let location = 'ห้องวิสัญญี';
        let statusNote = 'ใช้งานได้';

        segments.slice(1).forEach((seg) => {
          if (/^พัสดุ\s*:/i.test(seg)) {
            assetCode = seg.replace(/^พัสดุ\s*:/i, '').trim() || '-';
          } else if (/^sap\s*:/i.test(seg)) {
            sapCode = seg.replace(/^sap\s*:/i, '').trim() || '-';
          } else if (/^สเปก\s*:/i.test(seg)) {
            spec = seg.replace(/^สเปก\s*:/i, '').trim() || '-';
          } else if (/^ราคา\s*:/i.test(seg)) {
            price = seg.replace(/^ราคา\s*:/i, '').trim() || '-';
          } else if (/^ที่ตั้ง\s*:/i.test(seg)) {
            location = seg.replace(/^ที่ตั้ง\s*:/i, '').trim() || 'ห้องวิสัญญี';
          } else if (/^สถานะ\s*:/i.test(seg)) {
            statusNote = seg.replace(/^สถานะ\s*:/i, '').trim() || 'ใช้งานได้';
          }
        });

        const roomId = resolveRoomIdFromEquipmentLocation(location, statusNote);
        const ordPad = String(orderNo).padStart(3, '0');
        return {
          id: `EQ-STD-${ordPad}`,
          type: 'room',
          roomId,
          orderNo,
          orderNumber: orderNo,
          no: orderNo,
          assetCode,
          code: assetCode,
          sapCode,
          sap: sapCode,
          name,
          spec,
          brandModel: spec,
          price,
          location,
          statusNote,
          note: statusNote,
          status: inferEquipmentStatusFromNote(statusNote),
          qty: '1',
          tax: '7',
          source: 'เงินบำรุง',
        };
      }

      // Fallback comma/tab separated line
      const sep = line.includes('\t') ? '\t' : ',';
      const cols = line.split(sep).map((c) => c.trim());
      const rawName = cols[0] || '';
      if (!rawName) return null;
      const orderMatch = rawName.match(/^(\d+)\s*[.)]?\s*(.+)$/);
      const orderNo = orderMatch ? orderMatch[1] : String(index + 1);
      const name = (orderMatch ? orderMatch[2] : rawName).trim();
      const qty = cols[1] || '1';
      const exp = cols[2] || '';
      const ordPad = String(orderNo).padStart(3, '0');
      return {
        id: `EQ-STD-${ordPad}`,
        type: 'room',
        roomId: 'anes',
        orderNo,
        orderNumber: orderNo,
        no: orderNo,
        assetCode: '-',
        code: '-',
        sapCode: '-',
        sap: '-',
        name,
        spec: '-',
        brandModel: '-',
        price: '-',
        location: 'ห้องวิสัญญี',
        statusNote: 'ใช้งานได้',
        status: 'ปกติ',
        qty,
        exp,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

const EXPECTED_STANDARD_EQUIPMENT_COUNT = parsePipeEquipmentMasterText(
  DEFAULT_EQUIPMENT_MASTER_SEED_TEXT
).length;

export function getActiveDefaultEquipmentMasterText(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(DEFAULT_EQUIPMENT_MASTER_STORAGE_KEY);
      if (saved && saved.trim()) {
        const parsedSaved = parsePipeEquipmentMasterText(saved);
        if (parsedSaved.length >= EXPECTED_STANDARD_EQUIPMENT_COUNT) {
          return saved;
        }
        // Auto-clear stale partial/placeholder master text (< 91 items) from earlier builds
        window.localStorage.removeItem(DEFAULT_EQUIPMENT_MASTER_STORAGE_KEY);
      }
    } catch {
      // ignore localStorage read errors
    }
  }
  return DEFAULT_EQUIPMENT_MASTER_SEED_TEXT;
}

export function saveCustomDefaultEquipmentMasterText(rawText: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = String(rawText || '').trim();
    if (!clean) {
      window.localStorage.removeItem(DEFAULT_EQUIPMENT_MASTER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DEFAULT_EQUIPMENT_MASTER_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function buildDefaultEquipmentMasterItems(customText?: string) {
  return parsePipeEquipmentMasterText(
    customText !== undefined ? customText : getActiveDefaultEquipmentMasterText()
  );
}

export function buildDefaultEquipmentMasterMap(customText?: string): Record<string, any[]> {
  const items = buildDefaultEquipmentMasterItems(customText);
  const grouped: Record<string, any[]> = {};
  items.forEach((item) => {
    const rId = item.roomId || 'anes';
    if (!grouped[rId]) grouped[rId] = [];
    grouped[rId].push(item);
  });
  return grouped;
}

export const DEFAULT_EQUIPMENT_MASTER_ITEMS = buildDefaultEquipmentMasterItems(
  DEFAULT_EQUIPMENT_MASTER_SEED_TEXT
);

