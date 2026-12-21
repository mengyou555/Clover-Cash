package com.clovercash.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The same wordings as kplusIncome.test.ts, makeNotification.test.ts and scbNotification.test.ts. */
public class MoneyInTest {
    @Test
    public void readsKPlus() {
        assertEquals(125050, MoneyIn.satang(KPlusNotificationListener.KPLUS, "รายการเงินเข้า", "บัญชี xxx-x-x1234-x  จำนวนเงิน 1,250.50 บาท  วันที่ 28 ต.ค. 69  15:22 น."));
        assertEquals(10000, MoneyIn.satang(KPlusNotificationListener.KPLUS, "เงินเข้า", "จาก นาย สมชาย ใจดี  จำนวนเงิน 100.00 บาท"));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.KPLUS, "รายการโอน/ถอน", "บัญชี xxx-x-x1234-x  จำนวนเงิน 50.00 บาท  วันที่ 28 ต.ค. 69  15:22 น."));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.KPLUS, "โปรโมชั่น", "รับเงินคืน 5% เมื่อจ่ายด้วย K PLUS"));
    }

    @Test
    public void readsMake() {
        assertEquals(10, MoneyIn.satang(KPlusNotificationListener.MAKE, "💰 คุณได้รับเงิน ฿0.10", "จาก นาย สมชาย ใจดี ด้วย ธนาคารกสิกรไทย"));
        assertEquals(125050, MoneyIn.satang(KPlusNotificationListener.MAKE, "💰 คุณได้รับเงิน ฿1,250.50", "จาก สมชาย ใจดี"));
        assertEquals(10000, MoneyIn.satang(KPlusNotificationListener.MAKE, "เงินเข้า", "จำนวน 100.00 บาท จาก นาย ก"));
        assertEquals(8000, MoneyIn.satang(KPlusNotificationListener.MAKE, "💸 สมชาย โอนให้คุณ ฿80.00", ""));
    }

    @Test
    public void ignoresOtherMakeNotifications() {
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.MAKE, "💸 คุณโอน ฿600.00", "ให้ สมชาย; "));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.MAKE, "รับเงินคืน ฿50.00", "เมื่อใช้ครบ"));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.MAKE, "ชวนเพื่อนรับเงิน ฿50", ""));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.MAKE, "ย้ายเงินเข้า Cloud Pocket ฿500.00", ""));
        assertEquals(0, MoneyIn.satang(KPlusNotificationListener.MAKE, "สมชาย ขอเงินคุณ ฿500.00", ""));
    }

    @Test
    public void readsScb() {
        String scb = KPlusNotificationListener.SCB;
        assertEquals(125050, MoneyIn.satang(scb, "เงินเข้า", "จำนวน 1,250.50 บาท เข้าบัญชี x1234"));
        assertEquals(8500, MoneyIn.satang(scb, "SCB EASY", "คุณได้รับเงิน 85.00 บาท จาก นาย สมชาย ใจดี เข้าบัญชี x1234"));
        assertEquals(10000, MoneyIn.satang(scb, "แจ้งเตือน", "มีเงินโอนเข้าบัญชี x1234 ฿100.00"));
        assertEquals(50000, MoneyIn.satang(scb, "SCB", "เงินเข้า 500.00 บ. บ/ช x1234 ใช้ได้ 9,234.00 บ."));
        assertEquals(0, MoneyIn.satang(scb, "โอนเงินสำเร็จ", "โอนเงินเข้าบัญชี นาย ก 500.00 บาท"));
        assertEquals(0, MoneyIn.satang(scb, "เงินออก", "500.00 บาท จากบัญชี x1234"));
        assertEquals(0, MoneyIn.satang(scb, "สินเชื่อพร้อมใช้", "รับเงินทันที 50,000.00 บาท"));
        assertEquals(0, MoneyIn.satang(scb, "เงินเข้า", "100.00 บาท และ 200.00 บาท"));
    }

    @Test
    public void phrases() {
        assertEquals("เงินเข้า 85 บาท", MoneyIn.phrase(8500));
        assertEquals("เงินเข้า 1250 บาท 50 สตางค์", MoneyIn.phrase(125050));
        assertEquals("เงินเข้า 10 สตางค์", MoneyIn.phrase(10));
    }
}
