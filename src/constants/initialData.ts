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
const getSampleExpDate = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
};

// ==========================================
// 1. รายการอุปกรณ์ กระเป๋ายา Emergency (BAG - มาตรฐาน 22 รายการ)
// ==========================================
export const buildStandard22BagItems = () => {
  type SubExpDef = { label: string; exp: string; qty: number; hasNoExp?: boolean };
  const makeSubItem = (defs: SubExpDef[]) => ({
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
// 2. รายการอุปกรณ์ รถ Emergency (CAR - มาตรฐาน 44 รายการ)
// ==========================================
export const buildStandard44CrashCartItems = () => {
  const air = 'อุปกรณ์สำหรับใส่ท่อช่วยหายใจ';
  const iv = 'อุปกรณ์สำหรับให้สารน้ำ/สายทางหลอดเลือดดำ';
  const ready = 'วัสดุและอุปกรณ์เตรียมพร้อมใช้';

  return [
    // --- หมวดที่ 1: อุปกรณ์สำหรับใส่ท่อช่วยหายใจ (22 รายการ) ---
    { id: 'CART-01', code: 'CART-01', no: '1', groupName: air, category: air, location: air, type: 'cart', name: '1. Laryngoscope + blade No. 1, 2', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ชุดส่องกล่องเสียงด้ามพร้อมใบมีดเบอร์ 1 และ 2', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-02', code: 'CART-02', no: '2', groupName: air, category: air, location: air, type: 'cart', name: 'Laryngoscope + blade No. 3, 4', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ชุดส่องกล่องเสียงด้ามพร้อมใบมีดเบอร์ 3 และ 4', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-03', code: 'CART-03', no: '3', groupName: air, category: air, location: air, type: 'cart', name: '2. Endotracheal tube No. 4, 5, 5.5, 6', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ท่อช่วยหายใจเด็ก-ผู้ใหญ่ขนาดเล็กปลอดเชื้อ', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },
    { id: 'CART-04', code: 'CART-04', no: '4', groupName: air, category: air, location: air, type: 'cart', name: 'Endotracheal tube No. 6.5, 7', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ท่อช่วยหายใจผู้ใหญ่เบอร์ 6.5 และ 7.0 ชนิดมี cuff', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(210), img: '' },
    { id: 'CART-05', code: 'CART-05', no: '5', groupName: air, category: air, location: air, type: 'cart', name: 'Endotracheal tube No. 7.5', qty: '1 อัน', unitText: '1 อัน', spec: 'ท่อช่วยหายใจผู้ใหญ่เบอร์ 7.5 ชนิดมี cuff ปลอดเชื้อ', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(240), img: '' },
    { id: 'CART-06', code: 'CART-06', no: '6', groupName: air, category: air, location: air, type: 'cart', name: '3. LMA No. 2, 3, 4', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'หน้ากากครอบกล่องเสียง LMA เบอร์ 2, 3, 4', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(150), img: '' },
    { id: 'CART-07', code: 'CART-07', no: '7', groupName: air, category: air, location: air, type: 'cart', name: '4. Oral airway No. 2, 3, 4', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ท่อเปิดทางเดินหายใจทางปากเบอร์ 2, 3, 4', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(300), img: '' },
    { id: 'CART-08', code: 'CART-08', no: '8', groupName: air, category: air, location: air, type: 'cart', name: '5. Nasal airway No. 6.5, 7, 7.5', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ท่อเปิดทางเดินหายใจทางจมูกเบอร์ 6.5, 7, 7.5', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(270), img: '' },
    { id: 'CART-09', code: 'CART-09', no: '9', groupName: air, category: air, location: air, type: 'cart', name: '6. Ambu bag (เด็ก, ผู้ใหญ่)', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ลูกสูบช่วยหายใจกู้ชีพพร้อมถุงสำรองออกซิเจน', source: 'เงินงบประมาณ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-10', code: 'CART-10', no: '10', groupName: air, category: air, location: air, type: 'cart', name: '7. Face Mask No. 1, 2', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'หน้ากากครอบจมูกและปากขนาดเด็กเบอร์ 1, 2', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-11', code: 'CART-11', no: '11', groupName: air, category: air, location: air, type: 'cart', name: 'Face Mask No. 3, 4', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'หน้ากากครอบจมูกและปากขนาดผู้ใหญ่เบอร์ 3, 4', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-12', code: 'CART-12', no: '12', groupName: air, category: air, location: air, type: 'cart', name: '8. O2 Cannula (ผู้ใหญ่)', qty: '1 อัน', unitText: '1 อัน', spec: 'สายออกซิเจนแคนนูลาสำหรับผู้ใหญ่', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },
    { id: 'CART-13', code: 'CART-13', no: '13', groupName: air, category: air, location: air, type: 'cart', name: '9. O2 mask (เด็ก, ผู้ใหญ่)', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'หน้ากากให้ออกซิเจนชนิดเด็กและผู้ใหญ่', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(240), img: '' },
    { id: 'CART-14', code: 'CART-14', no: '14', groupName: air, category: air, location: air, type: 'cart', name: '10. Set พ่นยา', qty: '1 อัน', unitText: '1 อัน', spec: 'ชุดอุปกรณ์สำหรับพ่นยาขยายหลอดลม (Nebulizer kit)', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(120), img: '' },
    { id: 'CART-15', code: 'CART-15', no: '15', groupName: air, category: air, location: air, type: 'cart', name: '11. สายท่อออกซิเจน', qty: '1 อัน', unitText: '1 อัน', spec: 'สายท่อยางต่อถังออกซิเจน', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-16', code: 'CART-16', no: '16', groupName: air, category: air, location: air, type: 'cart', name: '12. สาย Suction No. 10, 12, 14', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'สายดูดเสมหะปลอดเชื้อเบอร์ 10, 12, 14', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(200), img: '' },
    { id: 'CART-17', code: 'CART-17', no: '17', groupName: air, category: air, location: air, type: 'cart', name: '13. Stylet (ใหญ่, กลาง, เล็ก)', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'ลวดนำทางท่อช่วยหายใจ (ใหญ่, กลาง, เล็ก)', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-18', code: 'CART-18', no: '18', groupName: air, category: air, location: air, type: 'cart', name: '14. Magill Forceps', qty: '1 อัน', unitText: '1 อัน', spec: 'คีมคีบสิ่งแปลกปลอมในทางเดินหายใจสเตนเลส', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-19', code: 'CART-19', no: '19', groupName: air, category: air, location: air, type: 'cart', name: '15. K-Y jelly', qty: '1 หลอด', unitText: '1 หลอด', spec: 'เจลหล่อลื่นปลอดเชื้อชนิดซอง/หลอด', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(150), img: '' },
    { id: 'CART-20', code: 'CART-20', no: '20', groupName: air, category: air, location: air, type: 'cart', name: '16. Tape สำหรับยึดท่อช่วยหายใจ', qty: '4 เส้น', unitText: '4 เส้น', spec: 'สายยาง/เทปรัดยึดท่อช่วยหายใจ', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-21', code: 'CART-21', no: '21', groupName: air, category: air, location: air, type: 'cart', name: '17. Syringe blow cuff', qty: '2 อัน', unitText: '2 อัน', spec: 'กระบอกฉีดยาสำหรับสูบลม cuff ETT', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-22', code: 'CART-22', no: '22', groupName: air, category: air, location: air, type: 'cart', name: '18. Stethoscope', qty: '1 อัน', unitText: '1 อัน', spec: 'หูฟังตรวจฟังเสียงปอดและหัวใจ', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },

    // --- หมวดที่ 2: อุปกรณ์สำหรับให้สารน้ำ/สายทางหลอดเลือดดำ (14 รายการ) ---
    { id: 'CART-23', code: 'CART-23', no: '23', groupName: iv, category: iv, location: iv, type: 'cart', name: '1. IV Catheter No. 18, 20', qty: 'อย่างละ 2 อัน', unitText: 'อย่างละ 2 อัน', spec: 'เข็มเปิดเส้นหลอดเลือดดำเบอร์ 18 และ 20', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(90), img: '' },
    { id: 'CART-24', code: 'CART-24', no: '24', groupName: iv, category: iv, location: iv, type: 'cart', name: 'IV Catheter No. 22, 24', qty: 'อย่างละ 2 อัน', unitText: 'อย่างละ 2 อัน', spec: 'เข็มเปิดเส้นหลอดเลือดดำเบอร์ 22 และ 24', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(120), img: '' },
    { id: 'CART-25', code: 'CART-25', no: '25', groupName: iv, category: iv, location: iv, type: 'cart', name: '2. IV Set (ใหญ่, เล็ก)', qty: 'อย่างละ 2 อัน', unitText: 'อย่างละ 2 อัน', spec: 'ชุดให้สารน้ำทางหลอดเลือดดำ (หยดมาตรฐานและไมโคร)', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },
    { id: 'CART-26', code: 'CART-26', no: '26', groupName: iv, category: iv, location: iv, type: 'cart', name: '3. Three way', qty: '3 อัน', unitText: '3 อัน', spec: 'ข้อต่อ 3 ทางสำหรับให้สารน้ำและยา', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(210), img: '' },
    { id: 'CART-27', code: 'CART-27', no: '27', groupName: iv, category: iv, location: iv, type: 'cart', name: '4. Tourniquet, ไม้บล็อก, Transpore', qty: 'อย่างละ 1 อัน', unitText: 'อย่างละ 1 อัน', spec: 'สายรัดแขน ไม้บล็อกแขน และพลาสเตอร์ทรานสพอร์', source: 'คลังพัสดุ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-28', code: 'CART-28', no: '28', groupName: iv, category: iv, location: iv, type: 'cart', name: '5. Extension tube (ผู้ใหญ่, เด็ก) / Extension with T', qty: 'อย่างละ 1 อัน / 3 อัน', unitText: 'อย่างละ 1 อัน / 3 อัน', spec: 'สายต่อเพิ่มความยาวให้สารน้ำผู้ใหญ่และเด็ก', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(140), img: '' },
    { id: 'CART-29', code: 'CART-29', no: '29', groupName: iv, category: iv, location: iv, type: 'cart', name: '6. เข็มเปิดยา No. 18, 20, 22', qty: 'อย่างละ 2 อัน', unitText: 'อย่างละ 2 อัน', spec: 'เข็มดูดยาเบอร์ 18, 20, 22 ปลอดเชื้อ', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },
    { id: 'CART-30', code: 'CART-30', no: '30', groupName: iv, category: iv, location: iv, type: 'cart', name: 'เข็มฉีดยา No. 22, 24', qty: 'อย่างละ 5 อัน', unitText: 'อย่างละ 5 อัน', spec: 'เข็มฉีดยาเบอร์ 22 และ 24 ปลอดเชื้อ', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },
    { id: 'CART-31', code: 'CART-31', no: '31', groupName: iv, category: iv, location: iv, type: 'cart', name: '7. Syringe ขนาด 3, 5, 10 cc', qty: 'อย่างละ 5 อัน', unitText: 'อย่างละ 5 อัน', spec: 'กระบอกฉีดยาปลอดเชื้อขนาด 3, 5, 10 มล.', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(240), img: '' },
    { id: 'CART-32', code: 'CART-32', no: '32', groupName: iv, category: iv, location: iv, type: 'cart', name: '8. สำลีสะอาด, ก๊อซ (Gauze)', qty: '1 กระปุก, 1 ห่อ', unitText: '1 กระปุก, 1 ห่อ', spec: 'สำลีสะอาดและผ้าก๊อซปลอดเชื้อสำหรับทำแผล/เปิดเส้น', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(60), img: '' },
    { id: 'CART-33', code: 'CART-33', no: '33', groupName: iv, category: iv, location: iv, type: 'cart', name: '9. Alcohol', qty: '2 ขวด', unitText: '2 ขวด', spec: 'เอทิลแอลกอฮอล์ 70% ฆ่าเชื้อขวดขนาด 450 มล.', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(150), img: '' },
    { id: 'CART-34', code: 'CART-34', no: '34', groupName: iv, category: iv, location: iv, type: 'cart', name: '10. 5% D/N/2 500 ML', qty: '1 bag', unitText: '1 bag', spec: 'สารน้ำ 5% Dextrose in 0.45% NaCl ขนาด 500 มล.', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(120), img: '' },
    { id: 'CART-35', code: 'CART-35', no: '35', groupName: iv, category: iv, location: iv, type: 'cart', name: '11. 0.9% NSS 1000 ML', qty: '1 bag', unitText: '1 bag', spec: 'สารน้ำ 0.9% Normal Saline Solution 1,000 มล.', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(150), img: '' },
    { id: 'CART-36', code: 'CART-36', no: '36', groupName: iv, category: iv, location: iv, type: 'cart', name: '12. Acetar 1000 ML / 5% D/W 500ml', qty: '1 bag / 3 bag', unitText: '1 bag / 3 bag', spec: 'สารน้ำ Acetar 1,000 มล. และ 5% Dextrose in Water 500 มล.', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(180), img: '' },

    // --- หมวดที่ 3: วัสดุและอุปกรณ์เตรียมพร้อมใช้ (8 รายการ) ---
    { id: 'CART-37', code: 'CART-37', no: '37', groupName: ready, category: ready, location: ready, type: 'cart', name: '1. เครื่องวัดสัญญาณชีพ', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องติดตามสัญญาณชีพผู้ป่วย (Vital Signs Monitor)', source: 'เงินงบประมาณ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-38', code: 'CART-38', no: '38', groupName: ready, category: ready, location: ready, type: 'cart', name: '2. เครื่องดูดเสมหะ', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องดูดเสมหะชนิดเคลื่อนย้ายได้พร้อมกระบอกรองรับ', source: 'เงินงบประมาณ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-39', code: 'CART-39', no: '39', groupName: ready, category: ready, location: ready, type: 'cart', name: '3. Flow meter', qty: '1 อัน', unitText: '1 อัน', spec: 'อุปกรณ์ควบคุมอัตราการไหลของออกซิเจน', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-40', code: 'CART-40', no: '40', groupName: ready, category: ready, location: ready, type: 'cart', name: '4. O2 tank (ถังออกซิเจน)', qty: '2 tank', unitText: '2 tank', spec: 'ถังออกซิเจนสำรองประจำรถ ปริมาณแรงดันไม่ต่ำกว่า 500 PSI (บันทึกค่าถัง 1/ถัง 2 เช่น 1400/1700)', source: 'เงินบำรุง', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-41', code: 'CART-41', no: '41', groupName: ready, category: ready, location: ready, type: 'cart', name: '5. เครื่อง Defibrillator', qty: '1 เครื่อง', unitText: '1 เครื่อง', spec: 'เครื่องกระตุกหัวใจไฟฟ้า Biphasic พร้อม Paddle', source: 'เงินงบประมาณ', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
    { id: 'CART-42', code: 'CART-42', no: '42', groupName: ready, category: ready, location: ready, type: 'cart', name: '6. กล่องยาฉุกเฉิน (Emergency Drug Box)', qty: '1 กล่อง', unitText: '1 กล่อง', spec: 'กล่องยากู้ชีพฉุกเฉินปิดผนึกพร้อมใช้งาน', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(90), img: '' },
    { id: 'CART-43', code: 'CART-43', no: '43', groupName: ready, category: ready, location: ready, type: 'cart', name: '7. กล่องยาความเสี่ยงสูงและยาเร่งด่วน (High Alert & Urgency Drug)', qty: '1 กล่อง', unitText: '1 กล่อง', spec: 'กล่องยาที่มีความเสี่ยงสูงและยาเร่งด่วน', source: 'คลังยา', date: '1 ม.ค. 68', checkType: 'single' as const, exp: getSampleExpDate(120), img: '' },
    { id: 'CART-44', code: 'CART-44', no: '44', groupName: ready, category: ready, location: ready, type: 'cart', name: '8. ใบเลื่อยตัดแอมพูล / มีดตัดแก้ว (Ampoule Cutter)', qty: '3 อัน', unitText: '3 อัน', spec: 'อุปกรณ์ตัดหลอดยาแก้วฉุกเฉินปลอดอันตราย', source: 'พัสดุทั่วไป', date: '1 ม.ค. 68', checkType: 'single' as const, exp: '', img: '' },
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
  ambulance: {
    title: 'เช็ครถพยาบาลฉุกเฉิน (Ambulance)',
    sheet: 'รถพยาบาลฉุกเฉิน',
    groups: {
      'อุปกรณ์ช่วยหายใจและออกซิเจน (Airway & O2)': [
        { name: 'Portable O2 Tank (ถังออกซิเจนพกพาพร้อมเกจ)', code: 'AMB-01', qty: '1 ถัง', spec: 'ถังออกซิเจนอลูมิเนียมพร้อมชุดปรับแรงดันและสาย', source: 'เงินบำรุง', date: '1 ม.ค. 68', no: '1', exp: '', img: '' },
        { name: 'Suction Machine (เครื่องดูดเสมหะพกพา)', code: 'AMB-02', qty: '1 เครื่อง', spec: 'เครื่องดูดเสมหะไฟฟ้า/มือบีบฉุกเฉินพร้อมใช้งาน', source: 'เงินงบประมาณ', date: '1 ม.ค. 68', no: '2', exp: '', img: '' },
        { name: 'Ambu Bag (Adult / Pediatric)', code: 'AMB-03', qty: 'อย่างละ 1 ชุด', spec: 'ถุงบีบกู้ชีพพร้อมหน้ากากและถุงสำรองออกซิเจน', source: 'คลังยา', date: '1 ม.ค. 68', no: '3', exp: '', img: '' },
        { name: 'Endotracheal Tube No. 6.5, 7.0, 7.5, 8.0', code: 'AMB-04', qty: 'อย่างละ 1 เส้น', spec: 'ท่อช่วยหายใจปลอดเชื้อขนาดมาตรฐาน', source: 'คลังยา', date: '1 ม.ค. 68', no: '4', exp: getSampleExpDate(180), img: '' },
        { name: 'Laryngoscope Set (Blade No. 3, 4)', code: 'AMB-05', qty: '1 ชุด', spec: 'ชุดส่องกล่องเสียงด้ามไฟเบอร์ออปติก', source: 'เงินบำรุง', date: '1 ม.ค. 68', no: '5', exp: '', img: '' },
        { name: 'Oral Airway No. 2, 3, 4', code: 'AMB-06', qty: 'อย่างละ 1 อัน', spec: 'ท่อเปิดทางเดินหายใจทางปาก', source: 'คลังพัสดุ', date: '1 ม.ค. 68', no: '6', exp: getSampleExpDate(240), img: '' },
      ],
      'อุปกรณ์ช่วยชีวิตและบาดเจ็บ (Trauma & Resuscitation)': [
        { name: 'AED / Defibrillator (เครื่องกระตุกหัวใจอัตโนมัติ)', code: 'AMB-07', qty: '1 เครื่อง', spec: 'เครื่องกระตุกหัวใจพร้อมแบตเตอรี่และแพด', source: 'เงินบำรุง', date: '1 ม.ค. 68', no: '7', exp: getSampleExpDate(365), img: '' },
        { name: 'Cervical Collar (S, M, L)', code: 'AMB-08', qty: 'อย่างละ 1 อัน', spec: 'เฝือกดามคอฉุกเฉินปรับระดับได้', source: 'คลังพัสดุ', date: '1 ม.ค. 68', no: '8', exp: '', img: '' },
        { name: 'Spine Board / Backboard with Straps', code: 'AMB-09', qty: '1 ชุด', spec: 'กระดานรองหลังยาวพร้อมสายรัดผู้ป่วย', source: 'เงินบำรุง', date: '1 ม.ค. 68', no: '9', exp: '', img: '' },
        { name: 'Splint (แขน/ขา)', code: 'AMB-10', qty: '1 ชุด', spec: 'เฝือกดามกระดูกแขนและขาฉุกเฉิน', source: 'คลังพัสดุ', date: '1 ม.ค. 68', no: '10', exp: '', img: '' },
      ],
      'เวชภัณฑ์และสารน้ำฉุกเฉิน (IV & Drugs)': [
        { name: '0.9% NSS 500 cc', code: 'AMB-11', qty: '2 ขวด', spec: 'สารละลายน้ำเกลือนอร์มัลซาไลน์', source: 'คลังยา', date: '1 ม.ค. 68', no: '11', exp: getSampleExpDate(150), img: '' },
        { name: 'IV Set / Extension tube', code: 'AMB-12', qty: 'อย่างละ 2 ชุด', spec: 'ชุดให้สารน้ำและสายต่อเพิ่มความยาว', source: 'คลังยา', date: '1 ม.ค. 68', no: '12', exp: getSampleExpDate(120), img: '' },
        { name: 'IV Catheter No. 18, 20, 22', code: 'AMB-13', qty: 'อย่างละ 2 เส้น', spec: 'เข็มเปิดเส้นหลอดเลือดดำ', source: 'คลังยา', date: '1 ม.ค. 68', no: '13', exp: getSampleExpDate(90), img: '' },
        { name: 'Emergency Drug Box (กล่องยาฉุกเฉินแอมบูแลนซ์)', code: 'AMB-14', qty: '1 กล่อง', spec: 'ยาฉุกเฉินประกอบด้วย Adrenaline, Atropine, Cordarone', source: 'คลังยา', date: '1 ม.ค. 68', no: '14', exp: getSampleExpDate(60), img: '' },
      ],
    },
  },
  bag: buildStandard22BagListConfig(),
  cart: buildStandard44CrashCartListConfig(),
};

export const GAS_SCRIPT_V5 = `/* ============================================================
   ระบบตรวจเช็กอุปกรณ์วิสัญญี — Google Apps Script (V5)
   คุณสมบัติ:
   1. เพิ่ม เมนู Quick Jump บนหน้า Google Sheets สำหรับวาร์ปไปแท็บต่างๆ
   2. บันทึกข้อมูลแยกแท็บตามรอบวันครบทั้ง 4 หมวด (ครุภัณฑ์, กระเป๋า, รถ, ยา)
   3. สร้างฟอร์มพิมพ์ A4 ทางการ 14 คอลัมน์ และบันทึก Audit Log อัตโนมัติ
   ============================================================ */

var WORKBOOK_MODE = 'SEPARATE_SHEETS';

var CFG = {
  font: 'Sarabun',
  bodySize: 11,
  rowHeight: 56,
  minRows: 10,
  colWidths: [40, 110, 95, 110, 160, 85, 70, 48, 42, 80, 110, 50, 50, 50]
};
var NCOL = 14;
var HR = 7;
var SHEET_AUDIT = 'Audit Log';
var AUDIT_HEAD = ['เวลาบันทึก (Timestamp)', 'บัญชีผู้ใช้ (Username)', 'ชื่อ-นามสกุล', 'การกระทำ (Action)', 'รายละเอียด / ไอเทมที่แก้ไข', 'สถานที่ / ห้อง'];

// ----------------- 1. เมนู Quick Jump & เมนูระบบบน Google Sheets -----------------
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    
    // เมนูหลัก
    var mainMenu = ui.createMenu('🏥 ระบบงานวิสัญญี');
    mainMenu.addItem('🖨️ ตั้งค่าพิมพ์ฟอร์ม A4 แนวนอน (Page Setup)', 'setupActiveSheetA4Landscape');
    mainMenu.addSeparator();

    // เมนูย่อย Quick Jump วาร์ปไปยังแท็บต่างๆ ด่วน
    var jumpMenu = ui.createMenu('🚀 Quick Jump (ไปยังชีตด่วน)');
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

// ฟังก์ชัน Quick Jump วาร์ปไปยังแท็บล่าสุดของแต่ละหมวด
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
  
  // ค้นหาชีตที่ชื่อขึ้นต้นด้วย keyword ล่าสุด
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

function setupActiveSheetA4Landscape() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getActiveSheet();
  if (!sh) return;
  try {
    sh.setPageSetUp(SpreadsheetApp.PageSize.A4, SpreadsheetApp.Orientation.LANDSCAPE);
    try { sh.setHideGridlines(false); } catch(ge) {}
    ss.toast('ตั้งค่าชีตเป็นฟอร์มพิมพ์ A4 แนวนอนเรียบร้อยแล้ว (กด Ctrl + P ได้ทันที)', 'สำเร็จ', 3);
  } catch(e) {
    SpreadsheetApp.getUi().alert('การตั้งค่าหน้ากระดาษ: ' + e.message);
  }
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

    // รับบันทึกข้อมูลจากหน้าเว็บ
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
      .setFontFamily(CFG.font).setFontWeight('bold').setBackground('#f1f5f9');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 160);
    sh.setColumnWidth(2, 120);
    sh.setColumnWidth(3, 140);
    sh.setColumnWidth(4, 150);
    sh.setColumnWidth(5, 260);
    sh.setColumnWidth(6, 140);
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
  return ok_({ logged: true });
}

function doLog_(ss, d) {
  var rows = d.rows || [];
  var typeKey = String(d.type || '').toLowerCase();
  
  if (typeKey === 'drug' || typeKey === 'ยา' || typeKey === 'คลังยา') {
    writeDrugReport_(ss, d);
  } else if (typeKey === 'bag' || typeKey === 'กระเป๋า' || typeKey === 'cart' || typeKey === 'รถ' || typeKey === 'รถฉุกเฉิน') {
    writeEmergencyReport_(ss, d);
  } else {
    // บันทึก ครุภัณฑ์ (equipment), eq, หรือหมวดอื่นใด
    writeReport_(ss, d);
  }
  return ok_({ count: rows.length, type: typeKey });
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
    return 'กระเป๋า_EMER_' + dateCode;
  } else if (typeKey === 'cart' || typeKey === 'รถ' || typeKey === 'รถฉุกเฉิน') {
    return 'รถ_EMER_' + dateCode;
  } else if (typeKey === 'drug' || typeKey === 'ยา' || typeKey === 'คลังยา') {
    var catSub = d.category === 'quarterly' ? '3เดือน' : d.category === 'adhoc' ? 'ครั้งคราว' : 'เดือน';
    return 'คลังยา_' + catSub + '_' + dateCode;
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

function getOrUpsertSheet_(ss, baseName, reportKey) {
  if (reportKey) {
    try {
      var props = PropertiesService.getDocumentProperties();
      var mappedName = props.getProperty('RK_' + reportKey);
      if (mappedName) {
        var existingMapped = ss.getSheetByName(mappedName);
        if (existingMapped) {
          existingMapped.clear();
          return existingMapped;
        }
      }
    } catch (e) {}
    var existingByBase = ss.getSheetByName(baseName);
    if (existingByBase) {
      existingByBase.clear();
      try {
        PropertiesService.getDocumentProperties().setProperty('RK_' + reportKey, existingByBase.getName());
      } catch (e) {}
      return existingByBase;
    }
  }
  var created = getUniqueSheet_(ss, baseName);
  if (reportKey) {
    try {
      PropertiesService.getDocumentProperties().setProperty('RK_' + reportKey, created.getName());
    } catch (e) {}
  }
  return created;
}

// ----------------- 3. เขียนชีตรายงานตาราง A4 -----------------
function writeReport_(ss, data) {
  var baseSheetName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseSheetName, data.reportKey);

  if (sheet.getMaxColumns() < NCOL) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), NCOL - sheet.getMaxColumns());
  }

  try {
    sheet.setPageSetUp(SpreadsheetApp.PageSize.A4, SpreadsheetApp.Orientation.LANDSCAPE);
  } catch (pe) {}

  var maxRows = sheet.getMaxRows();
  sheet.setRowHeights(1, maxRows, 22);
  sheet.getRange(1, 1, maxRows, sheet.getMaxColumns())
       .setFontFamily(CFG.font).setFontSize(CFG.bodySize).setVerticalAlignment('middle');

  for (var c = 0; c < NCOL; c++) sheet.setColumnWidth(c + 1, CFG.colWidths[c]);

  var clinic = data.title || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
  var dateTh = thaiDate_(data.date);
  var who = data.who || '';
  var dots = new Array(35).join('.');

  var reportTitle = 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์';
  var typeStr = String(data.type || '').toLowerCase();
  if (typeStr.indexOf('bag') > -1 || typeStr.indexOf('กระเป๋า') > -1) {
    reportTitle = 'ตรวจสอบความพร้อม กระเป๋า Emergency';
  } else if (typeStr.indexOf('cart') > -1 || typeStr.indexOf('รถ') > -1) {
    reportTitle = 'ตรวจสอบความพร้อม รถ Emergency';
  }

  cell_(sheet, 'E1:J1', reportTitle, 15, true, 'center');
  sheet.setRowHeight(1, 26);
  cell_(sheet, 'E2:J2', 'ณ วันที่ ' + dateTh, 12, false, 'center');
  sheet.setRowHeight(2, 22);

  cell_(sheet, 'A3:E3', clinic, 11, false, 'left');
  cell_(sheet, 'I3:N3', 'วัน, เดือน, ปี ที่สำรวจ ' + (dateTh || dots), 11, false, 'right');
  cell_(sheet, 'I4:N4', 'กรรมการผู้ตรวจ ' + (who || dots), 11, false, 'right');

  var heads = [
    'ลำดับที่', 'หมายเลขพัสดุ', 'รหัสสินทรัพย์\\nSAP', 'รายการ',
    'มาตรฐานและ\\nคุณลักษณะเฉพาะ', 'แหล่งเงินที่มา\\n(ประเภท\\nเงินงบประมาณ)',
    'ว/ด/ป\\nที่ได้มา', 'จำนวน\\nตามบัญชี', 'อัตราภาษี\\n(%)', 'ราคา\\n(รวมภาษี)',
    'สถานที่ตั้ง\\nตึก / ชั้น / ห้อง'
  ];
  for (var i = 0; i < heads.length; i++) {
    var h = sheet.getRange(HR, i + 1, 3, 1);
    h.merge();
    h.setValue(heads[i]);
  }
  sheet.getRange(HR, 12, 1, 3).merge().setValue('ผลการตรวจสอบพัสดุ');
  sheet.getRange(HR + 1, 12, 1, 2).merge().setValue('พบรายการ');
  sheet.getRange(HR + 1, 14, 2, 1).merge().setValue('ไม่พบรายการ');
  sheet.getRange(HR + 2, 12).setValue('ใช้งานได้');
  sheet.getRange(HR + 2, 13).setValue('ใช้งาน\\nไม่ได้');

  sheet.getRange(HR, 1, 3, NCOL)
       .setHorizontalAlignment('center').setVerticalAlignment('middle')
       .setWrap(true).setFontWeight('bold').setFontSize(11).setBackground('#f1f5f9');

  var rows = data.rows || [];
  var total = Math.max(rows.length, CFG.minRows);
  var startNo = parseInt(data.startNo, 10) || 1;
  var tax = (data.tax !== undefined && data.tax !== '') ? String(data.tax) : '7';
  var out = [];

  for (var n = 0; n < total; n++) {
    var r = rows[n];
    if (!r) {
      out.push(['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      continue;
    }
    var res = String(r.res || r.status || '');
    var ok = '', bad = '', miss = '';
    if (res.indexOf('ไม่พบ') > -1) miss = '✓';
    else if (res.indexOf('ไม่ได้') > -1 || res.indexOf('ชำรุด') > -1) bad = '✓';
    else ok = '✓';

    var loc = r.location || '';
    if (r.note) loc += (loc ? '\\n' : '') + '(' + r.note + ')';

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
      r.price || '-',
      loc || '-',
      ok, bad, miss
    ]);
  }

  var ds = HR + 3;
  var body = sheet.getRange(ds, 1, total, NCOL);
  body.setNumberFormat('@');
  body.setValues(out);
  body.setWrap(true).setVerticalAlignment('top').setFontSize(CFG.bodySize).setHorizontalAlignment('center');
  sheet.getRange(ds, 12, total, 3).setVerticalAlignment('middle').setFontSize(13);

  sheet.getRange(HR, 1, 3 + total, NCOL)
       .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  var signRow = ds + total + 2;
  if (sheet.getMaxRows() < signRow + 3) {
    sheet.insertRowsAfter(sheet.getMaxRows(), 4);
  }
  sheet.getRange(signRow, 2, 1, 6).merge().setValue('ลงชื่อ .................................................... ผู้ตรวจสอบ');
  sheet.getRange(signRow + 1, 2, 1, 6).merge().setValue('(' + (who || '....................................................') + ')');
  sheet.getRange(signRow, 8, 1, 7).merge().setValue('ลงชื่อ .................................................... หัวหน้างาน');
  sheet.getRange(signRow + 1, 8, 1, 7).merge().setValue('(....................................................)');
  sheet.getRange(signRow, 1, 2, NCOL)
       .setFontFamily(CFG.font).setFontSize(10.5)
       .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(false);
  return sheet;
}

function writeEmergencyReport_(ss, data) {
  var isCart = String(data.type || '').toLowerCase().indexOf('cart') > -1 || String(data.type || '').indexOf('รถ') > -1;
  var baseName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseName, data.reportKey);
  var nCols = 8;
  if (sheet.getMaxColumns() < nCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), nCols - sheet.getMaxColumns());
  }

  try {
    sheet.setPageSetUp(SpreadsheetApp.PageSize.A4, SpreadsheetApp.Orientation.LANDSCAPE);
  } catch (pe) {}
  try { sheet.setHideGridlines(false); } catch(ge) {}

  var colWidths = [280, 60, 75, 75, 75, 75, 75, 100];
  for (var c = 0; c < nCols; c++) sheet.setColumnWidth(c + 1, colWidths[c]);

  var clinic = data.title || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
  var dateTh = thaiDate_(data.date);
  var who = data.who || '';
  var activeWk = parseInt(data.week, 10) || 1;

  var mainTitle = isCart
    ? 'ตารางตรวจเช็ครถ Emergency ประจำเดือน ' + (data.monthYear || ('ณ วันที่ ' + dateTh)) + '  หน่วยงาน: ' + clinic
    : 'ตารางตรวจเช็คกระเป๋ายา Emergency ประจำเดือน ' + (data.monthYear || ('ณ วันที่ ' + dateTh));

  cell_(sheet, 'A1:H1', mainTitle, 14, true, 'center');
  sheet.setRowHeight(1, 28);

  var subMeta = clinic + '  |  วัน, เดือน, ปี ที่สำรวจ: ' + (dateTh || '-') + '  |  ผู้ตรวจสอบ: ' + (who || '-');
  cell_(sheet, 'A2:H2', subMeta, 10, false, 'center');
  sheet.setRowHeight(2, 20);

  // Table header: 2 rows (Row 4 & Row 5)
  sheet.getRange(4, 1, 2, 1).merge().setValue('รายการ');
  sheet.getRange(4, 2, 2, 1).merge().setValue('จำนวน');
  for (var w = 1; w <= 5; w++) {
    sheet.getRange(4, 2 + w).setValue('สัปดาห์ที่ ' + w);
    var dateLabel = (data.weekDates && data.weekDates[w]) ? data.weekDates[w] : (activeWk === w ? (dateTh ? dateTh.split(' ')[0] + '/' + (dateTh.split(' ')[1]||'').substring(0,3) : '-') : '-');
    sheet.getRange(5, 2 + w).setValue('ว/ด/ป: ' + dateLabel);
  }
  sheet.getRange(4, 8, 2, 1).merge().setValue('วันหมดอายุ (EXP)');

  sheet.getRange(4, 1, 2, nCols)
       .setHorizontalAlignment('center').setVerticalAlignment('middle')
       .setWrap(true).setFontWeight('bold').setFontSize(10.5).setBackground('#f1f5f9');
  sheet.setRowHeight(4, 24);
  sheet.setRowHeight(5, 22);

  var rows = data.rows || [];
  var total = Math.max(rows.length, 10);
  var out = [];

  for (var n = 0; n < total; n++) {
    var r = rows[n];
    if (!r) {
      out.push(['', '', '', '', '', '', '', '']);
      continue;
    }
    var weekVals = r.weekVals || {};
    var w1 = weekVals[1] !== undefined ? weekVals[1] : (activeWk === 1 ? (r.val || (r.res && r.res.indexOf('ใช้งานได้') > -1 ? '✓' : '-')) : '-');
    var w2 = weekVals[2] !== undefined ? weekVals[2] : (activeWk === 2 ? (r.val || (r.res && r.res.indexOf('ใช้งานได้') > -1 ? '✓' : '-')) : '-');
    var w3 = weekVals[3] !== undefined ? weekVals[3] : (activeWk === 3 ? (r.val || (r.res && r.res.indexOf('ใช้งานได้') > -1 ? '✓' : '-')) : '-');
    var w4 = weekVals[4] !== undefined ? weekVals[4] : (activeWk === 4 ? (r.val || (r.res && r.res.indexOf('ใช้งานได้') > -1 ? '✓' : '-')) : '-');
    var w5 = weekVals[5] !== undefined ? weekVals[5] : (activeWk === 5 ? (r.val || (r.res && r.res.indexOf('ใช้งานได้') > -1 ? '✓' : '-')) : '-');

    out.push([
      r.name || '-',
      r.qty || '1',
      w1, w2, w3, w4, w5,
      r.exp || '-'
    ]);
  }

  var startRow = 6;
  var body = sheet.getRange(startRow, 1, total, nCols);
  body.setNumberFormat('@');
  body.setValues(out);
  body.setFontFamily(CFG.font).setFontSize(10).setVerticalAlignment('middle');
  sheet.getRange(startRow, 1, total, 1).setHorizontalAlignment('left');
  sheet.getRange(startRow, 2, total, nCols - 1).setHorizontalAlignment('center');
  sheet.setRowHeights(startRow, total, 24);

  sheet.getRange(4, 1, 2 + total, nCols)
       .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);

  return sheet;
}

function writeDrugReport_(ss, data) {
  var baseName = computeSheetName_(data);
  var sheet = getOrUpsertSheet_(ss, baseName, data.reportKey);
  var drugCols = 10;

  if (sheet.getMaxColumns() < drugCols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), drugCols - sheet.getMaxColumns());
  }

  var widths = [45, 195, 65, 85, 75, 60, 75, 80, 95, 150];
  for (var c = 0; c < drugCols; c++) sheet.setColumnWidth(c + 1, widths[c]);

  cell_(sheet, 'A1:J1', 'แบบฟอร์มเบิกจ่าย ยาและสารน้ำ', 14, true, 'center');
  var subMeta = 'คลินิกงานบริการผู้ป่วยในวิสัญญี  |  ณ วันที่ ' + thaiDate_(data.date) + '  |  ผู้ตรวจสอบ: ' + (data.who || 'ผู้ดูแลระบบ');
  cell_(sheet, 'A2:J2', subMeta, 10, false, 'center');

  var drugHeads = ['ลำดับ', 'ชนิดยา / สารน้ำ', 'คงเหลือ', 'วันที่รับ', 'จำนวนที่รับ', 'รวม', 'ยอดต่ำสุด', 'เบิกครั้งละ', 'วันหมดอายุ (Exp)', 'หมายเหตุ'];
  for (var i = 0; i < drugHeads.length; i++) sheet.getRange(4, i + 1).setValue(drugHeads[i]);
  sheet.getRange(4, 1, 1, drugCols).setHorizontalAlignment('center').setFontWeight('bold').setBackground('#f1f5f9');

  var rows = data.rows || [];
  var total = Math.max(rows.length, 10);
  var out = [];
  for (var n = 0; n < total; n++) {
    var r = rows[n];
    if (!r) { out.push(['', '', '', '', '', '', '', '', '', '']); continue; }
    out.push([
      n + 1, r.name || '', r.remaining || '0', r.receivedDate || '-', r.receivedQty || '0',
      (Number(r.remaining || 0) + Number(r.receivedQty || 0)), r.minStock || '0', r.batchRequest || '-', r.expDate || '-', r.note || '-'
    ]);
  }

  var bodyRange = sheet.getRange(5, 1, total, drugCols);
  bodyRange.setValues(out).setFontFamily(CFG.font).setFontSize(10.5).setVerticalAlignment('middle');

  sheet.getRange(4, 1, total + 1, drugCols).setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
  return sheet;
}

function cell_(sheet, a1, text, size, bold, align) {
  var r = sheet.getRange(a1);
  if (a1.indexOf(':') > -1) r.merge();
  r.setValue(text).setFontSize(size).setFontWeight(bold ? 'bold' : 'normal').setHorizontalAlignment(align).setVerticalAlignment('middle');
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
