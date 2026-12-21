package com.clovercash.app;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the amount from a bank's "money in" notification, for the spoken announcement. The app itself
 * isn't running then, so this repeats the rules of src/lib/kplusIncome.ts,
 * src/lib/makeNotification.ts and src/lib/scbNotification.ts: keep them the same, or an amount is spoken but not recorded.
 */
final class MoneyIn {
    private static final int I = Pattern.CASE_INSENSITIVE;

    private static final Pattern KPLUS_IN = Pattern.compile("เงินเข้า|รับเงิน|รับโอน|โอนเข้า|received|deposit", I);
    private static final Pattern KPLUS_OUT = Pattern.compile("โอน\\s*/\\s*ถอน|ถอนเงิน|โอนออก|ชำระ|จ่าย|withdraw|payment", I);
    private static final Pattern KPLUS_AMOUNT = Pattern.compile("จำนวนเงิน\\s*([\\d,]+(?:\\.\\d{1,2})?)\\s*บาท");

    private static final Pattern MAKE_IN = Pattern.compile(
        "ได้รับ(?:เงิน|โอน|ยอด)|คุณได้รับ|เงินเข้า|รับเงิน|รับโอน|โอนเข้า|โอน(?:เงิน)?(?:มา)?(?:ให้|หา)คุณ|received|sent you|deposit", I);
    private static final Pattern MAKE_OUT = Pattern.compile(
        "คุณ(?:ได้)?(?:โอน|จ่าย|ชำระ|ถอน|เติม)|ถอนเงิน|โอนออก|ชำระ|จ่าย|you(?:'ve| have)? (?:sent|paid|transferred)|withdraw|payment", I);
    private static final Pattern MAKE_NOT_INCOME = Pattern.compile(
        "เงินคืน|cash\\s?back|ย้ายเงิน|pocket|พ็อกเก็ต|กระเป๋า|สูงสุด|คูปอง|ลุ้น|ขอเงิน|เรียกเก็บ|ไม่สำเร็จ|fail", I);
    private static final Pattern MAKE_AMOUNT = Pattern.compile("฿\\s*([\\d,]+\\.\\d{2})(?!\\d)");

    private static final Pattern SCB_IN = Pattern.compile(
        "เงินเข้า|เข้าบัญชี|ได้รับ(?:เงิน|โอน|ยอด)|รับเงิน|รับโอน|โอนเข้า|โอน(?:เงิน)?(?:มา)?(?:ให้|หา)คุณ|received|deposit|incoming", I);
    private static final Pattern SCB_OUT = Pattern.compile(
        "เงินออก|ถอน|โอนออก|หักบัญชี|ชำระ|จ่าย|เติมเงิน|สำเร็จ|โอนเงิน(?:ไป|เข้า|ให้(?!คุณ))|โอน(?:ไป|ให้(?!คุณ))|คุณ(?:ได้)?โอน|withdraw|payment|paid|transferred", I);
    private static final Pattern SCB_NOT_INCOME = Pattern.compile(
        "เงินคืน|cash\\s?back|สูงสุด|คูปอง|ลุ้น|ขอเงิน|เรียกเก็บ|fail|สินเชื่อ|กู้|โปรโมชั|รับสิทธิ์|พอยต์|point", I);
    private static final Pattern SCB_BALANCE = Pattern.compile(
        "(?:คงเหลือ|ใช้ได้|ยอดเงินในบัญชี|available|balance)[^\\d]{0,30}[\\d,]+(?:\\.\\d+)?", I);
    private static final Pattern SCB_AMOUNT = Pattern.compile(
        "(?:฿|THB)\\s*([\\d,]+\\.\\d{2})(?!\\d)|([\\d,]+\\.\\d{2})\\s*(?:บาท|บ\\.|THB|฿)|(?:เงินเข้า|รับเงิน|รับโอน|โอนเข้า)\\s*([\\d,]+\\.\\d{2})(?!\\d)", I);

    private static final Pattern AMOUNT = Pattern.compile("([\\d,]+\\.\\d{2})\\s*(?:บาท|THB)", I);

    private MoneyIn() {}

    /** The amount in satang, or 0 when the notification isn't clearly money coming in. */
    static long satang(String app, String title, String text) {
        String all = title + "\n" + text;
        if (KPlusNotificationListener.SCB.equals(app)) {
            if (!SCB_IN.matcher(all).find() || SCB_OUT.matcher(all).find() || SCB_NOT_INCOME.matcher(all).find()) return 0;
            Set<Long> amounts = new HashSet<>();
            Matcher m = SCB_AMOUNT.matcher(SCB_BALANCE.matcher(all).replaceAll(" "));
            while (m.find()) amounts.add(toSatang(m.group(1) != null ? m.group(1) : m.group(2) != null ? m.group(2) : m.group(3)));
            return amounts.size() == 1 ? amounts.iterator().next() : 0;
        }
        if (KPlusNotificationListener.MAKE.equals(app)) {
            if (!MAKE_IN.matcher(all).find() || MAKE_OUT.matcher(title).find() || MAKE_NOT_INCOME.matcher(all).find()) return 0;
            return amount(all, MAKE_AMOUNT, AMOUNT);
        }
        if (!KPLUS_IN.matcher(all).find() || KPLUS_OUT.matcher(title).find()) return 0;
        return amount(text, KPLUS_AMOUNT, AMOUNT);
    }

    private static long amount(String s, Pattern... patterns) {
        for (Pattern p : patterns) {
            Matcher m = p.matcher(s);
            if (m.find()) return toSatang(m.group(1));
        }
        return 0;
    }

    private static long toSatang(String amount) {
        try {
            return new BigDecimal(amount.replace(",", "")).movePointRight(2).longValueExact();
        } catch (ArithmeticException | NumberFormatException e) {
            return 0;
        }
    }

    /** "เงินเข้า 85 บาท 50 สตางค์": no thousands commas, which a voice may read as pauses. */
    static String phrase(long satang) {
        long baht = satang / 100;
        long rest = satang % 100;
        StringBuilder s = new StringBuilder("เงินเข้า");
        if (baht > 0 || rest == 0) s.append(' ').append(baht).append(" บาท");
        if (rest > 0) s.append(' ').append(rest).append(" สตางค์");
        return s.toString();
    }
}
