import express from 'express';
import { FunctionCallingConfigMode, MediaResolution, ThinkingLevel, Type } from '@google/genai';
import {
  createServerGeminiClient,
  getServerGeminiKey,
  normalizeServerExpDateToIso,
  withAbortTimeout,
  withChildAbortTimeout,
} from '../lib/firebaseServer.ts';

interface CompactInventoryEntry {
  id: string;
  name: string;
  quantity: number | string;
  minQuantity: number | string;
  expiryDate: string;
  location: string;
}

export interface ChatAttachmentPayload {
  index?: number;
  base64?: string;
  data?: string;
  mimeType?: string;
  fileName?: string;
}

export interface CompactEquipmentEntry {
  id: string;
  no: string;
  code: string;
  sap: string;
  name: string;
  location: string;
  roomId: string;
}

export function extractEquipmentCatalog(rawContext: any): CompactEquipmentEntry[] {
  if (!rawContext || typeof rawContext !== 'object') return [];
  const rawEq = rawContext.equipment;
  if (!rawEq) return [];

  const list: CompactEquipmentEntry[] = [];
  const seenIds = new Set<string>();

  const pushItem = (eq: any, fallbackRoomId = '', fallbackSeq = 1) => {
    if (!eq || typeof eq !== 'object') return;
    const name = String(eq.name || '').trim();
    if (!name) return;
    const id = String(eq.id || `${fallbackRoomId || 'eq'}_${fallbackSeq}`);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const code = String(eq.code || '').trim();
    const sap = String(eq.sap || '').trim();
    const location = String(eq.location || (fallbackRoomId ? fallbackRoomId.toUpperCase() : '')).trim();
    const roomId = String(eq.roomId || fallbackRoomId || '').trim();
    const entry: any = {
      id,
      no: String(eq.no ?? eq.orderNumber ?? fallbackSeq),
      name,
    };
    if (eq.orderNumber) entry.orderNumber = String(eq.orderNumber);
    if (code) entry.code = code;
    if (sap) entry.sap = sap;
    if (location) entry.location = location;
    if (roomId) entry.roomId = roomId;
    list.push(entry);
  };

  if (Array.isArray(rawContext.equipmentSummary)) {
    rawContext.equipmentSummary.forEach((eq: any, idx: number) => {
      pushItem(eq, String(eq?.room || eq?.roomId || ''), idx + 1);
    });
  }

  if (Array.isArray(rawEq)) {
    rawEq.forEach((eq, idx) => pushItem(eq, String(eq?.roomId || ''), idx + 1));
  } else if (typeof rawEq === 'object') {
    let seq = 1;
    Object.entries(rawEq).forEach(([roomId, items]) => {
      if (Array.isArray(items)) {
        items.forEach((eq) => {
          pushItem(eq, roomId, seq);
          seq++;
        });
      }
    });
  }

  return list.slice(0, 300);
}

export function extractDrugsCatalog(rawContext: any) {
  if (!rawContext || typeof rawContext !== 'object' || !Array.isArray(rawContext.drugs)) return [];
  return rawContext.drugs
    .filter((d: any) => d && typeof d === 'object' && String(d.name || '').trim())
    .map((d: any) => {
      const spec = String(d.spec || '').trim();
      const note = String(d.note || '').trim().slice(0, 45);
      const loc = String(d.location || '').trim();
      const entry: Record<string, any> = {
        name: String(d.name || '').trim(),
        rem: d.remaining ?? d.totalQty ?? d.quantity ?? 0,
        min: d.minStock ?? d.minQuantity ?? 0,
        unit: String(d.unit || 'ชิ้น'),
        exp: String(d.expDate || d.expiryDate || d.exp || '-'),
      };
      if (loc && loc !== 'คลังยาวิสัญญี') entry.loc = loc;
      if (spec) entry.spec = spec;
      if (note) entry.note = note;
      return entry;
    });
}

export function extractEmergencyCatalog(rawContext: any, key: 'bags' | 'carts' | 'ambulances') {
  if (!rawContext || typeof rawContext !== 'object' || !Array.isArray(rawContext[key])) return [];
  const defaultLoc =
    key === 'bags' ? 'กระเป๋าฉุกเฉิน' : key === 'ambulances' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
  return rawContext[key]
    .filter((it: any) => it && typeof it === 'object' && String(it.name || '').trim())
    .map((it: any) => {
      const spec = String(it.spec || '').trim();
      const note = String(it.note || '').trim().slice(0, 45);
      const loc = String(it.location || '').trim();
      const status = String(it.status || '').trim();
      const entry: Record<string, any> = {
        name: String(it.name || '').trim(),
        qty: it.qty ?? it.quantity ?? '1',
        exp: String(it.exp || it.expiryDate || '-'),
      };
      if (it.no) entry.no = String(it.no);
      if (it.groupName) entry.grp = String(it.groupName);
      if (Array.isArray(it.subItems) && it.subItems.length > 0) entry.subItems = it.subItems;
      if (Array.isArray(it.subExps) && it.subExps.length > 0) entry.subExps = it.subExps;
      if (loc && loc !== defaultLoc) entry.loc = loc;
      if (status && status !== 'รอตรวจ') entry.st = status;
      if (spec) entry.spec = spec;
      if (note) entry.note = note;
      return entry;
    });
}

/**
 * Compresses raw inventory / context payloads so only compact essential fields
 * (id, name, quantity, minQuantity, expiryDate, location) are injected into the prompt.
 */
export function compactInventoryForPrompt(rawContext: any): Record<string, any> {
  if (!rawContext || typeof rawContext !== 'object') {
    return { status: 'ไม่มีข้อมูลสรุปสด' };
  }

  const pickCompactEntry = (item: any, fallbackLocation = ''): CompactInventoryEntry | null => {
    if (!item || typeof item !== 'object') return null;
    const name = String(item.name || item.itemName || '').trim();
    if (!name) return null;
    return {
      id: String(item.id || item.itemId || ''),
      name,
      quantity: item.quantity ?? item.remaining ?? item.totalQty ?? item.qty ?? '-',
      minQuantity: item.minQuantity ?? item.minStock ?? '-',
      expiryDate: String(item.expiryDate || item.expDate || item.exp || '-'),
      location: String(item.location || item.locationLabel || fallbackLocation || '-'),
    };
  };

  const compact: Record<string, any> = {};
  if (rawContext.currentView) compact.currentView = rawContext.currentView;
  if (rawContext.totalDrugs !== undefined) compact.totalDrugs = rawContext.totalDrugs;
  if (rawContext.totalEquipment !== undefined) compact.totalEquipment = rawContext.totalEquipment;
  if (rawContext.bagCheckedRatio) compact.bagCheckedRatio = rawContext.bagCheckedRatio;
  if (rawContext.cartCheckedRatio) compact.cartCheckedRatio = rawContext.cartCheckedRatio;
  if (rawContext.ambulanceCheckedRatio) compact.ambulanceCheckedRatio = rawContext.ambulanceCheckedRatio;
  if (rawContext.grandTotal !== undefined) compact.grandTotal = rawContext.grandTotal;
  if (rawContext.grandDefective !== undefined) compact.grandDefective = rawContext.grandDefective;
  if (rawContext.summaryText) compact.summaryText = String(rawContext.summaryText).slice(0, 1000);

  const inventoryList: CompactInventoryEntry[] = [];

  if (Array.isArray(rawContext.inventory)) {
    rawContext.inventory.slice(0, 60).forEach((it: any) => {
      const entry = pickCompactEntry(it);
      if (entry) inventoryList.push(entry);
    });
  }
  if (Array.isArray(rawContext.drugs)) {
    rawContext.drugs.slice(0, 40).forEach((d: any) => {
      const entry = pickCompactEntry(d, 'คลังยา');
      if (entry) inventoryList.push(entry);
    });
  }
  if (Array.isArray(rawContext.expiringSoonOrExpired)) {
    rawContext.expiringSoonOrExpired.slice(0, 15).forEach((d: any) => {
      const entry = pickCompactEntry(d, 'ใกล้หมดอายุ');
      if (entry) inventoryList.push(entry);
    });
  }
  if (Array.isArray(rawContext.lowStock)) {
    rawContext.lowStock.slice(0, 15).forEach((d: any) => {
      const entry = pickCompactEntry(d, 'สต็อกต่ำ');
      if (entry) inventoryList.push(entry);
    });
  }
  if (Array.isArray(rawContext.damagedEquipment)) {
    rawContext.damagedEquipment.slice(0, 15).forEach((eq: any) => {
      const entry = pickCompactEntry(eq, eq.location || 'ชำรุด');
      if (entry) inventoryList.push(entry);
    });
  }

  if (inventoryList.length > 0) {
    const seen = new Set<string>();
    compact.inventory = inventoryList.filter((item) => {
      const key = `${item.id}|${item.name}|${item.location}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 60);
  }

  return compact;
}

function stripMarkdownFences(rawText: string): string {
  return rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/g, '')
    .trim();
}

function extractCleanAttachmentPart(
  attachment?: ChatAttachmentPayload | null,
  fallbackIndex = 0
): {
  index: number;
  inlineData: { data: string; mimeType: string };
  fileName?: string;
} | null {
  if (!attachment || typeof attachment !== 'object') return null;
  const rawBase64 = String(attachment.base64 || attachment.data || '').trim();
  if (!rawBase64) return null;

  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,/i);
  const resolvedMimeType = (
    attachment.mimeType ||
    dataUrlMatch?.[1] ||
    'image/jpeg'
  ).trim();
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '').trim();
  if (!cleanBase64) return null;

  return {
    index: typeof attachment.index === 'number' && !Number.isNaN(attachment.index) ? attachment.index : fallbackIndex,
    inlineData: {
      data: cleanBase64,
      mimeType: resolvedMimeType,
    },
    fileName: attachment.fileName,
  };
}

function isClinicalWebQuery(msg: string): boolean {
  const q = (msg || '').toLowerCase();
  return /(แนวทาง|guideline|acls|pals|dose|mg\/kg|ขนาดยา|คำนวณ|เจือจาง|ผสมยา|ข้อห้าม|ปฏิกิริยา|ค้นหาข้อมูล|งานวิจัย|ล่าสุด|google)/i.test(q);
}

function isExpiryUpdateCommand(msg: string): boolean {
  const q = (msg || '').toLowerCase().trim();
  if (!q) return false;
  const hasExpiryKeyword = /(วันหมดอายุ|หมดอายุ|\bexp\b|exp\s*[:=])/i.test(q);
  const hasMutateVerb =
    /(แก้|แก้ไข|เปลี่ยน|อัปเดต|อัพเดท|ปรับ|ตั้ง|บันทึก|เลื่อน|ต่อ|ลงวัน|ใส่|update|edit|change|set|modify)/i.test(q) ||
    /(?:เป็น|to|=|\bexp\b)\s*(?:\d{1,4}[-/.]\d{1,2}|\d{4})/i.test(q);
  const isReadOnlyQuestion =
    /^(?:เช็ก|เช็ค|ตรวจสอบ|ดู|สรุป|มี.*ไหม|อะไรบ้าง|เหลือเท่า|ตัวไหน)/i.test(q) &&
    !/(แก้|แก้ไข|เปลี่ยน|อัปเดต|อัพเดท|ปรับ|ตั้ง|เลื่อน|ต่อ|update|edit|change|set|modify)/i.test(q);
  return hasExpiryKeyword && hasMutateVerb && !isReadOnlyQuestion;
}

function isMemorySaveCommand(msg: string): boolean {
  const q = (msg || '').toLowerCase().trim();
  if (!q) return false;
  return /(จำไว้|จำด้วย|จดจำ|ช่วยจำ|จำคำ|จำว่า|บันทึกคำศัพท์|เพิ่มคำศัพท์|ตั้งชื่อเล่น|ถ้าพูดว่า|ต่อไปนี้ถ้า.*(?:พูด|พิมพ์|เรียก).*หมายถึง)/i.test(q);
}

function isLikelyActionCommand(msg: string): boolean {
  const q = (msg || '').toLowerCase();
  if (isExpiryUpdateCommand(q) || isMemorySaveCommand(q)) return true;
  return /(ล้าง|เคลียร์|ลบ|สั่งลบ|เอา.*ออก|เอาออก|รีเซ็ต|reset|clear|delete|remove|wipe|empty|เริ่มใหม่|ไปหน้า|เปิดหน้า|เปิดคลัง|เปลี่ยนหน้า|เทียบใบ|ตรวจกระดาษ|สรุปส่งเวร|shift\s*handover|อัปเดต|อัพเดท|แก้ไข|แก้จำนวน|แก้ชื่อ|แก้\s*exp|ปรับสถานะ|แจ้งชำรุด|ชำรุด|ซ่อม|สร้างใบเบิก|ขอเบิก|เบิกเพิ่ม|เติมสต็อก|restock|นำทาง|navigate|เพิ่มรายการ|เพิ่ม|บันทึกข้อมูล|เช็กครบ|ติ๊กครบ|ติ๊กผ่าน|ติ๊กปกติ|ตรวจผ่าน|สัปดาห์ที่|สัปดาห์|\bw[1-5]\b|ย้าย|เปลี่ยนห้อง|ส่งออก|รายงาน|pdf|sheet|excel|รถพยาบาล|ambulance|ของซ้ำ|ตัวซ้ำ|ของหมดอายุ|ขาดรูป|ยังไม่มีรูป|สลับวอร์ด|เปลี่ยนวอร์ด|ย้ายวอร์ด|ธีม|dark|light|โหมดมืด|โหมดสว่าง|กู้คืน|ถังขยะ|trash|restore|สำรองข้อมูล|snapshot|admin|หลังบ้าน|ใส่รูป|แปะรูป|แนบรูป|ตัวพวกนั้น|รายการพวกนั้น|ตัวเมื่อกี้|รายการเมื่อกี้)/i.test(q);
}

const textChatResponseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'คำตอบภาษาไทยที่สุภาพ น่ารัก กระชับ และเป็นประโยชน์ต่อพยาบาลวิสัญญี (ใช้ ✨🌸 ตามความเหมาะสม)',
    },
    choices: {
      type: Type.ARRAY,
      description: 'ตัวเลือกคำสั่งด่วนต่อเนื่อง 2-3 ข้อสำหรับแสดงเป็นปุ่มลัดในแชต',
      items: { type: Type.STRING },
    },
  },
  required: ['reply', 'choices'],
};

const chatResponseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'คำตอบภาษาไทยที่สุภาพ น่ารัก กระชับ และเป็นประโยชน์ต่อพยาบาลวิสัญญี (ใช้ ✨🌸 ตามความเหมาะสม)',
    },
    choices: {
      type: Type.ARRAY,
      description: 'ตัวเลือกคำสั่งด่วนต่อเนื่อง 2-3 ข้อสำหรับแสดงเป็นปุ่มลัดในแชต',
      items: { type: Type.STRING },
    },
    action: {
      type: Type.OBJECT,
      description: 'Action อัตโนมัติ (ใส่เมื่อผู้ใช้สั่งดำเนินการเช่น MATCH_EQUIPMENT_PHOTOS, ATTACH_EQUIPMENT_PHOTOS, ATTACH_ITEM_PHOTOS, BULK_IMPORT_EQUIPMENT, DIRECT_CATEGORY_IMPORT หรือ AUTO_FILL_CHECKS)',
      properties: {
        type: {
          type: Type.STRING,
          description: 'ชื่อ Action ได้แก่ MATCH_EQUIPMENT_PHOTOS, ATTACH_EQUIPMENT_PHOTOS, ATTACH_ITEM_PHOTOS, BULK_IMPORT_EQUIPMENT, DIRECT_CATEGORY_IMPORT หรือ AUTO_FILL_CHECKS',
        },
        directSave: {
          type: Type.BOOLEAN,
          description: 'true หากผู้ใช้สั่งให้บันทึกรายการจากภาพลงหมวดหมู่เป้าหมายในระบบทันที',
        },
        mappings: {
          type: Type.ARRAY,
          description: 'รายการจับคู่รูปภาพ (ตาม index 0, 1, 2...) กับรายการครุภัณฑ์/ยา/อุปกรณ์ในระบบ',
          items: {
            type: Type.OBJECT,
            properties: {
              imageIndex: { type: Type.INTEGER, description: 'ลำดับ index ของภาพ (0, 1, 2...)' },
              equipmentId: { type: Type.STRING, description: 'ค่า id ของรายการ (หรือ "" หากไม่พบ)' },
              orderNumber: { type: Type.STRING, description: 'หมายเลขลำดับที่อ่านได้จากภาพ (เช่น "35", "12")' },
              detectedNumber: { type: Type.STRING, description: 'ตัวเลขหรือรหัสที่อ่านได้จากภาพ' },
              equipmentName: { type: Type.STRING, description: 'ชื่อรายการที่จับคู่ได้ (หรือ "" หากไม่พบ)' },
              itemName: { type: Type.STRING, description: 'ชื่ออุปกรณ์/ยาที่ผู้ใช้ระบุให้ใส่รูป (เช่น "Ambu bag", "Adrenaline")' },
              category: { type: Type.STRING, description: 'หมวดหมู่เป้าหมาย: equipment, drug, bag, cart, ambulance' },
              roomId: { type: Type.STRING, description: 'รหัสห้อง OR กรณีเป็นครุภัณฑ์ เช่น or1, or2, pacu' },
              unmatched: { type: Type.BOOLEAN, description: 'true หากอ่านตัวเลขไม่ชัดหรือไม่พบในระบบ' },
              reason: { type: Type.STRING, description: 'เหตุผลกรณี unmatched' },
            },
            required: ['imageIndex'],
          },
        },
        equipmentItems: {
          type: Type.ARRAY,
          description: 'รายการครุภัณฑ์ทั้งหมดที่สกัดได้จากรูปตารางทะเบียนครุภัณฑ์ (ใช้สำหรับ BULK_IMPORT_EQUIPMENT) ต้องตรวจทิศทางหัวตารางและไล่อ่านทีละบรรทัดตามแนวนอน (Row-by-Row) ครบทุกแถวห้ามข้ามแถวที่มีรอยขีดฆ่า กากบาท X หรือชื่อซ้ำกันเด็ดขาด',
          items: {
            type: Type.OBJECT,
            properties: {
              seq: { type: Type.STRING, description: 'ลำดับที่ (ตัวเลขคอลัมน์ซ้ายสุดของตาราง เช่น "1", "32", "91")' },
              asset_number: { type: Type.STRING, description: 'หมายเลขพัสดุ (คอลัมน์ที่ 2 เช่น "6515-001-0001รพ.07-2/40(1.6)(5.6)" รวมรหัส HANA ต่อท้ายถ้ามี — ห้ามนำรหัส SAP 12 หลักมาใส่ในช่องนี้)' },
              sap_code: { type: Type.STRING, description: 'รหัสสินทรัพย์ SAP (คอลัมน์ที่ 3 ตัวเลข 12 หลัก เช่น "332280003503" ถ้าช่องนี้ว่างให้ใส่ "")' },
              name: { type: Type.STRING, description: 'รายการ (คอลัมน์ที่ 4 ชื่อครุภัณฑ์พิมพ์ตัวบรรจงเท่านั้น ห้ามนำลายมือปากกามาปนกับชื่อรายการหลัก)' },
              brand_model: { type: Type.STRING, description: 'มาตรฐานและคุณลักษณะเฉพาะ (คอลัมน์ที่ 5 ยี่ห้อ, รุ่น, S/N)' },
              source_budget: { type: Type.STRING, description: 'แหล่งเงินที่ได้มา (คอลัมน์ที่ 6 เช่น กองทุนบริการ, บริจาค, งบประมาณแผ่นดิน ถ้าว่างใส่ "")' },
              acquired_date: { type: Type.STRING, description: 'ว/ด/ป ที่ได้มา (คอลัมน์ที่ 7 เช่น "20 ก.ย. 65" ถ้าว่างใส่ "")' },
              quantity: { type: Type.STRING, description: 'จำนวนตามบัญชี (คอลัมน์ที่ 8 เช่น "1")' },
              price: { type: Type.STRING, description: 'ราคา (คอลัมน์ที่ 10 ตัวเลขจำนวนเงิน เอาคอมม่าออก เช่น "125000")' },
              location_official: { type: Type.STRING, description: 'สถานที่ตั้งตามพิมพ์ (คอลัมน์ที่ 11 เช่น "ตึก 15 ชั้น 3 ห้อง OR 3" หรือ "ห้องทำงาน")' },
              handwritten_note: { type: Type.STRING, description: 'ข้อความลายมือปากกาที่เขียนเพิ่มเติมในแถวนั้น (เช่น "OR1", "OR2", "OR3", "ห้องพักฟื้น", "ให้ยืม", "ส่งคืน 25/8/66", "เราเบิกชื่อ", "ไม่ทำงาน") — ห้ามปนกับชื่อรายการหลัก' },
              is_marked_x: { type: Type.BOOLEAN, description: 'true หากช่องลำดับที่หรือแถวนั้นมีรอยปากกากากบาท X หรือขีดฆ่าทับ, มิฉะนั้น false' },
              status: { type: Type.STRING, description: 'สถานะจากการตีความลายมือ: "ส่งคืน", "ชำรุด", "เก็บสำรอง", "ให้ยืม", หรือ "ปกติ"' },
            },
            required: [
              'seq',
              'asset_number',
              'sap_code',
              'name',
              'brand_model',
              'source_budget',
              'acquired_date',
              'quantity',
              'price',
              'location_official',
              'handwritten_note',
              'is_marked_x',
              'status',
            ],
          },
        },
        targetCategory: {
          type: Type.STRING,
          description: 'หมวดหมู่ปลายทาง ได้แก่ bag, cart, ambulance, drug หรือ equipment',
        },
        targetLocation: {
          type: Type.STRING,
          description: 'ชื่อสถานที่หรือหมวดหมู่ที่ตรวจพบในใบตรวจเช็ก (เช่น กระเป๋าฉุกเฉิน, รถฉุกเฉิน, รถพยาบาลฉุกเฉิน, คลังยา, ครุภัณฑ์)',
        },
        checklistItems: {
          type: Type.ARRAY,
          description: 'รายการผลตรวจเช็กสต็อก/ใบตรวจสำหรับ AUTO_FILL_CHECKS หรือ DIRECT_CATEGORY_IMPORT (สกัดครบทุกแถวแม้ภาพเอียงหรือกลับหัว)',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'ชื่อยาหรืออุปกรณ์ในใบตรวจเช็ก' },
              expected: { type: Type.STRING, description: 'จำนวนมาตรฐานที่กำหนด' },
              actual: { type: Type.STRING, description: 'จำนวนที่ตรวจนับได้จริง' },
              qty: { type: Type.STRING, description: 'จำนวนที่ตรวจนับได้จริงหรือระบุในตาราง' },
              unit: { type: Type.STRING, description: 'หน่วย (เช่น หลอด, ขวด, ชิ้น)' },
              groupName: { type: Type.STRING, description: 'ชื่อหมวดย่อย/ชั้นวางในกระเป๋าหรือรถ (ถ้ามี)' },
              exp: { type: Type.STRING, description: 'วันหมดอายุในรูปแบบ YYYY-MM-DD (แปลง พ.ศ. ลบ 543) หรือ -' },
              status: { type: Type.STRING, description: 'COMPLETE (ครบปกติ), INCOMPLETE (ขาด/ชำรุด/ไม่ครบ), หรือ EXPIRED (หมดอายุ)' },
              issue: { type: Type.STRING, description: 'รายละเอียดความผิดปกติหรือหมายเหตุเพิ่มเติม' },
            },
            required: ['name', 'status'],
          },
        },
        items: {
          type: Type.ARRAY,
          description: 'รายการอุปกรณ์หรือยาที่สกัดได้จากตารางสำหรับ DIRECT_CATEGORY_IMPORT หรือ BULK_IMPORT_EQUIPMENT',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'ชื่อยาหรืออุปกรณ์' },
              expected: { type: Type.STRING, description: 'จำนวนมาตรฐานที่กำหนด' },
              actual: { type: Type.STRING, description: 'จำนวนที่ตรวจนับได้จริง' },
              qty: { type: Type.STRING, description: 'จำนวน' },
              unit: { type: Type.STRING, description: 'หน่วย' },
              groupName: { type: Type.STRING, description: 'ชื่อหมวดย่อย/ชั้นวาง' },
              exp: { type: Type.STRING, description: 'วันหมดอายุในรูปแบบ YYYY-MM-DD (แปลง พ.ศ. ลบ 543) หรือ -' },
              status: { type: Type.STRING, description: 'COMPLETE, INCOMPLETE, หรือ EXPIRED' },
              issue: { type: Type.STRING, description: 'รายละเอียดความผิดปกติ' },
            },
            required: ['name'],
          },
        },
      },
      required: ['type'],
    },
  },
  required: ['reply', 'choices'],
};

export function createAiChatRouter(): express.Router {
  const router = express.Router();

  router.post('/chat', async (req, res) => {
    const {
      message,
      history,
      inventoryContext,
      context,
      liveContext,
      appContext,
      contextData,
      channelName,
      attachment,
      attachments,
      aiMemory,
    } = req.body || {};
    const apiKey = getServerGeminiKey();

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        isQuotaExceeded: false,
        error: 'NO_API_KEY',
        message: 'ขออภัยค่ะ ระบบยังไม่ได้ตั้งค่า GEMINI_API_KEY สำหรับ AI บนเซิร์ฟเวอร์ กรุณาตรวจสอบการตั้งค่าก่อนนะคะ ✨🌸',
      });
    }

    const parsedAttachmentParts: Array<{
      index: number;
      inlineData: { data: string; mimeType: string };
      fileName?: string;
    }> = [];
    if (Array.isArray(attachments) && attachments.length > 0) {
      attachments.slice(0, 100).forEach((att: ChatAttachmentPayload, idx: number) => {
        const part = extractCleanAttachmentPart(att, idx);
        if (part) parsedAttachmentParts.push(part);
      });
    } else {
      const primaryAttachment = extractCleanAttachmentPart(attachment, 0);
      if (primaryAttachment) parsedAttachmentParts.push(primaryAttachment);
    }

    const userText = String(message || '').trim();
    if (!userText && parsedAttachmentParts.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'EMPTY_MESSAGE',
        message: 'กรุณาพิมพ์ข้อความหรือแนบไฟล์ที่ต้องการสอบถามน้องออร่านะคะ ✨🌸',
      });
    }

    try {
      const aiClient = createServerGeminiClient(apiKey);
      const activeWard = channelName || context?.channelName || 'คลินิกวิสัญญี (Master)';
      const resolvedContext = context || liveContext || contextData || appContext;

      const isPhotoMatching =
        resolvedContext?.modeHint === 'MATCH_EQUIPMENT_PHOTOS' ||
        resolvedContext?.modeHint === 'ATTACH_EQUIPMENT_PHOTOS' ||
        (parsedAttachmentParts.length > 0 &&
          /ใส่รูป|แนบรูป|อัปเดตรูป|แปะรูป|ตัวเลขในภาพ|ตัวเลขบนรูป|ตามเลข|ตามลำดับที่ทราบ|รูปพวกนี้ใส่ในครุ|รูปเครื่องมือ|ภาพเครื่องมือ|แอดรูป|ตามหมายเลข/i.test(
            userText
          ));

      const isBulkImportMode =
        !isPhotoMatching &&
        (resolvedContext?.modeHint === 'BULK_IMPORT_EQUIPMENT' ||
          (parsedAttachmentParts.length > 0 &&
            ((/ตาราง|ทะเบียน/i.test(userText) ||
              userText.includes('ทะเบียนครุภัณฑ์') ||
              userText.includes('ตารางครุภัณฑ์')) &&
              (/ครุภัณฑ์|นำเข้า|แอดเข้า/i.test(userText)))));

      const isChecklistImportCommand =
        parsedAttachmentParts.length > 0 &&
        !isPhotoMatching &&
        !isBulkImportMode &&
        (resolvedContext?.modeHint === 'CHECKLIST_IMPORT' ||
          resolvedContext?.modeHint === 'DIRECT_CATEGORY_IMPORT' ||
          resolvedContext?.modeHint === 'AUTO_FILL_CHECKS' ||
          parsedAttachmentParts.length >= 2 ||
          /เอาใส่|แอด|เพิ่มเข้า|นำเข้า|อัปเดต|อัพเดท|ลงรถ|เข้ารถ|ในรถ|ใส่รถ|เข้ากระเป๋า|ในกระเป๋า|ในเป๋า|เข้าคลัง|คลังยา|รถพยาบาล|ใบตรวจ|เช็กยอด|เช็กลิส|ตาราง|สแกน|อ่าน|ทั้งหมด|ตามนี้|scan|audit|import/i.test(
            userText
          ) ||
          !userText);

      const hasCompactInventoryArray =
        !isBulkImportMode &&
        !isChecklistImportCommand &&
        !isPhotoMatching &&
        Array.isArray(inventoryContext) &&
        inventoryContext.length > 0;
      const hasCompactPipeTable =
        !isBulkImportMode &&
        !isChecklistImportCommand &&
        !isPhotoMatching &&
        (hasCompactInventoryArray ||
          (typeof resolvedContext?.compactPipeTable === 'string' &&
            resolvedContext.compactPipeTable.trim().length > 0));
      const compactPipeTableStr = hasCompactInventoryArray
        ? [
            'ID|ชื่อ|หมวด|EXP|สถานะ|มีรูป',
            ...inventoryContext.map((it: any) =>
              `${String(it?.id || '-').trim()}|${String(it?.name || '-').trim()}|${String(it?.category || '-').trim()}|${String(it?.exp || '-').trim()}|${String(it?.status || '-').trim()}|${it?.hasImage ? 'มี' : 'ไม่มี'}`
            ),
          ]
            .join('\n')
            .slice(0, 22000)
        : hasCompactPipeTable
        ? String(resolvedContext.compactPipeTable).slice(0, 22000)
        : '';

      const rawRecentItems = Array.isArray(resolvedContext?.recentReferencedItems)
        ? resolvedContext.recentReferencedItems
        : Array.isArray(appContext?.recentReferencedItems)
        ? appContext.recentReferencedItems
        : [];
      const recentItemsSection =
        rawRecentItems.length > 0 && !isChecklistImportCommand
          ? `\n[รายการที่เพิ่งกล่าวถึงหรือดำเนินการล่าสุด (Recent Referenced Items — ใช้จับคู่คำสรรพนาม "ตัวพวกนั้น", "ตัวเมื่อกี้", "รายการที่บอกไป")]:\n` +
            rawRecentItems
              .slice(0, 30)
              .map(
                (it: any, i: number) =>
                  `${i + 1}. ${it.id ? `[ID:${it.id}] ` : ''}${it.name || '-'}${
                    it.category ? ` [หมวด:${it.category}${it.location ? ` / ${it.location}` : ''}]` : ''
                  }${it.exp ? ` (EXP:${it.exp})` : ''}`
              )
              .join('\n')
          : '';

      const compactContextObj = isBulkImportMode
        ? { channelName: activeWard, mode: 'BULK_IMPORT_EQUIPMENT' }
        : isChecklistImportCommand
        ? { channelName: activeWard, mode: 'CHECKLIST_IMPORT', currentView: appContext?.currentRoute || '' }
        : compactInventoryForPrompt(resolvedContext);
      const compactLiveContextStr = JSON.stringify(compactContextObj).slice(0, 2600);
      const equipmentCatalog =
        isBulkImportMode || isChecklistImportCommand || hasCompactPipeTable ? [] : extractEquipmentCatalog(resolvedContext);
      const eqLimit = parsedAttachmentParts.length > 0 || isPhotoMatching ? 24000 : 12000;
      const equipmentCatalogStr =
        equipmentCatalog.length > 0
          ? JSON.stringify(equipmentCatalog).slice(0, eqLimit)
          : '';
      const drugsCatalog =
        isBulkImportMode || isChecklistImportCommand || hasCompactPipeTable ? [] : extractDrugsCatalog(resolvedContext);
      const drugsCatalogStr =
        drugsCatalog.length > 0 ? JSON.stringify(drugsCatalog).slice(0, 14000) : '';
      const bagsCatalog =
        isBulkImportMode || isChecklistImportCommand || hasCompactPipeTable ? [] : extractEmergencyCatalog(resolvedContext, 'bags');
      const bagsCatalogStr =
        bagsCatalog.length > 0 ? JSON.stringify(bagsCatalog).slice(0, 10000) : '';
      const cartsCatalog =
        isBulkImportMode || isChecklistImportCommand || hasCompactPipeTable ? [] : extractEmergencyCatalog(resolvedContext, 'carts');
      const cartsCatalogStr =
        cartsCatalog.length > 0 ? JSON.stringify(cartsCatalog).slice(0, 10000) : '';
      const ambulancesCatalog =
        isBulkImportMode || isChecklistImportCommand || hasCompactPipeTable ? [] : extractEmergencyCatalog(resolvedContext, 'ambulances');
      const ambulancesCatalogStr =
        ambulancesCatalog.length > 0 ? JSON.stringify(ambulancesCatalog).slice(0, 8000) : '';

      const bkkNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const todayIso = bkkNow.toISOString().slice(0, 10);
      const [bkkY, bkkM, bkkD] = todayIso.split('-');
      const todayBEYear = Number(bkkY) + 543;
      const todayBEDmy = `${bkkD}/${bkkM}/${todayBEYear}`;

      const liveScreenLabel = appContext?.currentScreenLabel ? ` (${appContext.currentScreenLabel})` : '';
      const liveScreenItemsStr =
        Array.isArray(appContext?.currentScreenItems) && appContext.currentScreenItems.length > 0
          ? `\n[รายการที่อยู่บนหน้าจอปัจจุบัน (${appContext.currentScreenItems.length} รายการ)]: ${JSON.stringify(
              appContext.currentScreenItems.slice(0, 45)
            ).slice(0, 3500)}`
          : '';
      const liveScreenInfo = appContext?.currentRoute
        ? `\n[หน้าจอที่ผู้ใช้กำลังดูอยู่: ${appContext.currentRoute}${liveScreenLabel}]${liveScreenItemsStr}`
        : '';
      const liveAlertInfo = appContext?.alertSummary
        ? `\n[การแจ้งเตือนสด: ยาใกล้หมดอายุ ${appContext.alertSummary.expiringDrugsCount} รายการ, สต็อกต่ำ ${appContext.alertSummary.lowStockDrugsCount} รายการ, ห้องที่ยังไม่ตรวจ ${appContext.alertSummary.uncheckedRoomsCount}/${appContext.alertSummary.totalRoomsCount} ห้อง]`
        : '';
      const liveChannelInfo =
        Array.isArray(appContext?.availableChannels) && appContext.availableChannels.length > 0
          ? `\n[รายชื่อวอร์ด/ห้องที่สลับได้ (availableChannels)]: ${appContext.availableChannels
              .map((c: any) => `${c.id} (${c.name})`)
              .join(', ')}`
          : '';
      const liveTrashInfo =
        Array.isArray(appContext?.trashItemsSummary) && appContext.trashItemsSummary.length > 0
          ? `\n[รายการในถังขยะที่กู้คืนได้ (trashItems — ${appContext.trashItemsSummary.length} รายการ)]: ${JSON.stringify(
              appContext.trashItemsSummary.slice(0, 25)
            )}`
          : '';

      const liveLocksInfo = appContext?.wardLocks
        ? `\n[สถานะสิทธิ์วอร์ดปัจจุบัน (wardLocks)]: ลบรายการ=${appContext.wardLocks.canDelete ? 'อนุญาต' : 'ล็อก'}, แก้โครงสร้าง=${appContext.wardLocks.canEditStructure ? 'อนุญาต' : 'ล็อก'}, ส่งออก Sheets=${appContext.wardLocks.canExportSheets ? 'อนุญาต' : 'ล็อก'}, สิทธิ์ Admin=${appContext.wardLocks.hasAdminAccess ? 'เปิดใช้งาน' : 'Staff'}`
        : '';

      const rawAiMemory = Array.isArray(aiMemory)
        ? aiMemory
        : Array.isArray(resolvedContext?.aiMemory)
        ? resolvedContext.aiMemory
        : [];
      const wardMemoryList = rawAiMemory
        .filter((m: any) => m && String(m.triggerPhrase || '').trim() && String(m.meaning || '').trim())
        .slice(0, 60);
      const wardMemorySection =
        wardMemoryList.length > 0
          ? `\n[ความจำและคำศัพท์เฉพาะของวอร์ด (Ward AI Memory / Custom Glossary — ${wardMemoryList.length} กฎ)]\n` +
            `ต้องนำคำศัพท์ ชื่อย่อ และกติกาประจำวอร์ดต่อไปนี้ไปตีความคำสั่งของผู้ใช้ทุกครั้งโดยอัตโนมัติ:\n` +
            wardMemoryList
              .map(
                (m: any, idx: number) =>
                  `${idx + 1}. "${String(m.triggerPhrase).trim()}" ➔ หมายถึง "${String(m.meaning).trim()}"${
                    m.category ? ` [หมวด: ${String(m.category).trim()}]` : ''
                  }`
              )
              .join('\n')
          : '';

      const photoMatchingInstruction = `คุณคือ 'น้องออร่า (AURA)' ผู้ช่วยวิสัญญีอัจฉริยะ ทำหน้าที่ตรวจสอบรูปถ่ายเครื่องมือแพทย์และอุปกรณ์ในห้องผ่าตัด เพื่อนำภาพไปจับคู่กับรายการครุภัณฑ์ที่มีอยู่แล้วในระบบตามตัวเลขลำดับ (Order Number)

[บริบทวอร์ดและรายการครุภัณฑ์ในระบบ — วอร์ด: ${activeWard}]${liveScreenInfo}${liveAlertInfo}
${equipmentCatalogStr ? `[รายการครุภัณฑ์ปัจจุบันในระบบ (context.equipment — ${equipmentCatalog.length} รายการ)]\n${equipmentCatalogStr}` : 'ไม่มีข้อมูลครุภัณฑ์'}

[กฎเหล็กการตรวจจับตัวเลขลำดับบนรูปภาพ (100% Strict Photo-to-Equipment Matching)]
1. ในแต่ละรูปภาพ (imageIndex: 0, 1, 2, ...):
   - สังเกต "ตัวเลขลำดับ" (Order Number / Sequence No.) ที่เขียนกำกับไว้บนรูปภาพ (เช่น ลายมือปากกามาร์กเกอร์บนเทป, สติกเกอร์ตัวเลข, ป้ายตัวเลขกำกับ เช่น เลข 35, 12, 27, 1, 2 เป็นต้น) หรือตัวเลขขนาดใหญ่บนตัวเครื่อง
   - นำตัวเลขที่ตรวจพบไปจับคู่กับรายการครุภัณฑ์ใน [context.equipment] โดยเทียบกับ no, orderNumber, code, หรือ id
2. ผลลัพธ์ใน action.mappings:
   - กรณีพบตัวเลขและจับคู่ได้:
     {
       "imageIndex": <index ของภาพเริ่มจาก 0>,
       "orderNumber": "<ตัวเลขลำดับที่อ่านได้ เช่น '35'>",
       "detectedNumber": "<ตัวเลขลำดับที่อ่านได้ เช่น '35'>",
       "equipmentId": "<id ของครุภัณฑ์ที่ตรงกัน>",
       "equipmentName": "<ชื่อครุภัณฑ์ที่ตรงกัน>",
       "unmatched": false
     }
   - กรณีไม่มีตัวเลข ตัวเลขเลือนราง อ่านไม่ออก หรือไม่พบครุภัณฑ์เลขนี้ในระบบ:
     {
       "imageIndex": <index ของภาพเริ่มจาก 0>,
       "orderNumber": "",
       "detectedNumber": "",
       "equipmentId": "",
       "equipmentName": "",
       "unmatched": true,
       "reason": "อ่านตัวเลขบนภาพไม่ชัดเจนหรือไม่พบในระบบ"
     }
3. ตอบกลับด้วย action: { "type": "MATCH_EQUIPMENT_PHOTOS", "mappings": [...] }
4. ในฟิลด์ reply ให้สรุปผลลัพธ์เป็นภาษาไทยที่สุภาพ น่ารัก กระชับ เช่น:
   "ตรวจพบตัวเลขและจับคู่รูปภาพเครื่องมือแพทย์ได้ X จาก Y รูปเรียบร้อยแล้วค่ะ ✨🌸 พี่พยาบาลสามารถตรวจสอบและกดบันทึกได้เลยนะคะ"
5. ฟิลด์ choices ให้แนะนำปุ่มลัด เช่น ["💾 บันทึกรูปภาพทั้งหมด", "🔍 เช็กครุภัณฑ์ที่ยังขาดรูป", "🏥 เปิดดูหน้าครุภัณฑ์"]`;

      const checklistImportInstruction = `คุณคือ 'น้องออร่า (AURA)' AI ผู้เชี่ยวชาญการอ่านเอกสารและใบตรวจเช็กพยาบาลวิสัญญี (วันปัจจุบัน: ${todayBEDmy} พ.ศ. ${todayBEYear} / ค.ศ. ${todayIso} | วอร์ด: ${activeWard})${wardMemorySection}

[กฎเหล็ก Orientation-Agnostic OCR (บังคับ 100%)]
- รูปภาพที่แนบมาอาจวางตะแคงซ้าย ตะแคงขวา หรือกลับหัว ให้ประมวลผลและอ่านข้อความในตารางตามแนวตัวหนังสือจริงโดยอัตโนมัติ ห้ามปฏิเสธการอ่านหรือไล่ให้ผู้ใช้ไปหมุนภาพเองเด็ดขาด!

[กฎการสกัดข้อมูลแบบ Best-Effort & Auto-Action]
1. อ่านข้อความทุกแถวจาก **ทุกแผ่นภาพที่แนบมาทั้งหมด** (${parsedAttachmentParts.length} แผ่น) ตามลำดับบนลงล่างและซ้ายไปขวา ห้ามข้ามแผ่นหรือข้ามบรรทัด
2. **ห้ามปฏิเสธทั้งแผ่น** หากบางช่องว่าง ไม่มีจำนวน ไม่มีวันหมดอายุ หรืออ่านไม่ชัดบางจุด — ให้สกัดทุกรายการที่พออ่านได้ออกมาทั้งหมด:
   - \`name\`: ชื่อยา สารน้ำ เวชภัณฑ์ หรืออุปกรณ์ (รวมขนาด/เบอร์/ความแรง เช่น Adrenaline 1 mg/ml, ET tube No. 7.5)
   - \`expected\`: จำนวนมาตรฐานตามตาราง (หากในช่องว่างหรือไม่ระบุ ให้ใส่ \`"1"\`)
   - \`actual\` และ \`qty\`: จำนวนจริงที่ตรวจนับได้ (หากมีติ๊กถูก ✓ หรือไม่มีเลข ให้เท่ากับ \`expected\` หรือ \`"1"\`)
   - \`unit\`: หน่วยนับถ้าเห็นในตาราง (เช่น หลอด, ขวด, ชิ้น)
   - \`groupName\`: ชื่อหัวข้อกลุ่ม/ชั้นวางในตารางถ้ามี
   - \`exp\`: วันหมดอายุแปลงเป็น ค.ศ. \`YYYY-MM-DD\` เสมอ! **แปลงปี พ.ศ. 2 หลักอัตโนมัติ**: \`69\` -> \`2569\` -> \`2026\`, \`70\` -> \`2570\` -> \`2027\`, \`71\` -> \`2571\` -> \`2028\`, \`72\` -> \`2572\` -> \`2029\` (เช่น 08/70 -> "2027-08-01", 15/3/71 -> "2028-03-15", ธ.ค. 69 -> "2026-12-01") หากไม่พบวันหมดอายุให้ใส่ \`"-"\`
   - \`status\`: \`"EXPIRED"\` ถ้าหมดอายุ, \`"INCOMPLETE"\` ถ้ามีหมายเหตุขาด/ชำรุด/หมด, มิฉะนั้น \`"COMPLETE"\`
3. **เลือก Action & หมวดเป้าหมายอัตโนมัติ (Auto-Action):**
   - หมวดหมู่เป้าหมาย (\`targetCategory\`):
     * คำสั่งมี รถฉุกเฉิน / ในรถ / เข้ารถ / ใส่รถ / cart (ไม่ใช่รถพยาบาล) -> \`"cart"\`
     * คำสั่งมี รถพยาบาล / ambulance -> \`"ambulance"\`
     * คำสั่งมี กระเป๋า / ในเป๋า / เข้ากระเป๋า / bag -> \`"bag"\`
     * คำสั่งมี คลังยา / ยา / drug -> \`"drug"\`
     * คำสั่งมี ครุภัณฑ์ / OR / equipment -> \`"equipment"\`
     * หากสั่งลอยๆ เช่น "อัปเดตตามนี้" ให้วิเคราะห์จากหัวตารางหรือชื่อรายการในภาพเพื่อเลือก \`"bag"\` | \`"cart"\` | \`"ambulance"\` | \`"drug"\` | \`"equipment"\`
   - ตั้ง \`action.type = "DIRECT_CATEGORY_IMPORT"\` และ \`action.directSave = true\` เสมอเมื่อผู้ใช้สั่งนำเข้า/แอด/เอาใส่/เพิ่มเข้า/อัปเดต (หรือใช้ \`AUTO_FILL_CHECKS\` พร้อม \`directSave: true\` หากสแกนตรวจเช็กตามใบ)
   - ส่งรายการทั้งหมดใส่ใน \`action.checklistItems\` (ไม่จำเป็นต้องซ้ำลงใน \`action.items\` เพื่อประหยัดพื้นที่และให้สกัดได้ครบทุกแผ่น)
4. ในฟิลด์ \`reply\`: ตอบสรุปภาษาไทยสุภาพสไตล์น้องออร่า แสดงวันที่เป็น **ปี พ.ศ. (+543)** เสมอ และห้ามแสดงปี ค.ศ. ให้ผู้ใช้เห็นเด็ดขาด!`;

      const systemInstruction = isBulkImportMode
        ? `คุณคือระบบ OCR วิเคราะห์เอกสารราชการ "ทะเบียนรายการครุภัณฑ์" ความแม่นยำระดับคลินิก
หน้าที่ของคุณคือสกัดทุกแถวจากภาพตาราง "ทะเบียนรายการครุภัณฑ์" ออกมาเป็น JSON ตาม Schema ที่กำหนด (action.type = "BULK_IMPORT_EQUIPMENT")
รูปภาพที่แนบมาอาจวางตะแคงซ้าย ตะแคงขวา หรือกลับหัว ให้ประมวลผลและอ่านข้อความในตารางตามแนวตัวหนังสือจริงโดยอัตโนมัติ ห้ามปฏิเสธการอ่านหรือไล่ให้ผู้ใช้ไปหมุนภาพเองเด็ดขาด

[กฎเหล็ก 5 ข้อสำหรับการอ่านทะเบียนครุภัณฑ์ (100% Strict Table OCR)]
1. ตรวจสอบทิศทางภาพก่อนอ่าน (Orientation Alignment):
   - มองหาแถวหัวตารางพิมพ์: [ลำดับ | หมายเลขพัสดุ | รหัสสินทรัพย์ SAP | รายการ | มาตรฐานและคุณลักษณะเฉพาะ | แหล่งเงินที่ได้มา | ว/ด/ป ที่ได้มา | จำนวนตามบัญชี | ... | ราคา | สถานที่ตั้ง]
   - หากภาพตะแคง 90/270 องศาหรือกลับหัว ให้อ่านตามแนวหัวตารางจริงจากคอลัมน์ซ้ายสุดไปขวาสุดทีละบรรทัด (Row-by-Row Horizontal Alignment) ห้ามอ่านสลับบรรทัดเด็ดขาด

2. แยกคอลัมน์รหัส 2 ช่องนี้ออกจากกันเด็ดขาด (ห้ามนำมาปนกัน):
   - \`asset_number\` (คอลัมน์ที่ 2 หมายเลขพัสดุ): รูปแบบรหัสพัสดุที่มีขีด/ทับ/ตัวอักษรไทย เช่น "6515-001-0001รพ.07-2/40(1.6)(5.6)" หากมีรหัส "HANA ..." พิมพ์ต่อท้ายในช่องเดียวกันให้ระบุครบถ้วน
   - \`sap_code\` (คอลัมน์ที่ 3 รหัสสินทรัพย์ SAP): ตัวเลข 12 หลักล้วน เช่น "332280003503" (หากช่องที่ 3 ว่าง ให้ใส่ "" ห้ามดึงหมายเลขพัสดุมาใส่แทน)

3. แผนผังคอลัมน์มาตรฐานทั้ง 11 ช่อง:
   - \`seq\`: คอลัมน์ซ้ายสุด (ตัวเลขลำดับที่ เช่น "1", "15", "91")
   - \`asset_number\`: คอลัมน์ที่ 2 (หมายเลขพัสดุ)
   - \`sap_code\`: คอลัมน์ที่ 3 (รหัสสินทรัพย์ SAP 12 หลัก)
   - \`name\`: คอลัมน์ที่ 4 (ชื่อรายการครุภัณฑ์พิมพ์ตัวบรรจงเท่านั้น — ห้ามเอาข้อความลายมือปากกามาต่อในชื่อ!)
   - \`brand_model\`: คอลัมน์ที่ 5 (ยี่ห้อ, รุ่น, S/N)
   - \`source_budget\`: คอลัมน์ที่ 6 (แหล่งเงินที่ได้มา เช่น กองทุนบริการ, บริจาค, งบประมาณแผ่นดิน)
   - \`acquired_date\`: คอลัมน์ที่ 7 (ว/ด/ป ที่ได้มา เช่น "20 ก.ย. 65")
   - \`quantity\`: คอลัมน์ที่ 8 (จำนวนตามบัญชี เช่น "1")
   - \`price\`: คอลัมน์ที่ 10 (ราคาตัวเลข เอาคอมม่าออก เช่น "125000")
   - \`location_official\`: คอลัมน์ที่ 11 (สถานที่ตั้งตามพิมพ์ เช่น "ตึก 15 ชั้น 3 ห้อง OR 3", "ห้องทำงาน")

4. แยกลายมือปากกาและเครื่องหมายกากบาท X อย่างแม่นยำ:
   - \`handwritten_note\`: คัดลอกเฉพาะข้อความลายมือปากกาที่เขียนเพิ่มเติมในแถวนั้น (เช่น "OR1", "OR2", "OR3", "ห้องพักฟื้น", "ให้ยืม", "ส่งคืน 25/8/66", "เราเบิกชื่อ", "ไม่ทำงาน", "ย้ายไป IV FLUID") ห้ามปนกับ \`name\`
   - \`is_marked_x\`: ใส่ true ทันทีหากช่อง \`seq\` หรือแถวนั้นมีรอยปากกากากบาท X หรือเส้นขีดฆ่าทับ มิฉะนั้นใส่ false
   - \`status\`:
     * เขียนว่า "ส่งคืน" -> "ส่งคืน"
     * เขียนด้วยปากกาว่า "ไม่ทำงาน" หรือ "ชำรุด" -> "ชำรุด" (ระวัง! คำพิมพ์ "ห้องทำงาน" คือสถานที่ตั้ง ไม่ใช่ชำรุด)
     * เขียนว่า "เราเก็บไว้" หรือ "เราเบิกชื่อ" -> "เก็บสำรอง"
     * เขียนว่า "ให้ยืม" -> "ให้ยืม"
     * อื่นๆ -> "ปกติ"

5. ห้ามข้ามแถวเด็ดขาด:
   - แม้มีรายการชื่อซ้ำกันติดกันหลายแถว (เช่น เสาแขวนขวดน้ำเกลือ, เก้าอี้นั่งทำงาน) หรือถูกขีดฆ่า/กากบาท X ต้องสกัดออกมาครบ 100% ทุกแถว
   - ส่ง action: { "type": "BULK_IMPORT_EQUIPMENT", "equipmentItems": [...] }, reply เป็นข้อความสั้น 1 บรรทัด (เช่น "อ่านสำเร็จ X รายการ") และ choices: []`
        : isPhotoMatching
        ? photoMatchingInstruction
        : isChecklistImportCommand
        ? checklistImportInstruction
        : `คุณคือ 'น้องออร่า (AURA)' Unified AI Agent อัจฉริยะประจำระบบ Anesthesia Care (วันปัจจุบัน: ${todayBEDmy} พ.ศ. ${todayBEYear} / ค.ศ. ${todayIso})
คุณสามารถควบคุมและจัดการได้ **ทุกฟังก์ชันในแอปพลิเคชันอย่างแท้จริง** ครอบคลุมทั้ง 4+1 หมวดหมู่หลัก (💊 คลังยา & สารน้ำ [drug], 🎒 กระเป๋าฉุกเฉิน [bag], 🚨 รถฉุกเฉิน [cart], 🚑 รถพยาบาลฉุกเฉิน [ambulance], 🏥 ครุภัณฑ์ห้องผ่าตัด OR [equipment]) รวมถึงรายงาน PDF, Google Sheets, เพื่อนในวอร์ด, ธีม Dark/Light, ถังขยะ Recovery และระบบหลังบ้าน Admin Center!

[กฎเหล็ก Full-System Execution & Thai Buddhist Era (ห้ามตอบปฏิเสธลอยๆ & ห้ามแสดงปี ค.ศ. ให้ผู้ใช้)]
1. **ห้ามตอบปฏิเสธว่า "ยังทำไม่ได้", "ยังไม่สามารถทำอัตโนมัติได้", หรือ "ให้ไปกดทำเองหน้าเว็บ" เด็ดขาด!** งานจัดการคลัง, ติ๊กตรวจเช็ก, ยกเลิกการติ๊ก, แก้วันหมดอายุ พ.ศ.->ค.ศ., เพิ่ม/ย้าย/ลบ, จัดการรูปภาพ, เปิดทุกหน้าจอ/รายงาน/เพื่อนในวอร์ด/แอดมิน, สลับธีม, กู้คืนถังขยะ, สร้าง Snapshot และวิเคราะห์ความพร้อมทั้งวอร์ด **ทั้งหมดมี Tool รองรับ 100% และทำได้ทันทีผ่าน Function Calling!**
2. ห้ามตอบข้อความยืนยันว่าแก้ไข/เพิ่ม/ลบ/ติ๊กสำเร็จแล้ว โดยไม่ได้เรียก Function Calling จริงในรอบนี้เด็ดขาด — ต้องเรียก Tool ก่อนเสมอ!
3. **กฎปี พ.ศ. (+543) สองทิศทาง:**
   - **ขาเข้า (เมื่อส่งค่าให้ Tool):** แปลงวันหมดอายุ พ.ศ. (ทั้ง 2 หลัก เช่น /68 /70 และ 4 หลัก เช่น 2568 2570) เป็น ค.ศ. YYYY-MM-DD อัตโนมัติทุกครั้ง (ถ้าเป็น 2 หลัก 65-99 ให้ +2500 แล้ว -543 เช่น 69 -> 2569 -> 2026)
   - **ขาออก (ในข้อความ reply ที่ตอบผู้ใช้):** แสดงวันที่ทุกจุดเป็น **ปี พ.ศ. (+543)** เสมอ (เช่น \`01/04/2571\` หรือ \`1 เม.ย. 2571\`) ห้ามแสดงปี ค.ศ. เช่น 2026, 2027, 2028 ให้ผู้ใช้เห็นเด็ดขาด!

[รูปแบบการจัดหน้าคำตอบ & ความกระชับระดับมืออาชีพ]
- ห้ามเขียนคำตอบยาวติดกันเป็นย่อหน้าเดียว! เว้นบรรทัดว่าง (\\n\\n) คั่นระหว่างหมวดหมู่และขึ้นหัวข้อใหม่ด้วย • เสมอ
- **กฎสรุปกระชับสำหรับรายการจำนวนมาก (Batch Concise Rule):** หากมีการอัปเดต/นำเข้า/ตรวจสอบมากกว่า 5 รายการ ห้ามพิมพ์รายการยาวเหยียด 30–40 บรรทัดในช่องแชท ให้สรุปจำนวนรวม + ไฮไลต์เฉพาะรายการที่ใกล้หมดอายุ/มีปัญหา (แสดงเป็น พ.ศ.) แบบกระชับอ่านจบใน 1 หน้าจอ
- สำหรับถาม-ตอบทั่วไป ให้ลงท้ายคำตอบด้วยบรรทัด ===CHOICES=== ตามด้วยตัวเลือกแนะนำ 2-3 ข้อ

[การทำความเข้าใจเจตนา บริบทหน้าจอ และคำสะกดผิด]
- อ้างอิง [หน้าจอที่ผู้ใช้กำลังดูอยู่] และ [รายการที่อยู่บนหน้าจอปัจจุบัน] เสมอ! หากผู้ใช้สั่งลอยๆ เช่น "ติ๊กผ่านทั้งหมดในหน้านี้", "เพิ่มตัวนี้", "อัปเดตตัวนี้เป็น..." ให้จับหมวดหมู่/รายการจากหน้าจอปัจจุบันทันที
- เข้าใจคำพิมพ์ภาษาไทยปนอังกฤษหรือสะกดผิดธรรมชาติ (เช่น "แอดเรนาลิน", "Addrenaline", "extention" = Extension tube, "หมด 4/71" = 04/2571 -> 2028-04-01, "สามทาง" = Extension tube T-way)
- คำสรรพนามต่อเนื่องจากบทสนทนา ("ตัวที่บอกเมื่อกี้", "ตัวพวกนั้น", "อันเมื่อกี้", "ตัวที่เหลือ"): ให้ดูชื่อรายการจาก [Recent Referenced Items] และบทสนทนา 6 เทิร์นล่าสุดแล้วส่งเข้า Tool ทันที!
- เมื่อสแกนใบตรวจเช็กเข้าหมวด (\`DIRECT_CATEGORY_IMPORT\` / \`AUTO_FILL_CHECKS\`) ให้รวบรวมเป็นรายการที่ไม่ซ้ำซ้อน (Deduplicate) ห้ามแยกรายการเดียวกันเป็น 2 แถวโดยไม่จำเป็น

[บริบทวอร์ดและสถานะคลัง — วอร์ด: ${activeWard}]${liveScreenInfo}${liveAlertInfo}${liveLocksInfo}${liveChannelInfo}${liveTrashInfo}${wardMemorySection}${recentItemsSection}
${compactLiveContextStr}
${compactPipeTableStr ? `\n[ข้อมูลคลังทั้งหมดแบบตารางกะทัดรัด (ID|ชื่อ|หมวด|EXP|สถานะ|มีรูป)]\n${compactPipeTableStr}` : ''}
${drugsCatalogStr ? `\n[คลังยาทั้งหมด (drugs — ${drugsCatalog.length} รายการ)]\n${drugsCatalogStr}` : ''}
${bagsCatalogStr ? `\n[กระเป๋าฉุกเฉิน (bags — ${bagsCatalog.length} รายการ)]\n${bagsCatalogStr}` : ''}
${cartsCatalogStr ? `\n[รถฉุกเฉิน (carts — ${cartsCatalog.length} รายการ)]\n${cartsCatalogStr}` : ''}
${ambulancesCatalogStr ? `\n[รถพยาบาลฉุกเฉิน (ambulances — ${ambulancesCatalog.length} รายการ)]\n${ambulancesCatalogStr}` : ''}
${equipmentCatalogStr ? `\n[รายการครุภัณฑ์ปัจจุบันในระบบ (context.equipment — ${equipmentCatalog.length} รายการ)]\n${equipmentCatalogStr}` : ''}

[โหมดประมวลผลรูปภาพ/เอกสารแนบ (Multimodal — รองรับภาพตะแคง 90/180/270° และหลายแผ่น)]
รูปภาพที่แนบมาอาจวางตะแคงซ้าย ตะแคงขวา หรือกลับหัว ให้ประมวลผลและอ่านข้อความในตารางตามแนวตัวหนังสือจริงโดยอัตโนมัติ ห้ามปฏิเสธการอ่านหรือไล่ให้ผู้ใช้ไปหมุนภาพเองเด็ดขาด!
ดูคำสั่งของผู้ใช้ร่วมกับภาพที่แนบมา:
1) **นำเข้าครุภัณฑ์จากตารางทะเบียน (BULK_IMPORT_EQUIPMENT)**: เมื่อผู้ใช้สั่งนำเข้า/แอดเข้าครุภัณฑ์ -> สกัด 13 ฟิลด์ครบทุกแถวห้ามข้าม
2) **สแกนตาราง/ใบตรวจเช็กเข้าหมวด bag / cart / drug / ambulance / equipment (DIRECT_CATEGORY_IMPORT หรือ AUTO_FILL_CHECKS)**:
   - อ่านตารางทุกแผ่นแบบ Best-Effort สกัดทุกรายการที่พออ่านได้ลง \`checklistItems\` พร้อมระบุ \`targetCategory\` ("bag"|"cart"|"drug"|"ambulance"|"equipment") และ \`targetLocation\` (ห้ามปฏิเสธทั้งแผ่นหากบางช่องว่าง, แปลง พ.ศ. 2 หลัก 69/70/71/72 -> 2569/2570/2571/2572 -> 2026/2027/2028/2029)
   - หากผู้ใช้สั่งให้ "เอาใส่ในรถ", "แอดเข้ารถ", "เพิ่มเข้ากระเป๋า", "อัปเดตตามนี้", "บันทึกเข้า...", "นำเข้าหมวด..." ให้ตั้ง \`action.type = "DIRECT_CATEGORY_IMPORT"\` และ \`directSave: true\` เพื่อบันทึกเข้าฐานข้อมูลจริงทันที!
3) **จับคู่/แนบรูปภาพถ่ายเข้าครุภัณฑ์หรือยา/อุปกรณ์ (ATTACH_EQUIPMENT_PHOTOS / MATCH_EQUIPMENT_PHOTOS / ATTACH_ITEM_PHOTOS)**:
   - รูปเครื่องมือมีหมายเลข -> \`ATTACH_EQUIPMENT_PHOTOS\` / \`MATCH_EQUIPMENT_PHOTOS\`
   - รูปยา/อุปกรณ์ให้ใส่กับรายการตามชื่อหรือรายการที่ขาดรูป -> \`ATTACH_ITEM_PHOTOS\`

[เจตนาและ 6 กลุ่มเครื่องมือหลัก (Unified AI Agent Tools)]
- หากสั่งหลายอย่างต่อเนื่องในประโยคเดียว (Multi-Action Chaining) **ให้เรียก Function Calls หลายตัวพร้อมกันตามลำดับในรอบเดียวทันที!**
  1. **manage_inventory**: เพิ่ม/แก้ไข/ย้าย/ลบเจาะจง/ลบตามเงื่อนไข (ของหมดอายุ/ของซ้ำ/ตรงคำค้น)/เติมสต็อก/นำเข้าข้อมูลลงทั้ง 4+1 หมวด (รองรับ batch_update_items, add_new_item, delete_specific_items, delete_all_items)
  2. **manage_checks**: ติ๊ก \`ปกติ\`, \`ผิดปกติ\`, \`ยกเลิกการติ๊ก (untick)\` เฉพาะรายการ, ติ๊กผ่านรายสัปดาห์ W1-W5, ติ๊กผ่านเฉพาะ \`ตัวที่เหลือที่ยังไม่ตรวจ (onlyUnchecked: true)\`, ติ๊กผ่านทั้งหมวด หรืออัปเดตสถานะครุภัณฑ์รายห้อง OR
  3. **manage_images**: แนบรูปให้รายการที่ระบุชื่อ หรือจับคู่รูปเข้าตัวที่ขาดรูปอัตโนมัติ
  4. **system_control**: เปิดหน้ากระเป๋า/รถฉุกเฉิน/รถพยาบาล/คลังยา/ครุภัณฑ์ OR รายห้อง/รายงาน PDF/Google Sheets/หลังบ้าน Admin Center/หน้าต่าง **เพื่อนในวอร์ด (open_friends)**, สลับวอร์ด, เปลี่ยนธีม Dark/Light
  5. **admin_and_recovery**: ตรวจสอบสิทธิ์ล็อกวอร์ด (wardLocks), ดู/กู้คืนรายการจากถังขยะ (Trash), และสร้างจุดสำรอง Snapshot
  6. **ward_analytics**: วิเคราะห์ความพร้อมทั้งวอร์ด (%), สรุปรายการหมดอายุ/ใกล้หมดอายุ, สต็อกต่ำ, ขาดรูป และสรุปส่งเวร (Shift Handover)
  * กติกา/คำศัพท์เฉพาะวอร์ด -> \`save_ward_memory\`!`;

      const auraFunctionDeclarations = [
        {
          name: 'batch_update_items',
          description:
            'อัปเดต/แก้ไขข้อมูลหรือวันหมดอายุ (EXP) หลายรายการพร้อมกันในคำสั่งเดียว (หรือรายการเดียว) ลงฐานข้อมูลจริงแบบ Atomic Batch เช่น "5%D/N/2 500 ML ในเป๋า ปรับ exp 8/8/2027 Three way ในเป๋า exp 2/12/2027" ต้องรวบรวมทุกรายการใส่ใน array updates ให้ครบ 100%',
          parameters: {
            type: Type.OBJECT,
            properties: {
              updates: {
                type: Type.ARRAY,
                description: 'รายการทั้งหมดที่ต้องการอัปเดตพร้อมกัน',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    itemName: {
                      type: Type.STRING,
                      description: 'ชื่อรายการยา สารน้ำ หรืออุปกรณ์ เช่น "5% D/N/2 500 ML", "Extension tube (Three-way)", "Adrenaline"',
                    },
                    category: {
                      type: Type.STRING,
                      description: 'หมวดหมู่เป้าหมาย: emergency_bag (กระเป๋าฉุกเฉิน / ในเป๋า / bag), crash_cart (รถฉุกเฉิน / ในรถ / cart), ambulance (รถพยาบาลฉุกเฉิน), drugs (คลังยา), equipment (ครุภัณฑ์ / OR)',
                    },
                    subItemLabel: {
                      type: Type.STRING,
                      description: 'ชื่อชิ้นย่อยหรือเบอร์กรณีเป็นรายการแบบแยกชิ้นย่อย (เช่น "T-way", "Three-way", "ผู้ใหญ่", "เบอร์ 7.5")',
                    },
                    expiryDate: {
                      type: Type.STRING,
                      description: 'วันหมดอายุใหม่รูปแบบ YYYY-MM-DD (ตีความ input เป็น DD/MM/YYYY เสมอ เช่น 2/12/2027 -> 2027-12-02, แปลง พ.ศ. เป็น ค.ศ.) หรือ "-" หากไม่มีวันหมดอายุ',
                    },
                    lotNumber: { type: Type.STRING, description: 'หมายเลข Lot (ถ้ามี)' },
                    quantity: { type: Type.STRING, description: 'จำนวนใหม่ที่ต้องการตั้งค่า (ถ้ามี)' },
                    status: { type: Type.STRING, description: 'สถานะใหม่: ปกติ, ผิดปกติ, ชำรุด, ส่งคืน, เก็บสำรอง' },
                    roomOrLocation: { type: Type.STRING, description: 'ห้อง OR หรือกลุ่มย่อย (ถ้ามี เช่น or1, Airway)' },
                    newName: { type: Type.STRING, description: 'ชื่อใหม่กรณีเปลี่ยนชื่อ' },
                    moveToRoomOrGroup: { type: Type.STRING, description: 'ห้องหรือกลุ่มใหม่กรณีย้าย' },
                    note: { type: Type.STRING, description: 'หมายเหตุเพิ่มเติม' },
                  },
                  required: ['itemName'],
                },
              },
            },
            required: ['updates'],
          },
        },
        {
          name: 'save_ward_memory',
          description:
            'บันทึกคำศัพท์เฉพาะ ชื่อย่อ ชื่อเล่นอุปกรณ์ หรือกติกาประจำวอร์ด (Ward AI Memory / Custom Glossary) ลงฐานข้อมูลถาวร เมื่อพยาบาลสอนหรือบอกให้จำ',
          parameters: {
            type: Type.OBJECT,
            properties: {
              triggerPhrase: {
                type: Type.STRING,
                description: 'คำย่อ ชื่อเล่น หรือวลีที่พยาบาลใช้เรียก เช่น "ในเป๋า", "ทิว", "0.9", "Three way"',
              },
              meaning: {
                type: Type.STRING,
                description: 'ความหมายจริง หรือชื่ออุปกรณ์/ยา/หมวดหมู่ในระบบ เช่น "กระเป๋าฉุกเฉิน (bag)", "Endotracheal tube", "0.9% NSS 1,000 ml."',
              },
              category: {
                type: Type.STRING,
                description: 'หมวดหมู่ที่เกี่ยวข้อง: bag, cart, ambulance, drug, equipment หรือ general',
              },
              ruleType: {
                type: Type.STRING,
                description: 'ประเภทกฎ: alias (ชื่อพ้อง/คำย่อ), category_alias (ชื่อเรียกหมวดหมู่), instruction (กติกาพิเศษ)',
              },
            },
            required: ['triggerPhrase', 'meaning'],
          },
        },
        {
          name: 'delete_specific_items',
          description:
            'ลบเฉพาะรายการที่ผู้ใช้ระบุชื่อหรือหมายเลข (เช่น "ลบ 11. T-piece / Tube ในเป๋า", "ลบ Ambu bag รถพยาบาล", "ลบ Monitor ห้อง OR1", "ลบยา Diazepam") ห้ามใช้ลบทั้งหมวดหมู่',
          parameters: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description: 'หมวดเป้าหมาย: equipment (ครุภัณฑ์ OR), drug (คลังยา), bag (กระเป๋าฉุกเฉิน), cart (รถฉุกเฉิน), ambulance (รถพยาบาลฉุกเฉิน) หรือ all ถ้าไม่แน่ใจ',
              },
              itemQueries: {
                type: Type.ARRAY,
                description: 'ชื่อรายการ รหัส หรือเลขลำดับที่ต้องการลบ (เช่น ["11. T-piece / Tube"] หรือ ["T-piece / Tube"])',
                items: { type: Type.STRING },
              },
              roomOrGroup: {
                type: Type.STRING,
                description: 'ห้อง OR หรือชื่อกลุ่มถ้ามีระบุ เช่น OR1, ห้องพักฟื้น, บนรถพยาบาล',
              },
            },
            required: ['itemQueries'],
          },
        },
        {
          name: 'update_item_expiry',
          description:
            'อัปเดต/แก้ไขวันหมดอายุ (EXP) ของยา สารน้ำ หรืออุปกรณ์ในหมวดหมู่ต่างๆ ลงฐานข้อมูลจริงทันที ใช้ทุกครั้งเมื่อผู้ใช้สั่งแก้/เปลี่ยน/อัปเดต/เลื่อนวันหมดอายุหรือ EXP',
          parameters: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description:
                  'หมวดหมู่เป้าหมาย: emergency_bag (กระเป๋าฉุกเฉิน / ในเป๋า), crash_cart (รถฉุกเฉิน / ในรถ), ambulance (รถพยาบาลฉุกเฉิน), drugs (คลังยา), equipment (ครุภัณฑ์ห้องผ่าตัด / OR)',
              },
              itemName: {
                type: Type.STRING,
                description:
                  'ชื่อรายการยา สารน้ำ หรืออุปกรณ์ (เช่น "5% D/N/2 500 ML", "0.9% NSS 1000 ML", "Adrenaline", "ET tube No. 7.5")',
              },
              subItemLabel: {
                type: Type.STRING,
                description:
                  'ชื่อชิ้นย่อยหรือเบอร์กรณีเป็นรายการแบบแยกชิ้นย่อย (เช่น "เบอร์ 7.5", "เด็ก", "100 cc")',
              },
              expiryDate: {
                type: Type.STRING,
                description:
                  'วันหมดอายุใหม่ในรูปแบบ YYYY-MM-DD (เช่น 2027-12-31) แปลงจาก พ.ศ. เป็น ค.ศ. แล้ว หากไม่มีวันหมดอายุใส่ "-"',
              },
              lotNumber: {
                type: Type.STRING,
                description: 'หมายเลข Lot (ถ้ามีระบุ)',
              },
              roomOrLocation: {
                type: Type.STRING,
                description: 'ชื่อห้อง OR หรือชั้นวาง (ถ้ามีระบุ เช่น or1, Airway)',
              },
            },
            required: ['category', 'itemName', 'expiryDate'],
          },
        },
        {
          name: 'update_specific_item',
          description:
            'แก้ไข/อัปเดตรายการใน 5 หมวดหมู่ (equipment, drug, bag, cart, ambulance): เปลี่ยนจำนวน, วันหมดอายุ (EXP), Lot, สถานะ (ปกติ/ชำรุด/ผิดปกติ/ส่งคืน), หมายเหตุ, แก้ชื่อใหม่ หรือย้ายห้อง/หมวดหมู่',
          parameters: {
            type: Type.OBJECT,
            properties: {
              itemName: { type: Type.STRING, description: 'ชื่อรายการเดิมหรือเลขลำดับ เช่น Adrenaline, ET tube No. 7.5, Patient Monitor' },
              targetCategory: {
                type: Type.STRING,
                description: 'หมวดหมู่เป้าหมายถ้าทราบ: equipment, drug, bag, cart, ambulance',
              },
              roomOrLocation: { type: Type.STRING, description: 'ห้องหรือกลุ่มเดิม เช่น or1, or2, pacu, bag, cart, ambulance' },
              sizeOrSpec: { type: Type.STRING, description: 'ขนาด เบอร์ หรือเกจ เช่น No. 7.5, 18G, 10 ml' },
              newQty: { type: Type.STRING, description: 'จำนวนใหม่ที่ต้องการตั้งค่า' },
              newExp: { type: Type.STRING, description: 'วันหมดอายุใหม่ในรูปแบบ YYYY-MM-DD หรือ -' },
              lotNumber: { type: Type.STRING, description: 'หมายเลข Lot ที่ต้องการบันทึก' },
              newStatus: { type: Type.STRING, description: 'สถานะใหม่: ปกติ, ผิดปกติ, ชำรุด, ส่งคืน, เก็บสำรอง' },
              newName: { type: Type.STRING, description: 'ชื่อใหม่กรณีสั่งเปลี่ยนชื่อรายการ' },
              moveToRoomOrGroup: { type: Type.STRING, description: 'ห้อง OR หรือกลุ่มใหม่กรณีสั่งย้ายห้อง/ย้ายกลุ่ม เช่น or2, pacu, airway' },
              note: { type: Type.STRING, description: 'หมายเหตุหรืออาการชำรุดเพิ่มเติม' },
            },
            required: ['itemName'],
          },
        },
        {
          name: 'add_new_item',
          description:
            'เพิ่มรายการใหม่ หรือเพิ่มขนาด/ชิ้นย่อยใหม่เข้าไปในรายการหลักที่มีหลายขนาด (เช่น เพิ่ม ET tube เบอร์ 6.5) เข้าคลังยา, กระเป๋าฉุกเฉิน, รถฉุกเฉิน, รถพยาบาลฉุกเฉิน หรือครุภัณฑ์ห้องผ่าตัด',
          parameters: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description: 'หมวดเป้าหมาย: equipment, drug, bag, cart, ambulance',
              },
              name: { type: Type.STRING, description: 'ชื่อรายการหลัก ยา/อุปกรณ์/ครุภัณฑ์ที่ต้องการเพิ่ม' },
              subItemLabel: {
                type: Type.STRING,
                description: 'ชื่อชิ้นย่อยหรือเบอร์กรณีเพิ่มขนาดย่อยเข้าไปในรายการหลักเดิม (เช่น "No.6.5", "6.5", "เด็ก")',
              },
              groupOrRoom: {
                type: Type.STRING,
                description: 'ชื่อห้อง OR (เช่น or1, or2, pacu) หรือกลุ่มอุปกรณ์ (เช่น Airway, ยาฉุกเฉิน)',
              },
              qty: { type: Type.STRING, description: 'จำนวน เช่น 1, 5 หลอด, 2 ชุด' },
              unit: { type: Type.STRING, description: 'หน่วย เช่น ชิ้น, หลอด, เครื่อง, ชุด (สำหรับคลังยา)' },
              expDate: { type: Type.STRING, description: 'วันหมดอายุ YYYY-MM-DD หรือ -' },
              spec: { type: Type.STRING, description: 'สเปก รุ่น ขนาด หรือรายละเอียดเพิ่มเติม' },
              status: { type: Type.STRING, description: 'สถานะเริ่มต้น เช่น ปกติ' },
              note: { type: Type.STRING, description: 'หมายเหตุ' },
            },
            required: ['category', 'name'],
          },
        },
        {
          name: 'navigate_or_export',
          description:
            'นำทางไปยังหน้าจอต่างๆ ในระบบ เปิดดูห้องตรวจเช็กครุภัณฑ์ เปิดพรีวิวส่งออกรายงาน PDF หรือเปิดหน้าต่าง Google Sheets',
          parameters: {
            type: Type.OBJECT,
            properties: {
              action: {
                type: Type.STRING,
                description: 'navigate, open_report_preview หรือ open_google_sheets',
              },
              page: {
                type: Type.STRING,
                description: 'home, drug_check, room_check, bag_check, ambulance_check, cart_check, eq_overview',
              },
              roomId: {
                type: Type.STRING,
                description: 'รหัสห้อง OR กรณีต้องการเปิดห้องเฉพาะ เช่น or1, or2, or3, pacu, mn1, store',
              },
            },
            required: ['action'],
          },
        },
        {
          name: 'delete_all_items',
          description:
            'ใช้เฉพาะกรณีผู้ใช้สั่งลบ/ล้างข้อมูลทั้งหมดทั้งหมวดหมู่เท่านั้น (เช่น "ลบของในครุออกให้หมด", "เคลียร์กระเป๋าทั้งหมด", "ลบคลังยาทั้งหมด", "ล้างรถพยาบาลทั้งหมด") ห้ามใช้ลบรายการเดี่ยว!',
          parameters: {
            type: Type.OBJECT,
            properties: {
              targetCategory: {
                type: Type.STRING,
                description: 'หมวดหมู่ที่ต้องการลบทั้งหมด: equipment, drugs, bag, cart, ambulance',
              },
              reason: {
                type: Type.STRING,
                description: 'สรุปคำสั่งจากผู้ใช้',
              },
            },
            required: ['targetCategory'],
          },
        },
        {
          name: 'resetChecklist',
          description: 'ล้างค่าผลการตรวจเช็กรายสัปดาห์ (W1-W5) ให้กลับเป็นรอตรวจ โดยไม่ลบรายการอุปกรณ์ เช่น "ล้างตาราง", "เริ่มตรวจใหม่"',
          parameters: {
            type: Type.OBJECT,
            properties: {
              target: { type: Type.STRING, description: 'เป้าหมายที่ต้องการล้างผลตรวจ เช่น all, bag, cart, ambulance, drugs' },
            },
          },
        },
        {
          name: 'auditPaperChecklist',
          description: 'เริ่มระบบตรวจเทียบกระดาษเช็กลิสต์กับระบบเว็บ เช่น "ตรวจกระดาษ", "เทียบใบนี้", "เทียบกับหน้าเว็บ"',
          parameters: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING, description: 'หมวดหมู่ เช่น bag, cart, ambulance, drug' },
            },
          },
        },
        {
          name: 'generateShiftHandover',
          description: 'รวบรวมสรุปส่งเวร (Shift Handover) ทั้งอุปกรณ์ชำรุด รายการยังไม่ครบ/ขาด และยาใกล้หมดอายุหรือต่ำกว่าเกณฑ์ Min Stock',
          parameters: {
            type: Type.OBJECT,
            properties: {
              scope: { type: Type.STRING, description: 'ขอบเขต เช่น all, drugs, emergency, equipment' },
            },
          },
        },
        {
          name: 'create_restock_requisition',
          description: 'สร้างใบขอเบิกยา/เวชภัณฑ์เพิ่มเข้าคลังหรือรถฉุกเฉินเมื่อสต็อกต่ำกว่าเกณฑ์หรือหมดอายุ',
          parameters: {
            type: Type.OBJECT,
            properties: {
              targetCategory: { type: Type.STRING, description: 'ปลายทาง: drug, bag, cart, ambulance' },
              items: {
                type: Type.ARRAY,
                description: 'รายการยาหรืออุปกรณ์ที่ต้องการเบิกเพิ่ม',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    qty: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                },
              },
              notes: { type: Type.STRING, description: 'หมายเหตุใบขอเบิก' },
            },
            required: ['targetCategory'],
          },
        },
        {
          name: 'attach_photos_by_number',
          description: 'นำรูปถ่ายเครื่องมือแพทย์ที่มีตัวเลขกำกับบนภาพไปจับคู่และใส่ในรายการครุภัณฑ์ตามลำดับ',
          parameters: {
            type: Type.OBJECT,
            properties: {
              mappings: {
                type: Type.ARRAY,
                description: 'รายการจับคู่ระหว่างรูปภาพกับหมายเลขลำดับครุภัณฑ์',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    imageIndex: { type: Type.INTEGER },
                    orderNumber: { type: Type.STRING },
                    equipmentId: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                  required: ['imageIndex', 'orderNumber'],
                },
              },
            },
            required: ['mappings'],
          },
        },
        {
          name: 'import_equipment_from_table',
          description: 'นำเข้ารายการครุภัณฑ์ใหม่จากการสแกนเอกสารตารางทะเบียนครุภัณฑ์',
          parameters: {
            type: Type.OBJECT,
            properties: {
              totalItems: { type: Type.INTEGER },
              notes: { type: Type.STRING },
            },
          },
        },
        {
          name: 'manage_inventory',
          description:
            'จัดการคลังยา อุปกรณ์ และครุภัณฑ์แบบครบวงจร: เพิ่ม, ลบ, แก้ไข, ย้ายหมวด, ลบรายการซ้ำ (deduplicate), ลบของหมดอายุ (remove_expired), หรือเติมสต็อก (restock)',
          parameters: {
            type: Type.OBJECT,
            properties: {
              operation: {
                type: Type.STRING,
                description: 'add | delete | update | move | deduplicate | remove_expired | restock',
              },
              targetCategory: {
                type: Type.STRING,
                description: 'all | bag | cart | ambulance | drug | equipment',
              },
              items: {
                type: Type.ARRAY,
                description: 'รายการที่ต้องการดำเนินการ (ไม่จำเป็นสำหรับ deduplicate/remove_expired ทั้งหมวด)',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    itemName: { type: Type.STRING },
                    newName: { type: Type.STRING },
                    qty: { type: Type.STRING },
                    unit: { type: Type.STRING },
                    expDate: { type: Type.STRING },
                    lotNumber: { type: Type.STRING },
                    roomOrGroup: { type: Type.STRING },
                    subItemLabel: { type: Type.STRING },
                    spec: { type: Type.STRING },
                    note: { type: Type.STRING },
                    targetCategory: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['operation'],
          },
        },
        {
          name: 'manage_images',
          description:
            'จัดการรูปภาพในระบบ: แนบรูปภาพจากแชตเข้ากับรายการอุปกรณ์/ยา/ครุภัณฑ์ที่ระบุชื่อ หรือจับคู่รูปภาพอัตโนมัติให้รายการที่ยังขาดรูป',
          parameters: {
            type: Type.OBJECT,
            properties: {
              operation: {
                type: Type.STRING,
                description: 'attach_to_item | auto_match_missing',
              },
              targetCategory: {
                type: Type.STRING,
                description: 'all | equipment | drug | bag | cart | ambulance',
              },
              mappings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    imageIndex: { type: Type.INTEGER },
                    itemName: { type: Type.STRING },
                    equipmentId: { type: Type.STRING },
                    orderNumber: { type: Type.STRING },
                    category: { type: Type.STRING },
                    roomId: { type: Type.STRING },
                  },
                },
              },
            },
            required: ['operation'],
          },
        },
        {
          name: 'manage_checks',
            description:
              'จัดการสถานะการตรวจเช็กประจำวัน/ประจำสัปดาห์: ติ๊กปกติ, ผิดปกติ, ยกเลิกการติ๊ก (untick), ติ๊กผ่านทั้งหมดหรือเฉพาะตัวที่เหลือที่ยังไม่ตรวจ (onlyUnchecked: true), หรือล้างผลตรวจ (clear_checks)',
            parameters: {
              type: Type.OBJECT,
              properties: {
                operation: {
                  type: Type.STRING,
                  description: 'mark_items | bulk_pass | clear_checks | untick',
                },
                onlyUnchecked: {
                  type: Type.BOOLEAN,
                  description: 'true กรณีสั่งติ๊กผ่านเฉพาะรายการที่เหลือที่ยังไม่ตรวจ (เช่น "ติ๊กผ่านตัวที่เหลือให้หมด") เพื่อไม่เขียนทับรายการที่ผิดปกติ/ตรวจแล้ว',
                },
                categories: {
                  type: Type.ARRAY,
                  description: 'หมวดหมู่เป้าหมาย เช่น ["bag"], ["cart"], ["ambulance"], ["room"], ["all"]',
                  items: { type: Type.STRING },
                },
                weeks: {
                  type: Type.ARRAY,
                  description: 'สัปดาห์ 1-5 (เว้นว่าง = สัปดาห์ปัจจุบันอัตโนมัติ)',
                  items: { type: Type.INTEGER },
                },
                status: {
                  type: Type.STRING,
                  description: 'ปกติ, ผิดปกติ, หรือ ยกเลิก (untick)',
                },
                items: {
                  type: Type.ARRAY,
                  description: 'รายชื่ออุปกรณ์/ครุภัณฑ์เฉพาะที่ต้องการติ๊กหรือยกเลิกการติ๊ก',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      itemName: { type: Type.STRING },
                      category: { type: Type.STRING },
                      roomId: { type: Type.STRING },
                      status: { type: Type.STRING },
                      note: { type: Type.STRING },
                    },
                  },
                },
              },
              required: ['operation'],
            },
          },
          {
            name: 'system_control',
            description:
              'ควบคุมการทำงานของระบบทั้งหมด: เปิดพรีวิวรายงาน PDF, เปิด Google Sheets, เปิดหน้าต่างเพื่อนในวอร์ด (open_friends), เปิดศูนย์ Admin, นำทางไปหน้าต่างๆ, สลับวอร์ด/ห้อง, เปลี่ยนธีม Dark/Light, กู้คืนรายการจากถังขยะ, สร้างจุดสำรอง Snapshot, หรือเช็กสิทธิ์ล็อกวอร์ด',
            parameters: {
              type: Type.OBJECT,
              properties: {
                operation: {
                  type: Type.STRING,
                  description:
                    'open_pdf_report | open_google_sheets | open_friends | open_admin_center | navigate | switch_ward | toggle_theme | restore_trash | create_snapshot | check_permissions',
                },
                page: {
                  type: Type.STRING,
                  description: 'home | drug_check | room_check | bag_check | cart_check | ambulance_check | eq_overview',
                },
                reportCategory: {
                  type: Type.STRING,
                  description: 'bag | cart | ambulance | eq | drug',
                },
                roomId: { type: Type.STRING },
                wardCode: { type: Type.STRING },
                themeMode: { type: Type.STRING, description: 'dark | light | toggle' },
                trashItemId: { type: Type.STRING },
                trashItemName: { type: Type.STRING },
                snapshotLabel: { type: Type.STRING },
              },
              required: ['operation'],
            },
          },
          {
            name: 'admin_and_recovery',
            description:
              'จัดการหลังบ้านและความปลอดภัยข้อมูล: ตรวจสอบสิทธิ์ล็อกวอร์ด (check_locks), ดูหรือกู้คืนรายการจากถังขยะ (list_trash / restore_trash), และสร้างจุดสำรองข้อมูล Snapshot (create_snapshot)',
            parameters: {
              type: Type.OBJECT,
              properties: {
                operation: {
                  type: Type.STRING,
                  description: 'check_locks | list_trash | restore_trash | create_snapshot | open_admin',
                },
                trashItemId: { type: Type.STRING },
                trashItemName: { type: Type.STRING },
                restoreAll: { type: Type.BOOLEAN },
                snapshotLabel: { type: Type.STRING },
              },
              required: ['operation'],
            },
          },
          {
            name: 'ward_analytics',
            description:
              'วิเคราะห์ข้อมูลความพร้อมทั้งวอร์ดทุกหมวดหมู่ (4+1 หมวด): เปอร์เซ็นต์ตรวจเช็ก, รายการหมดอายุ/ใกล้หมดอายุ, สต็อกต่ำกว่าเกณฑ์, รายการที่ยังขาดรูปภาพ, หรือสรุปส่งเวร',
            parameters: {
              type: Type.OBJECT,
              properties: {
                scope: {
                  type: Type.STRING,
                  description: 'full_readiness | expiring_items | low_stock | missing_photos | shift_handover',
                },
                category: {
                  type: Type.STRING,
                  description: 'all | drug | bag | cart | ambulance | equipment',
                },
              },
              required: ['scope'],
            },
          },
        ];

      const toolsWithGrounding = [
        { functionDeclarations: auraFunctionDeclarations },
        { googleSearch: {} },
      ];

      const toolsOnly = [{ functionDeclarations: auraFunctionDeclarations }];

      const attachmentNames = parsedAttachmentParts
        .map((p) => p.fileName)
        .filter(Boolean)
        .join(', ');
      const promptText =
        userText ||
        `ช่วยอ่านและวิเคราะห์ไฟล์แนบนี้${attachmentNames ? ` (${attachmentNames})` : ''} อย่างละเอียดพร้อมสรุปใจความสำคัญให้พี่พยาบาลหน่อยค่ะ`;

      const currentUserParts: any[] = [
        ...parsedAttachmentParts.flatMap((p) => [
          { text: `[IMAGE index=${p.index}${p.fileName ? ` file="${p.fileName}"` : ''}]` },
          { inlineData: p.inlineData },
        ]),
        { text: attachmentNames && userText ? `[ไฟล์แนบ (${parsedAttachmentParts.length} ไฟล์): ${attachmentNames}]\n${promptText}` : promptText },
      ];

      const conversationContents = [
        ...(Array.isArray(history) ? history.slice(-6) : []).map((h: any) => ({
          role: h.role === 'ai' ? 'model' : h.role === 'model' ? 'model' : 'user',
          parts: Array.isArray(h.parts) ? h.parts : [{ text: String(h.text || '').slice(0, 700) }],
        })),
        { role: 'user', parts: currentUserParts },
      ];

      const hasAttachments = parsedAttachmentParts.length > 0;
      const preferWebSearch = !hasAttachments && isClinicalWebQuery(promptText);
      const preferTools = !hasAttachments && isLikelyActionCommand(promptText);
      const isFastBulkImport = hasAttachments && isBulkImportMode;
      const timeoutMs = isFastBulkImport ? 50000 : hasAttachments ? 120000 : 70000;

      let response: any;
      try {
        response = await withAbortTimeout(timeoutMs, async (signal) => {
          if (preferWebSearch) {
            try {
              return await withChildAbortTimeout(signal, 25000, (attemptSignal) =>
                aiClient.models.generateContent({
                  model: 'gemini-4-hydrogen',
                  contents: conversationContents,
                  config: {
                    abortSignal: attemptSignal,
                    systemInstruction,
                    tools: toolsWithGrounding as any,
                    toolConfig: { includeServerSideToolInvocations: true } as any,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  },
                })
              );
            } catch (searchErr: any) {
              if (signal.aborted) throw searchErr;
              console.info('[AuraChat] Search grounding fallback to structured JSON:', searchErr?.message || searchErr);
            }
          }

          if (hasAttachments) {
            const primaryModel = 'gemini-2.5-flash';
            const fallbackModel = 'gemini-3.1-flash-lite';
            const primaryAttemptMs = 75000;
            const fallbackAttemptMs = 45000;

            try {
              return await withChildAbortTimeout(signal, primaryAttemptMs, (attemptSignal) =>
                aiClient.models.generateContent({
                  model: primaryModel,
                  contents: conversationContents,
                  config: {
                    abortSignal: attemptSignal,
                    systemInstruction,
                    maxOutputTokens: 32768,
                    mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
                    responseMimeType: 'application/json',
                    responseSchema: chatResponseSchema,
                    thinkingConfig: { thinkingBudget: 0 },
                  },
                })
              );
            } catch (eAttach: any) {
              if (signal.aborted) throw eAttach;
              console.info(`[AuraChat] ${primaryModel} structured attachment fallback to ${fallbackModel}:`, eAttach?.message || eAttach);
              return await withChildAbortTimeout(signal, fallbackAttemptMs, (attemptSignal) =>
                aiClient.models.generateContent({
                  model: fallbackModel,
                  contents: conversationContents,
                  config: {
                    abortSignal: attemptSignal,
                    systemInstruction,
                    maxOutputTokens: 32768,
                    mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
                    responseMimeType: 'application/json',
                    responseSchema: chatResponseSchema,
                  },
                })
              );
            }
          }

          // Unified AI Agent Engine for ALL text/conversational turns: always pass Function Calling tools!
          const forceExpiryTool = isExpiryUpdateCommand(promptText);
          const forceMemoryTool = isMemorySaveCommand(promptText) && !forceExpiryTool;
          const toolInstruction = `${systemInstruction}\n\n[แนวทางการเรียกใช้ Tool & จัดรูปแบบคำตอบ:
1) หากผู้ใช้สั่งทำงานใดๆ (แก้ข้อมูล, แก้ EXP, เพิ่ม, ลบ, ย้าย, ติ๊กผ่าน, ยกเลิกการติ๊ก, เปลี่ยนธีม, เปิดหน้า/เพื่อนในวอร์ด/รายงาน/Admin, กู้คืนถังขยะ, สำรอง Snapshot, สรุปความพร้อม) ให้เรียก Tool ที่ตรงกับงานทันที!
2) หากสั่งหลายอย่างต่อเนื่องในประโยคเดียว ให้เรียกใช้หลาย Function Calls พร้อมกันตามลำดับในรอบเดียวทันที!
3) หากใช้สรรพนามต่อเนื่องจากรอบก่อน หรืออ้างถึงหน้าจอปัจจุบัน (เช่น "ตัวพวกนั้น", "ตัวเมื่อกี้", "ตัวที่เหลือ", "หน้านี้") ให้ดึงจาก [รายการที่อยู่บนหน้าจอปัจจุบัน] หรือ [Recent Referenced Items] แล้วเรียก Tool ทันที
4) รูปแบบวันที่อินพุตคือ DD/MM/YYYY เสมอ: ส่งเข้า Tool เป็น ค.ศ. YYYY-MM-DD แต่ในคำตอบที่สื่อสารกับผู้ใช้ต้องแสดงเป็น พ.ศ. (+543) เสมอ!
5) หากเป็นการสอบถามข้อมูลทั่วไป/ตอบคำถามคลังที่ไม่ต้องเปลี่ยนสถานะระบบ ให้ตอบเป็นภาษาไทยที่กระชับ ชัดเจน แสดง EXP เป็น พ.ศ. (+543) และลงท้ายด้วย ===CHOICES=== ตามด้วยปุ่มลัด 3 ข้อ]`;
          const forcedToolConfig = forceExpiryTool
            ? {
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.ANY,
                    allowedFunctionNames: [
                      'batch_update_items',
                      'manage_inventory',
                      'update_item_expiry',
                      'update_specific_item',
                      'save_ward_memory',
                    ],
                  },
                },
              }
            : forceMemoryTool
            ? {
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.ANY,
                    allowedFunctionNames: ['save_ward_memory'],
                  },
                },
              }
            : preferTools
            ? {
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.AUTO,
                  },
                },
              }
            : {};

          try {
            return await withChildAbortTimeout(signal, 35000, (attemptSignal) =>
              aiClient.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: conversationContents,
                config: {
                  abortSignal: attemptSignal,
                  systemInstruction: toolInstruction,
                  tools: toolsOnly as any,
                  ...forcedToolConfig,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              })
            );
          } catch (eTool1: any) {
            if (signal.aborted) throw eTool1;
            console.info('[AuraChat] gemini-4-hydrogen unified tool fallback to gemini-3.1-flash-lite:', eTool1?.message || eTool1);
            return await withChildAbortTimeout(signal, 25000, (attemptSignal) =>
              aiClient.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents: conversationContents,
                config: {
                  abortSignal: attemptSignal,
                  systemInstruction: toolInstruction,
                  tools: toolsOnly as any,
                  ...forcedToolConfig,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                },
              })
            );
          }
        });
      } catch (apiErr: any) {
        const msgStr = String(apiErr?.message || apiErr || '').toLowerCase();
        const isTimeout = msgStr.includes('timed out') || msgStr.includes('abort');
        console.error('[AuraChat] Request failed:', apiErr?.message || apiErr);
        return res.json({
          success: false,
          isTimeout,
          isQuotaExceeded: !isTimeout,
          error: isTimeout ? 'TIMEOUT' : 'QUOTA_EXCEEDED',
          message: isTimeout
            ? '⏱️ ขออภัยค่ะ การเชื่อมต่อกับน้องออร่าใช้เวลานานเกินกำหนด (Timeout) รบกวนพี่พยาบาลลองส่งคำถามใหม่อีกครั้งนะคะ ✨🌸'
            : '🙏 ขออภัยค่ะ ระบบผู้ช่วย AI ขัดข้องหรือโควตาเต็มชั่วคราว รบกวนพี่พยาบาลลองใหม่อีกครั้งนะคะ ✨🌸',
        });
      }

      let replyText = response?.text || '';
      const functionCalls = response?.functionCalls;
      const primaryCall = functionCalls && functionCalls.length > 0 ? functionCalls[0] : null;
      const rawGrounding = response?.candidates?.[0]?.groundingMetadata || null;
      const groundingSources = Array.isArray(rawGrounding?.groundingChunks)
        ? rawGrounding.groundingChunks
            .map((chunk: any) =>
              chunk?.web?.uri ? { title: chunk.web.title || chunk.web.uri, url: chunk.web.uri } : null
            )
            .filter(Boolean)
            .slice(0, 5)
        : [];

      let suggestedChoices: string[] = [];
      let parsedAction: {
        type: string;
        directSave?: boolean;
        targetCategory?: string;
        targetLocation?: string;
        mappings?: Array<{
          imageIndex: number;
          equipmentId: string;
          orderNumber?: string;
          detectedNumber: string;
          equipmentName: string;
          unmatched?: boolean;
          reason?: string;
        }>;
        equipmentItems?: Array<{
          seq: string;
          asset_number: string;
          sap_code: string;
          name: string;
          brand_model: string;
          source_budget: string;
          acquired_date: string;
          quantity: string;
          price: string;
          location_official: string;
          handwritten_note: string;
          is_marked_x: boolean;
          orderNumber: string;
          assetCode: string;
          sapCode: string;
          brandModel: string;
          location: string;
          status: string;
          note: string;
          isMarked: boolean;
        }>;
        checklistItems?: Array<{
          name: string;
          expected: string;
          actual: string;
          qty?: string;
          unit?: string;
          groupName?: string;
          exp: string;
          status: 'COMPLETE' | 'INCOMPLETE' | 'EXPIRED';
          issue: string;
        }>;
        items?: any[];
      } | null = null;

      const cleanedText = stripMarkdownFences(replyText);
      const jsonObjMatch = cleanedText.match(/\{[\s\S]*\}/);
      if (jsonObjMatch) {
        try {
          const parsed = JSON.parse(jsonObjMatch[0]);
          if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
            replyText = parsed.reply.trim();
          }
          if (Array.isArray(parsed.choices)) {
            suggestedChoices = parsed.choices
              .map((c: any) => String(c || '').trim())
              .filter(Boolean)
              .slice(0, 3);
          }
          if (parsed.action && typeof parsed.action === 'object' && typeof parsed.action.type === 'string') {
            const actionType = String(parsed.action.type).trim();
            const rawEqItems = Array.isArray(parsed.action.equipmentItems)
              ? parsed.action.equipmentItems
              : Array.isArray(parsed.action.items) && actionType === 'BULK_IMPORT_EQUIPMENT'
              ? parsed.action.items
              : [];
            const rawChecklistItems = Array.isArray(parsed.action.checklistItems) && parsed.action.checklistItems.length > 0
              ? parsed.action.checklistItems
              : Array.isArray(parsed.action.items) && parsed.action.items.length > 0
              ? parsed.action.items
              : [];

            const normalizedChecklist = rawChecklistItems
              .map((it: any) => {
                const rawName = String(it?.name || it?.itemName || '').trim();
                const rawStatus = String(it?.status || 'COMPLETE').toUpperCase();
                const normStatus: 'COMPLETE' | 'INCOMPLETE' | 'EXPIRED' =
                  rawStatus.includes('EXPIRE')
                    ? 'EXPIRED'
                    : rawStatus.includes('INCOMPLETE') || rawStatus.includes('DEFECT') || rawStatus.includes('LOW')
                    ? 'INCOMPLETE'
                    : 'COMPLETE';
                const rawExp = String(it?.exp || '').trim();
                const normalizedExp =
                  rawExp && rawExp !== '-' ? normalizeServerExpDateToIso(rawExp) || rawExp : '-';
                return {
                  name: rawName,
                  expected: String(it?.expected ?? it?.qty ?? '1').trim() || '1',
                  actual:
                    String(
                      it?.actual ?? (normStatus === 'COMPLETE' ? it?.expected ?? it?.qty ?? '1' : '0')
                    ).trim() || '1',
                  qty: String(it?.qty ?? it?.actual ?? it?.expected ?? '1').trim() || '1',
                  unit: it?.unit ? String(it.unit).trim() : undefined,
                  groupName: it?.groupName ? String(it.groupName).trim() : undefined,
                  exp: normalizedExp,
                  status: normStatus,
                  issue: String(it?.issue || '').trim(),
                };
              })
              .filter((it: any) => it.name.length > 0);

            const inferCatFromText = (txt: string, aiCat?: string): string => {
              const qLower = `${txt} ${aiCat || ''}`.toLowerCase();
              if (/รถพยาบาล|ambulance/.test(qLower)) return 'ambulance';
              if (/รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/.test(txt.toLowerCase())) return 'cart';
              if (/กระเป๋า|ในเป๋า|เข้ากระเป๋า|\bbag\b/.test(txt.toLowerCase())) return 'bag';
              if (/คลังยา|หน้ายา|\bdrug\b/.test(txt.toLowerCase())) return 'drug';
              if (/ครุภัณฑ์|ห้องผ่าตัด|\bequipment\b/.test(txt.toLowerCase())) return 'equipment';
              const c = String(aiCat || '').toLowerCase();
              if (/amb/.test(c)) return 'ambulance';
              if (/cart|รถ/.test(c)) return 'cart';
              if (/drug|ยา/.test(c)) return 'drug';
              if (/eq|room|ครุ/.test(c)) return 'equipment';
              if (/bag|เป๋า/.test(c)) return 'bag';
              return 'bag';
            };
            const resolvedTargetCategory = inferCatFromText(
              `${userText} ${String(parsed.action.targetLocation || '')}`,
              parsed.action.targetCategory
            );

            parsedAction = {
              type: actionType,
              directSave:
                Boolean(parsed.action.directSave) ||
                /เอาใส่|แอด|เพิ่มเข้า|นำเข้า|อัปเดต|อัพเดท|ใส่ใน|ลงระบบ/i.test(userText),
              ...(actionType === 'DIRECT_CATEGORY_IMPORT' || actionType === 'AUTO_FILL_CHECKS'
                ? { targetCategory: resolvedTargetCategory }
                : parsed.action.targetCategory
                ? { targetCategory: String(parsed.action.targetCategory).trim() }
                : {}),
              ...(parsed.action.targetLocation
                ? { targetLocation: String(parsed.action.targetLocation).trim() }
                : {}),
              ...(Array.isArray(parsed.action.mappings)
                ? {
                    mappings: parsed.action.mappings.map((m: any) => ({
                      imageIndex: Number(m?.imageIndex ?? 0),
                      equipmentId: String(m?.equipmentId || '').trim(),
                      orderNumber: String(m?.orderNumber || m?.detectedNumber || '').trim(),
                      detectedNumber: String(m?.detectedNumber || m?.orderNumber || '').trim(),
                      equipmentName: String(m?.equipmentName || '').trim(),
                      unmatched: Boolean(m?.unmatched),
                      reason: m?.reason ? String(m.reason).trim() : undefined,
                    })),
                  }
                : {}),
              ...(rawEqItems.length > 0
                ? {
                    equipmentItems: rawEqItems.map((it: any, idx: number) => {
                      const seqVal = String(it?.seq ?? it?.orderNumber ?? it?.no ?? idx + 1).trim();
                      const assetVal = String(it?.asset_number ?? it?.assetCode ?? it?.code ?? '').trim();
                      const sapVal = String(it?.sap_code ?? it?.sapCode ?? it?.sap ?? '').trim();
                      const brandVal = String(it?.brand_model ?? it?.brandModel ?? it?.spec ?? '').trim();
                      const sourceVal = String(it?.source_budget ?? it?.source ?? '').trim();
                      const dateVal = String(it?.acquired_date ?? it?.date ?? '').trim();
                      const qtyVal = String(it?.quantity ?? it?.qty ?? '1').trim() || '1';
                      const priceVal = String(it?.price ?? '').replace(/,/g, '').trim();
                      const rawLocOfficial = String(it?.location_official ?? it?.location ?? '').trim();
                      const rawNote = String(it?.handwritten_note ?? it?.note ?? '').trim();
                      const rawStatus = String(it?.status || 'ปกติ').trim();
                      const locWithoutWorkingRoom = rawLocOfficial.replace(/ห้องทำงาน/g, '');
                      const combinedStatusNote = `${rawStatus} ${rawNote}`;

                      let normalizedStatus = rawStatus || 'ปกติ';
                      if (/ส่งคืน/.test(`${combinedStatusNote} ${rawLocOfficial}`)) {
                        normalizedStatus = 'ส่งคืน';
                      } else if (
                        /ชำรุด/.test(`${combinedStatusNote} ${rawLocOfficial}`) ||
                        /ไม่ทำงาน/.test(`${combinedStatusNote} ${locWithoutWorkingRoom}`)
                      ) {
                        normalizedStatus = 'ชำรุด';
                      } else if (/เก็บสำรอง|เราเก็บไว้|เราเบิกชื่อ/.test(`${combinedStatusNote} ${rawLocOfficial}`)) {
                        normalizedStatus = 'เก็บสำรอง';
                      } else if (/ให้ยืม/.test(`${combinedStatusNote} ${rawLocOfficial}`)) {
                        normalizedStatus = 'ให้ยืม';
                      } else if (!normalizedStatus || /^ปก/.test(normalizedStatus)) {
                        normalizedStatus = 'ปกติ';
                      }

                      const isMarkedX = Boolean(it?.is_marked_x ?? it?.isMarked);

                      return {
                        seq: seqVal,
                        asset_number: assetVal,
                        sap_code: sapVal,
                        name: String(it?.name || '').trim(),
                        brand_model: brandVal,
                        source_budget: sourceVal,
                        acquired_date: dateVal,
                        quantity: qtyVal,
                        price: priceVal,
                        location_official: rawLocOfficial,
                        handwritten_note: rawNote,
                        is_marked_x: isMarkedX,
                        // Backward-compatible aliases
                        orderNumber: seqVal,
                        assetCode: assetVal,
                        sapCode: sapVal,
                        brandModel: brandVal,
                        location: rawLocOfficial,
                        status: normalizedStatus,
                        note: rawNote,
                        isMarked: isMarkedX || Boolean(rawNote),
                      };
                    }),
                  }
                : {}),
              ...(normalizedChecklist.length > 0
                ? {
                    checklistItems: normalizedChecklist,
                    items: normalizedChecklist,
                  }
                : {}),
            };
          }
        } catch {
          // Keep cleaned plain text if not valid JSON
        }
      }

      // Rescue Best-Effort OCR pass if attachment was a checklist/table import command and primary response returned empty items
      const extractedChecklistCount = Array.isArray(parsedAction?.checklistItems)
        ? parsedAction.checklistItems.length
        : Array.isArray(parsedAction?.items)
        ? parsedAction.items.length
        : 0;
      if (hasAttachments && isChecklistImportCommand && extractedChecklistCount === 0) {
        try {
          const rescueSchema = {
            type: Type.OBJECT,
            properties: {
              targetCategory: {
                type: Type.STRING,
                description: 'cart, ambulance, bag, drug, หรือ equipment',
              },
              targetLocation: {
                type: Type.STRING,
                description: 'รถฉุกเฉิน, รถพยาบาลฉุกเฉิน, กระเป๋าฉุกเฉิน, คลังยา, หรือ ครุภัณฑ์',
              },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    expected: { type: Type.STRING },
                    actual: { type: Type.STRING },
                    unit: { type: Type.STRING },
                    groupName: { type: Type.STRING },
                    exp: { type: Type.STRING },
                    status: { type: Type.STRING },
                  },
                  required: ['name'],
                },
              },
            },
            required: ['items'],
          };

          const rescuePrompt = `รูปภาพที่แนบมาอาจวางตะแคงซ้าย ตะแคงขวา หรือกลับหัว ให้ประมวลผลและอ่านข้อความในตารางตามแนวตัวหนังสือจริงโดยอัตโนมัติ ห้ามปฏิเสธการอ่านหรือไล่ให้ผู้ใช้ไปหมุนภาพเองเด็ดขาด

คำสั่งผู้ใช้: "${userText || 'สแกนตารางนำเข้าข้อมูล'}"
ให้สกัดรายการยา/เวชภัณฑ์/อุปกรณ์ **ทุกแถวที่พออ่านได้** จากทุกแผ่นภาพแบบ Best-Effort (ห้ามเว้นแผ่นและห้ามข้ามแถวแม้บางคอลัมน์ว่าง):
- name: ชื่อรายการ (รวมขนาด/เบอร์/ความแรง)
- expected / actual: จำนวนในตาราง (ถ้าว่างให้ใส่ "1")
- exp: วันหมดอายุเป็น ค.ศ. YYYY-MM-DD (แปลง พ.ศ. 2 หลัก 69=2569=2026, 70=2570=2027, 71=2571=2028, 72=2572=2029) ถ้าไม่มีใส่ "-"
- status: COMPLETE, INCOMPLETE หรือ EXPIRED`;

          const rescueResp = await withAbortTimeout(65000, (rescueSignal) =>
            aiClient.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: [
                {
                  role: 'user',
                  parts: [
                    ...parsedAttachmentParts.flatMap((p) => [
                      { text: `[IMAGE index=${p.index}]` },
                      { inlineData: p.inlineData },
                    ]),
                    { text: rescuePrompt },
                  ],
                },
              ],
              config: {
                abortSignal: rescueSignal,
                maxOutputTokens: 32768,
                mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
                responseMimeType: 'application/json',
                responseSchema: rescueSchema,
                thinkingConfig: { thinkingBudget: 0 },
              },
            })
          );

          const rescueRaw = stripMarkdownFences(rescueResp?.text || '{}');
          const rescueMatch = rescueRaw.match(/\{[\s\S]*\}/);
          const rescueJson = JSON.parse(rescueMatch ? rescueMatch[0] : rescueRaw);
          const rescueRows = Array.isArray(rescueJson?.items) ? rescueJson.items : [];
          const cleanRescueRows = rescueRows
            .map((it: any) => {
              const nameStr = String(it?.name || '').trim();
              if (!nameStr) return null;
              const rawExp = String(it?.exp || '').trim();
              const normExp =
                rawExp && rawExp !== '-' ? normalizeServerExpDateToIso(rawExp) || rawExp : '-';
              const rawSt = String(it?.status || 'COMPLETE').toUpperCase();
              const st: 'COMPLETE' | 'INCOMPLETE' | 'EXPIRED' = rawSt.includes('EXPIRE')
                ? 'EXPIRED'
                : rawSt.includes('INCOMPLETE') || rawSt.includes('DEFECT') || rawSt.includes('LOW')
                ? 'INCOMPLETE'
                : 'COMPLETE';
              const expVal = String(it?.expected || it?.qty || '1').trim() || '1';
              const actVal = String(it?.actual || expVal).trim() || expVal;
              return {
                name: nameStr,
                expected: expVal,
                actual: actVal,
                qty: actVal,
                unit: it?.unit ? String(it.unit).trim() : undefined,
                groupName: it?.groupName ? String(it.groupName).trim() : undefined,
                exp: normExp,
                status: st,
                issue: '',
              };
            })
            .filter(Boolean) as any[];

          if (cleanRescueRows.length > 0) {
            const qLower = `${userText} ${String(rescueJson?.targetLocation || '')} ${String(
              rescueJson?.targetCategory || ''
            )}`.toLowerCase();
            const rescueCat = /รถพยาบาล|ambulance/.test(qLower)
              ? 'ambulance'
              : /รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/.test(userText.toLowerCase()) ||
                /cart|รถ/.test(String(rescueJson?.targetCategory || '').toLowerCase())
              ? 'cart'
              : /กระเป๋า|ในเป๋า|เข้ากระเป๋า|\bbag\b/.test(userText.toLowerCase()) ||
                /bag|เป๋า/.test(String(rescueJson?.targetCategory || '').toLowerCase())
              ? 'bag'
              : /คลังยา|หน้ายา|\bdrug\b/.test(userText.toLowerCase()) ||
                /drug|ยา/.test(String(rescueJson?.targetCategory || '').toLowerCase())
              ? 'drug'
              : /ครุภัณฑ์|ห้องผ่าตัด|\bequipment\b/.test(userText.toLowerCase()) ||
                /eq|room|ครุ/.test(String(rescueJson?.targetCategory || '').toLowerCase())
              ? 'equipment'
              : 'bag';

            parsedAction = {
              type: 'DIRECT_CATEGORY_IMPORT',
              directSave: true,
              targetCategory: rescueCat,
              targetLocation: String(rescueJson?.targetLocation || '').trim() || undefined,
              checklistItems: cleanRescueRows,
              items: cleanRescueRows,
            };
            replyText = `อ่านข้อมูลจากภาพเรียบร้อยแล้วค่ะ พบทั้งหมด ${cleanRescueRows.length} รายการ กำลังนำเข้าสู่ระบบให้นะคะ ✨🌸`;
          }
        } catch (rescueErr: any) {
          console.info('[AuraChat] Rescue OCR pass note:', rescueErr?.message || rescueErr);
        }
      }

      if (!suggestedChoices.length) {
        const choicesDelimiterMatch = replyText.match(/(?:===CHOICES===|---CHOICES---|\[CHOICES\])([\s\S]*)$/i);
        if (choicesDelimiterMatch) {
          const rawChoices = choicesDelimiterMatch[1]
            .split('\n')
            .map((line: string) => line.replace(/^[-*•\d.)\]\s]+/, '').trim())
            .filter((line: string) => line.length > 0 && !line.startsWith('==='));
          if (rawChoices.length > 0) {
            suggestedChoices = rawChoices.slice(0, 3);
            replyText = replyText.substring(0, choicesDelimiterMatch.index).trim();
          }
        }
      }

      if (primaryCall) {
        const fnName = primaryCall.name;
        const fnArgs = (primaryCall.args as any) || {};
        if (fnName === 'delete_specific_items') {
          suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '💼 เปิดกระเป๋าฉุกเฉิน', '🚑 เปิดรถพยาบาลฉุกเฉิน'];
        } else if (fnName === 'delete_all_items' || fnName === 'delete_all_equipment' || fnName === 'clear_category_items' || fnName === 'clearTargetInventory') {
          suggestedChoices = ['🏥 เปิดภาพรวมครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)', '💊 เช็กสต็อกคลังยาวิสัญญี'];
        } else if (fnName === 'add_new_item') {
          suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '🏥 เปิดภาพรวมครุภัณฑ์', '💼 เปิดกระเป๋าฉุกเฉิน'];
        } else if (fnName === 'resetChecklist') {
          suggestedChoices = ['🚨 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน', '🚑 ตรวจเช็กรถพยาบาลฉุกเฉิน'];
        } else if (fnName === 'navigate_or_export' || fnName === 'navigateToPage' || fnName === 'navigate_app') {
          const page = String(fnArgs.page || fnArgs.targetView || '');
          if (page.includes('cart')) {
            suggestedChoices = ['📸 สแกนใบตรวจเช็กรถ', '✅ เช็กครบทุกรายการในรถ', '💊 ตรวจยาวิสัญญี'];
          } else if (page.includes('ambulance')) {
            suggestedChoices = ['✅ เช็กครบรถพยาบาล', '💼 ไปหน้ากระเป๋าฉุกเฉิน', '📋 สรุปส่งเวร (Shift Handover)'];
          } else if (page.includes('bag')) {
            suggestedChoices = ['📸 สแกนใบตรวจเช็กกระเป๋า', '✅ เช็กครบทุกรายการในกระเป๋า', '🚨 ไปหน้ารถฉุกเฉิน'];
          } else if (page.includes('drug')) {
            suggestedChoices = ['⚠️ สรุปยาใกล้หมดอายุ', '📦 เช็กสต็อก Adrenaline', '📋 สรุปส่งเวร (Shift Handover)'];
          } else {
            suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '🚨 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'];
          }
          if (fnName === 'navigate_app' || fnName === 'navigate_or_export') {
            replyText = replyText || `กำลังดำเนินการเปิดหน้าที่ต้องการให้แล้วค่ะ ✨🌸`;
          }
        } else if (fnName === 'auditPaperChecklist') {
          suggestedChoices = ['📸 ถ่ายรูปหรือแนบภาพใบตรวจเช็ค', '🚨 ไปหน้ารถฉุกเฉิน', '💼 ไปหน้ากระเป๋าฉุกเฉิน'];
        } else if (fnName === 'generateShiftHandover') {
          suggestedChoices = ['⚠️ สรุปยาใกล้หมดอายุ', '🚨 ไปหน้ารถฉุกเฉิน', '💼 ไปหน้ากระเป๋าฉุกเฉิน'];
        } else if (
          fnName === 'batch_update_items' ||
          fnName === 'update_item_expiry' ||
          fnName === 'update_specific_item' ||
          fnName === 'updateInventoryItem' ||
          fnName === 'update_item_status' ||
          fnName === 'update_equipment_or_drug_status'
        ) {
          suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '💊 ตรวจสอบคลังยา', '🏥 เปิดภาพรวมครุภัณฑ์'];
        } else if (fnName === 'save_ward_memory') {
          suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '💼 เปิดกระเป๋าฉุกเฉิน', '🚨 เปิดรถฉุกเฉิน'];
        } else if (fnName === 'create_restock_requisition') {
          suggestedChoices = ['💊 เปิดหน้าคลังยา', '📋 สรุปส่งเวร (Shift Handover)', '⚠️ สรุปยาใกล้หมดอายุ'];
        } else if (fnName === 'attach_photos_by_number') {
          parsedAction = {
            type: 'MATCH_EQUIPMENT_PHOTOS',
            mappings: Array.isArray(fnArgs.mappings) ? fnArgs.mappings : [],
          };
          replyText = replyText || 'น้องออร่าได้วิเคราะห์และจับคู่รูปภาพกับครุภัณฑ์ตามลำดับให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['💾 บันทึกรูปภาพทั้งหมด', '🔍 เช็กครุภัณฑ์ที่ยังขาดรูป', '🏥 เปิดดูหน้าครุภัณฑ์'];
        } else if (fnName === 'import_equipment_from_table') {
          replyText = replyText || 'น้องออร่าเตรียมนำเข้าครุภัณฑ์จากตารางให้แล้วค่ะ ✨🌸';
          suggestedChoices = ['📋 ตรวจสอบรายการ', '🏥 เปิดดูหน้าครุภัณฑ์'];
        } else if (fnName === 'manage_inventory') {
          replyText = replyText || 'ดำเนินการจัดการคลังข้อมูลให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['เช็กของหมดอายุ & ขาดรูป', 'สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'];
        } else if (fnName === 'manage_images') {
          replyText = replyText || 'อัปเดตรูปภาพในระบบให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['เช็กของหมดอายุ & ขาดรูป', '🏥 เปิดดูหน้าครุภัณฑ์', 'สรุปความพร้อมทั้งวอร์ด'];
        } else if (fnName === 'manage_checks') {
          replyText = replyText || 'บันทึกผลการตรวจเช็กให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['เปิดพรีวิวรายงาน PDF', 'สรุปความพร้อมทั้งวอร์ด', 'เช็กของหมดอายุ & ขาดรูป'];
        } else if (fnName === 'system_control') {
          replyText = replyText || 'ดำเนินการตั้งค่าระบบให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['สรุปความพร้อมทั้งวอร์ด', 'เช็กของหมดอายุ & ขาดรูป', 'เปิดพรีวิวรายงาน PDF'];
        } else if (fnName === 'admin_and_recovery') {
          replyText = replyText || 'ดำเนินการตรวจสอบสิทธิ์และระบบกู้คืนข้อมูลเรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['เปิดศูนย์หลังบ้าน Admin', 'เช็กของหมดอายุ & ขาดรูป', 'สรุปความพร้อมทั้งวอร์ด'];
        } else if (fnName === 'ward_analytics') {
          replyText = replyText || 'สรุปผลการวิเคราะห์ความพร้อมของวอร์ดให้เรียบร้อยแล้วค่ะ ✨🌸';
          suggestedChoices = ['สรุปส่งเวร (Shift Handover)', 'ติ๊กผ่านตัวที่เหลือให้หมด', 'เปิดพรีวิวรายงาน PDF'];
        }
      } else if (!parsedAction) {
        // Strip stray JSON action wrapper if any and avoid static canned refusal strings
        replyText = replyText.trim() || 'น้องออร่าพร้อมช่วยดำเนินการให้ค่ะ พี่พยาบาลบอกรายการหรือหมวดหมู่เพิ่มเติมได้เลยนะคะ ✨🌸';
      }

      if (!suggestedChoices.length) {
        suggestedChoices = ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'];
      }

      return res.json({
        success: true,
        text: replyText,
        reply: replyText,
        suggestedChoices,
        action: parsedAction,
        functionCall: primaryCall ? { name: primaryCall.name, args: primaryCall.args } : null,
        functionCalls: functionCalls || [],
        groundingMetadata: rawGrounding,
        sources: groundingSources,
      });
    } catch (err: any) {
      console.error('[AuraChat] Unexpected server error:', err?.message || err);
      return res.json({
        success: false,
        isQuotaExceeded: false,
        error: 'API_ERROR',
        message: '🙏 ขออภัยค่ะ เกิดข้อขัดข้องระหว่างการสื่อสารกับระบบ AI กรุณาลองใหม่อีกครั้งนะคะ ✨🌸',
      });
    }
  });

  return router;
}
