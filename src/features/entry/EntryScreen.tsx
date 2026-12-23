import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Coins, Link2, Receipt, Repeat, Star, Tag as TagIcon, Trash2, Wallet, X, Zap, type LucideIcon } from 'lucide-react';
import { ItemAvatar } from '../../components/Icon';
import { BottomSheet } from '../../components/BottomSheet';
import { Numpad } from '../../components/numpad/Numpad';
import { FIT_INPUT, fitText } from '../../lib/fit';
import { groupDigits } from '../../lib/money';
import { db } from '../../db/db';
import { useAccountBalance, useEntryTemplates, useRecentNotes } from '../../db/queries';
import { addFavorite, favoriteUsable, findFavorite, removeFavorite } from '../../db/favorites';
import { choiceFromRule, createRule, runDueRules, updateRule, type RepeatChoice } from '../../db/recurring';
import { useSettings } from '../../db/settings';
import { accountForBank, findSlipEntry, lastEntryForParty, lastPaymentFor, makeAccount } from '../../db/slips';
import { addTransaction, getAccountBalance, updateTransaction, type NewTransaction } from '../../db/transactions';
import type { Account, Category, Favorite, FavoriteTemplate, RecurringRule, Transaction, TransactionType } from '../../db/types';
import { useT } from '../../i18n';
import { pushBack } from '../../lib/backStack';
import { KPLUS_CATEGORY } from '../../lib/kplusIncome';
import { signedAmount } from '../../lib/ledger';
import { formatBaht, satangToInput, toSatang } from '../../lib/money';
import { slipKey, slipWarnings, type SlipWarning, isKBankSlip, isMakeSlip } from '../../lib/slip/check';
import { counterparty, isTopUp, receiverOf, slipDateTime } from '../../lib/slip/parse';
import type { SlipReading } from '../../lib/slip/readSlip';
import type { EntryTemplate } from '../../lib/templates';
import { categoryLabel, orderCategories } from '../../lib/categories';
import { DateTimeField } from './DateTimeField';
import { TagPickerSheet } from './TagPickerSheet';
import { FavoritesSheet } from './FavoritesSheet';
import { NoteInput } from './NoteInput';
import { randomPlaceholder, TYPE_TABS } from './entryConfig';
import { PickerSheet, type PickerItem } from './PickerSheet';
import { repeatLabel, RepeatSheet } from './RepeatSheet';
import { CheckMark, SlipBusy, SlipButton, SlipCard } from './SlipReader';

type Direction = 'increase' | 'decrease';

const isPL = (t: TransactionType) => t === 'income' || t === 'expense';


/** Accounts split into สินทรัพย์ / หนี้สิน picker sections. */
const groupAccounts = (list: Account[], t: ReturnType<typeof useT>) =>
  [
    { title: t('assets'), items: list.filter((a) => a.kind === 'asset') },
    { title: t('liabilities'), items: list.filter((a) => a.kind === 'liability') },
  ].filter((g) => g.items.length);

/** Ticks every 30s so an untouched date field shows the current time. */
function useNow(enabled: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [enabled]);
  return now;
}

interface EntryScreenProps {
  /** Pre-filled amount, e.g. a digit typed on the Home screen. */
  initialAmount?: string;
  /** When set, the screen edits this entry instead of creating a new one. */
  editing?: Transaction;
  onClose: () => void;
  /** Called with a short summary for the toast; the parent closes the screen. */
  onSaved: (summary: string) => void;
  /** Edit mode only. */
  onDelete?: (tx: Transaction) => void;
  /** When set, the screen edits this recurring rule (its future entries) instead. */
  editingRule?: RecurringRule;
  onDeleteRule?: (rule: RecurringRule) => void;
  onError: (message: string) => void;
  /** A slip image shared from another app (e.g. a bank app): read it as soon as the screen opens. */
  slipFile?: File;
  /** A slip already read (from the auto-import inbox): filled in when the screen opens. */
  slipReading?: SlipReading;
  /** The slip card's X: the inbox entry is thrown away. */
  onSlipDiscard?: () => void;
}

/** A bank slip read into a new entry: what it said, its key (to spot repeats) and its red flags. */
interface SlipState {
  reading: SlipReading;
  key?: string;
  warnings: SlipWarning[];
}

export function EntryScreen({
  initialAmount = '', editing, editingRule, onClose, onSaved, onDelete, onDeleteRule, onError, slipFile, slipReading, onSlipDiscard,
}: EntryScreenProps) {
  const t = useT();
  const { cashAccountId, hiddenBalanceAccountIds, favorites } = useSettings();
  /** What's being edited, as a transaction-shaped source (a rule's template has the same fields). */
  const source = editing ?? editingRule?.template;
  const isEdit = !!source;
  const [type, setType] = useState<TransactionType>(source?.type ?? 'expense');
  const [amount, setAmount] = useState(source ? satangToInput(source.amount) : initialAmount);
  const [interestAmount, setInterestAmount] = useState(source?.interestAmount ? satangToInput(source.interestAmount) : '');
  const [interestCategoryId, setInterestCategoryId] = useState(
    source?.type === 'debt_payment' && source.interestAmount ? source.categoryId : undefined,
  );
  const [tipAmount, setTipAmount] = useState(editing?.tipAmount ? satangToInput(editing.tipAmount) : '');
  const [tipEnabled, setTipEnabled] = useState(!!editing?.tipAmount);
  const [tipAskOpen, setTipAskOpen] = useState(false);
  const [tipEntryPending, setTipEntryPending] = useState(false);
  const [amountTarget, setAmountTarget] = useState<'amount' | 'tip' | 'interest'>('amount');
  /** The number keys show only while an amount is being typed: tap an amount to open, tap elsewhere or Back to close. */
  const [padOpen, setPadOpen] = useState(false);
  useEffect(() => (padOpen ? pushBack(() => setPadOpen(false)) : undefined), [padOpen]);
  const editAmount = (target: 'amount' | 'tip' | 'interest') => {
    setAmountTarget(target);
    setPadOpen(true);
  };
  const [selectedId, setSelectedId] = useState(source && (isPL(source.type) ? source.categoryId : source.accountId));
  const [linkedAccountId, setLinkedAccountId] = useState(source && isPL(source.type) ? source.accountId : undefined);
  const [direction, setDirection] = useState<Direction>(source?.direction ?? 'increase');
  /** null = "now" (follows the clock until the user edits it). */
  const [datetime, setDatetime] = useState<number | null>(editing?.datetime ?? null);
  const [note, setNote] = useState(source?.note ?? '');
  const [tagIds, setTagIds] = useState<string[]>(source?.tagIds ?? []);
  const [placeholder, setPlaceholder] = useState(() => randomPlaceholder(source?.type ?? 'expense', t.lang));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [interestCategoryOpen, setInterestCategoryOpen] = useState(false);
  /** Payment method; undefined = the default (Cash for new entries). */
  const [paymentId, setPaymentId] = useState<string | undefined>(source?.paymentAccountId);
  const [paySheetOpen, setPaySheetOpen] = useState(false);
  /** New entries: optionally create a rule on save. Rule mode: the rule's schedule. */
  const [repeat, setRepeat] = useState<RepeatChoice | null>(
    editingRule ? choiceFromRule(editingRule) : null,
  );
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const closeFavorites = useCallback(() => setFavoritesOpen(false), []);
  /** Save was pressed without a category: the picker opens; saving still waits for the user. */
  const [, setPendingSave] = useState(false);
  const saving = useRef(false);
  /** The payment method was picked by hand: automatic guesses leave it alone. */
  const paymentPicked = useRef(false);
  /** Where a sideways swipe (to switch รายรับ / รายจ่าย / โอนย้าย) started. */
  const swipe = useRef<{ x: number; y: number } | undefined>(undefined);
  /** A category was just picked: once the payment method is chosen, save if Save was already pressed. */
  const afterPay = useRef<{ item: Category | Account; linkedId?: string; save: boolean } | undefined>(undefined);
  const [slip, setSlip] = useState<SlipState>();
  /** A slip being read: progress 0–1 and a preview of the image. */
  const [slipBusy, setSlipBusy] = useState<{ progress: number; preview: string }>();
  const slipAbort = useRef<AbortController | undefined>(undefined);
  const slipInput = useRef<HTMLInputElement>(null);
  /** Values the slip reader wasn't sure of, marked until the user changes them. */
  const [doubt, setDoubt] = useState({ amount: false, datetime: false });
  /** A top-up is being saved: waiting for "count it as an expense?". */
  const [topUpAsk, setTopUpAsk] = useState<{ item: Category | Account; linkedId?: string; paymentId?: string }>();

  // The placeholder follows a language switch.
  const typeRef = useRef(type);
  typeRef.current = type;
  useEffect(() => setPlaceholder((p) => randomPlaceholder(typeRef.current, t.lang, p)), [t.lang]);

  const now = useNow(datetime === null);

  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []);
  const accounts = useLiveQuery(() => db.accounts.orderBy('order').toArray(), []);
  const tags = useLiveQuery(() => db.tags.orderBy('order').toArray(), []) ?? [];

  const effectivePaymentIdNow = paymentId ?? (isEdit ? undefined : cashAccountId || undefined);
  const effectivePaymentId = effectivePaymentIdNow;

  const items: (Category | Account)[] = useMemo(() => {
    // Transfer: the To account can be any asset/liability except the From one.
    if (type === 'transfer') {
      return (accounts ?? []).filter((a) => a.id !== effectivePaymentId && (!a.archived || a.id === selectedId));
    }
    if (type === 'debt_payment') {
      return (accounts ?? []).filter((a) => a.kind === 'liability' && (!a.archived || a.id === selectedId));
    }
    if (isPL(type)) {
      // Keep an archived category visible if the entry being edited still uses it.
      const visible = (categories ?? []).filter(
        (category) => category.kind === type && !category.system && (!category.archived || category.id === selectedId)
          && !(type === 'income' && category.name === 'ทิป' && category.id !== selectedId),
      );
      return orderCategories(visible);
    }
    return (accounts ?? []).filter(
      (account) => account.kind === type && (!account.archived || account.id === selectedId),
    );
  }, [type, categories, accounts, selectedId, effectivePaymentId]);
  const categoryMap = useMemo(
    () => new Map((categories ?? []).map((category) => [category.id, category])),
    [categories],
  );
  const accountMap = useMemo(() => new Map((accounts ?? []).map((account) => [account.id, account])), [accounts]);
  const pickerItems = useMemo(
    () => items.map((item) => {
      if (!isPL(type)) return item;
      const category = categoryMap.get(item.id);
      const parent = category?.parentId ? categoryMap.get(category.parentId) : undefined;
      return parent ? { ...item, parentName: t.display(parent.name) } : item;
    }),
    [items, type, categoryMap, t],
  );
  const interestCategoryItems = useMemo(
    () => orderCategories((categories ?? []).filter((category) =>
      category.kind === 'expense' && !category.system && (!category.archived || category.id === interestCategoryId),
    )).map((category) => {
      const parent = category.parentId ? categoryMap.get(category.parentId) : undefined;
      return parent ? { ...category, parentName: t.display(parent.name) } : category;
    }),
    [categories, categoryMap, interestCategoryId, t],
  );

  const tab = TYPE_TABS.find((x) => x.type === type)!;
  // Income, Expense, Transfer at the top. A legacy asset/liability entry opened from History keeps its tab.
  const visibleTabs = TYPE_TABS.filter((x) => isPL(x.type) || x.type === 'transfer' || x.type === 'debt_payment' || x.type === source?.type);
  const selected = items.find((i) => i.id === selectedId);
  const selectedCategory = isPL(type) ? categories?.find((category) => category.id === selectedId) : undefined;
  const interestCategory = interestCategoryId ? categoryMap.get(interestCategoryId) : undefined;
  const selectedLabel = selectedCategory
    ? categoryLabel(selectedCategory, categoryMap, t.display)
    : selected && t.display(selected.name);
  const linkedAccount = accounts?.find((a) => a.id === linkedAccountId);

  const paymentAccount = accounts?.find((a) => a.id === effectivePaymentId);
  const paymentGroups = useMemo(
    () => groupAccounts((accounts ?? []).filter((a) =>
      (type !== 'debt_payment' || a.kind === 'asset') && (!a.archived || a.id === effectivePaymentId),
    ), t),
    [accounts, effectivePaymentId, type, t],
  );
  const toGroups = useMemo(
    () => (type === 'transfer' ? groupAccounts(items as Account[], t) : undefined),
    [type, items, t],
  );
  const linkedBalance = useAccountBalance(linkedAccountId);
  const templates = useEntryTemplates(type);
  // Note history: this category's notes first, then the rest of this entry type's.
  const categoryNotes = useRecentNotes(type, isPL(type) ? selectedId : undefined, 30);
  const typeNotes = useRecentNotes(type, undefined, 50);
  const noteHistory = useMemo(
    () => [...new Set([...(categoryNotes ?? []), ...(typeNotes ?? [])])],
    [categoryNotes, typeNotes],
  );
  const satang = toSatang(amount);
  const interestSatang = toSatang(interestAmount);
  const principalSatang = Math.max(0, satang - interestSatang);
  const tipSatang = toSatang(tipAmount);
  const customerCategoryId = categories?.find((c) => c.name === KPLUS_CATEGORY)?.id;
  const isCustomerCategory = (!!customerCategoryId && selectedId === customerCategoryId)
    || (!!editing?.tipAmount && selectedId === editing.categoryId);
  const showTipInput = type === 'income' && isCustomerCategory && (tipEnabled || isEdit);
  const payLabel = type === 'transfer' ? t('transferFrom') : type === 'expense' || type === 'debt_payment' ? t('payWith') : t('receiveInto');
  /** Toast/label text for an entry: the category or account, or "From → To" for a transfer. */
  const entryLabel = (txType: TransactionType, item: Category | Account, fromId?: string) => {
    if (txType === 'debt_payment') return `${t('debtPayment')} · ${t.display(item.name)}`;
    if (txType !== 'transfer') {
      const category = isPL(txType) ? categoryMap.get(item.id) : undefined;
      return category ? categoryLabel(category, categoryMap, t.display) : t.display(item.name);
    }
    const from = accounts?.find((a) => a.id === fromId);
    return `${from ? t.display(from.name) : '?'} → ${t.display(item.name)}`;
  };

  const changeType = (next: TransactionType) => {
    if (next === type) return;
    setType(next);
    setSelectedId(undefined);
    setLinkedAccountId(undefined);
    setDirection('increase');
    setTipAmount('');
    setInterestAmount('');
    setInterestCategoryId(undefined);
    setTipEnabled(false);
    setTipEntryPending(false);
    setAmountTarget('amount');
    setPlaceholder((p) => randomPlaceholder(next, t.lang, p));
  };

  const save = async (item = selected, linkedId = linkedAccountId, paymentOverride?: string, countAsExpense?: boolean) => {
    const effectivePaymentId = paymentOverride ?? effectivePaymentIdNow;
    if (satang <= 0 || saving.current) return;
    if (showTipInput && tipSatang > satang) {
      onError(t('tipExceedsTotal'));
      return;
    }
    if (type === 'debt_payment' && interestSatang > satang) {
      onError(t('interestExceedsTotal'));
      return;
    }
    if (type === 'transfer' && !effectivePaymentId) {
      setPaySheetOpen(true);
      return;
    }
    if (type === 'debt_payment' && !effectivePaymentId) {
      setPaySheetOpen(true);
      return;
    }
    if (!item) {
      setPendingSave(true);
      setSheetOpen(true);
      return;
    }
    if (type === 'debt_payment' && interestSatang > 0 && !interestCategoryId) {
      setInterestCategoryOpen(true);
      return;
    }
    if (editingRule) return saveRule(editingRule, item, linkedId);
    // A top-up (credit, wallet) may just move the user's own money: ask whether it counts as spending.
    const categoryNotCounted = type === 'expense' && 'notExpense' in item && !!item.notExpense;
    if (categoryNotCounted) countAsExpense = false;
    if (type === 'expense' && !editing && countAsExpense === undefined && isTopUp(item.name)) {
      setTopUpAsk({ item, linkedId, paymentId: effectivePaymentId });
      return;
    }
    const notExpense = type === 'expense' && (countAsExpense === false || (countAsExpense === undefined && !!editing?.notExpense));
    // Slip origin: from the slip just read, else kept from the entry being edited.
    const slipRef = slip ? slip.key : editing?.slipRef;
    const slipParty = slip ? counterparty(slip.reading.parsed, type)?.name : editing?.slipParty;
    const base = {
      amount: satang, datetime: datetime ?? Date.now(), note: note.trim(),
      ...(tagIds.length && { tagIds }),
      ...(showTipInput && tipSatang > 0 && { tipAmount: tipSatang }),
      ...(slipRef && { slipRef }), ...(slipParty && { slipParty }), ...(notExpense && { notExpense }),
    };

    await commit(
      type === 'transfer'
        ? { ...base, type, accountId: item.id, paymentAccountId: effectivePaymentId }
        : isPL(type)
          ? { ...base, type, categoryId: item.id, accountId: linkedId, paymentAccountId: effectivePaymentId }
          : type === 'debt_payment'
            ? {
                ...base, type, accountId: item.id, paymentAccountId: effectivePaymentId,
                principalAmount: principalSatang, interestAmount: interestSatang,
                ...(interestSatang > 0 && interestCategoryId ? { categoryId: interestCategoryId } : {}),
              }
          // Keep a balance-only entry's label (e.g. the system 'แก้ไขจำนวนเงิน' category) when it's edited.
          : { ...base, type, accountId: item.id, direction, categoryId: editing?.categoryId },
      entryLabel(type, item, effectivePaymentId),
      editing ? null : repeat,
    );
  };

  const continueToReceive = () => setTimeout(() => setPaySheetOpen(true), 260);
  const chooseTip = () => {
    setTipAskOpen(false);
    setTipEnabled(true);
    setTipAmount('');
    editAmount('tip');
    setTipEntryPending(true);
  };
  const skipTip = () => {
    setTipAskOpen(false);
    setTipEnabled(false);
    setTipAmount('');
    setAmountTarget('amount');
    continueToReceive();
  };
  const confirmTip = () => {
    if (tipSatang <= 0) {
      setTipAskOpen(false);
      setTipEnabled(false);
      setTipAmount('');
      setTipEntryPending(false);
      setAmountTarget('amount');
      continueToReceive();
      return;
    }
    if (tipSatang > satang) {
      onError(t('tipExceedsTotal'));
      return;
    }
    setTipEntryPending(false);
    setAmountTarget('amount');
    continueToReceive();
  };

  /** The form as a reusable entry (a rule's template, a favourite). */
  const formTemplate = (item: Category | Account, linkedId: string | undefined): FavoriteTemplate =>
    type === 'transfer'
      ? { type, amount: satang, accountId: item.id, paymentAccountId: effectivePaymentId, note: note.trim(), tagIds }
      : isPL(type)
        ? { type, amount: satang, categoryId: item.id, accountId: linkedId, paymentAccountId: effectivePaymentId, note: note.trim(), tagIds }
        : type === 'debt_payment'
          ? {
              type, amount: satang, accountId: item.id, paymentAccountId: effectivePaymentId,
              principalAmount: principalSatang, interestAmount: interestSatang,
              ...(interestSatang > 0 && interestCategoryId ? { categoryId: interestCategoryId } : {}),
              note: note.trim(), tagIds,
            }
          : { type, amount: satang, accountId: item.id, direction, note: note.trim(), tagIds };

  // A tip belongs to one customer, so a favourite keeps the amount without it.
  const favoriteAmount = satang - (showTipInput ? tipSatang : 0);
  const pinTemplate = selected && { ...formTemplate(selected, linkedAccountId), amount: favoriteAmount };
  const canPin = !!pinTemplate && favoriteAmount > 0 && favoriteUsable(pinTemplate, categoryMap, accountMap)
    && (type !== 'transfer' || !!effectivePaymentId)
    && (type !== 'debt_payment' || (!!effectivePaymentId && interestSatang <= satang && (interestSatang === 0 || !!interestCategoryId)));
  const pinFavorite = async () => {
    if (!pinTemplate || !canPin) return;
    try {
      const added = await addFavorite(pinTemplate);
      onError(t(added ? 'favoriteAdded' : 'favoriteExists'));
    } catch {
      onError(t('saveFailed'));
    }
  };
  /** Editing an entry: the star shows whether it is pinned as it reads now, and toggles that. */
  const pinned = editing && pinTemplate && findFavorite(favorites, pinTemplate);
  const togglePin = async () => {
    if (!pinned) return pinFavorite();
    try {
      await removeFavorite(pinned.id);
      onError(t('favoriteRemoved'));
    } catch {
      onError(t('saveFailed'));
    }
  };
  /** Fills the form from a favourite. Never saves by itself, so the price can still be changed. */
  const applyFavorite = (f: Favorite) => {
    changeType(f.type);
    setAmount(satangToInput(f.amount));
    setSelectedId(isPL(f.type) ? f.categoryId : f.accountId);
    setLinkedAccountId(isPL(f.type) ? f.accountId : undefined);
    setDirection(f.direction ?? 'increase');
    setPaymentId(f.paymentAccountId);
    paymentPicked.current = !!f.paymentAccountId;
    afterPay.current = undefined;
    setInterestAmount(f.interestAmount ? satangToInput(f.interestAmount) : '');
    setInterestCategoryId(f.type === 'debt_payment' ? f.categoryId : undefined);
    setTipAmount('');
    setTipEnabled(false);
    setTipEntryPending(false);
    setAmountTarget('amount');
    setNote(f.note);
    setTagIds((f.tagIds ?? []).filter((id) => tags.some((tag) => tag.id === id)));
    setFavoritesOpen(false);
  };

  /** Rule mode: saves the rule's template and schedule (future entries only). */
  const saveRule = async (rule: RecurringRule, item: Category | Account, linkedId: string | undefined) => {
    if (satang <= 0 || saving.current || !repeat) return;
    saving.current = true;
    try {
      await updateRule(rule.id, formTemplate(item, linkedId), repeat);
      onSaved(t('ruleUpdated'));
    } catch {
      saving.current = false;
      onError(t('saveFailed'));
    }
  };

  /** One tap on a template saves it immediately (now, no note, no repeat). */
  const saveTemplate = (tpl: EntryTemplate) => {
    const item = tpl.type === 'debt_payment'
      ? accounts?.find((a) => a.id === tpl.accountId)
      : tpl.categoryId ? categories?.find((c) => c.id === tpl.categoryId) : accounts?.find((a) => a.id === tpl.accountId);
    if (!item || saving.current) return;
    commit(
      {
        type: tpl.type, amount: tpl.amount, categoryId: tpl.categoryId, accountId: tpl.accountId,
        // Templates learned before payment methods existed fall back to the default (Cash).
        paymentAccountId: tpl.paymentAccountId ?? (isPL(tpl.type) ? cashAccountId || undefined : undefined),
        direction: tpl.direction, datetime: Date.now(), note: '', tagIds: tpl.tagIds,
        principalAmount: tpl.principalAmount, interestAmount: tpl.interestAmount,
      },
      entryLabel(tpl.type, item, tpl.paymentAccountId),
      null,
    );
  };

  const commit = async (tx: NewTransaction, label: string, repeatChoice: RepeatChoice | null) => {
    // Guard against a double-tap or a held Enter key writing the same entry twice.
    saving.current = true;
    try {
      if (editing) {
        await updateTransaction(editing.id, tx);
      } else if (repeatChoice) {
        // Rule + its first entry are written together, so neither can exist without the other.
        await db.transaction('rw', [db.recurring, db.transactions, db.accounts, db.categories], async () => {
          // A slip belongs to this one entry, never to the repeats.
          const { datetime: startDate, slipRef: _slipRef, slipParty: _slipParty, tipAmount, ...template } = tx;
          if (tipAmount) template.amount -= tipAmount;
          const ruleId = await createRule(template, startDate, repeatChoice);
          await addTransaction({ ...tx, recurringId: ruleId });
        });
        runDueRules(); // a back-dated rule catches up straight away
      } else {
        await addTransaction(tx);
      }
      navigator.vibrate?.([10, 40, 10]);

      // Show the account's recalculated balance so the auto-correction is visible.
      // The linked account if there is one (e.g. the loan), otherwise the payment method (e.g. Cash).
      const shownId = tx.accountId ?? tx.paymentAccountId;
      const account = shownId ? accounts?.find((a) => a.id === shownId) : undefined;
      const balance = account ? await getAccountBalance(account.id) : undefined;
      onSaved(
        `${editing ? t('edited') : t('saved')} · ${label} ${formatBaht(signedAmount(tx), { signed: tx.type !== 'transfer' })}` +
          (account && balance !== undefined ? ` · ${t.display(account.name)} ${t('balanceShort', { amount: hiddenBalanceAccountIds.includes(account.id) ? t('hiddenBalance') : formatBaht(balance) })}` : '') +
          (repeatChoice ? ` · ${repeatLabel(repeatChoice, t)}` : ''),
      );
    } catch (err) {
      // e.g. QuotaExceededError when the phone is out of storage. Keep the screen open so nothing is lost.
      saving.current = false;
      onError(err instanceof DOMException && err.name === 'QuotaExceededError' ? t('saveFailedFull') : t('saveFailed'));
    }
  };

  /** Fills the entry from a slip: amount, date/time, the other party as the note, and the best guesses. */
  const applySlip = async (reading: SlipReading) => {
    const { parsed, qr, qrText } = reading;
    if (!parsed.amount && !parsed.datetime && !qrText) {
      onError(t('slipNothing'));
      return;
    }
    if (!isKBankSlip(qr, parsed)) {
      onError(t('slipKBankOnly'));
      return;
    }
    const key = slipKey(qr, parsed.ref);
    const earlier = key ? await findSlipEntry(key) : undefined;
    if (parsed.amount) setAmount(satangToInput(parsed.amount.satang));
    const when = slipDateTime(qr?.kind === 'bank' && qr.bank === '004' && qr.crcOk ? qr.ref : undefined, parsed.datetime);
    if (when) setDatetime(when.ms);
    setDoubt({ amount: !!parsed.amount && !parsed.amount.sure, datetime: !!when && !when.sure });

    if (isPL(type)) {
      const party = counterparty(parsed, type);
      if (party && !note.trim()) setNote(party.name);
      // Same payee as last time → same category as last time.
      if (party && !selectedId) {
        const last = await lastEntryForParty(type, party.name);
        const category = categories?.find((c) => c.id === last?.categoryId && !c.archived);
        if (category) {
          setSelectedId(category.id);
          if (category.defaultAccountId) setPaymentId(category.defaultAccountId);
        }
      }
      // The money went through a bank: the sending bank for an expense, the receiving bank for income.
      const make = type === 'expense' && accounts && isMakeSlip(qr, parsed) ? makeAccount(accounts) : undefined;
      if (make) setPaymentId(make.id);
      else if (paymentId === undefined && accounts) {
        const bank = type === 'expense' ? (qr?.kind === 'bank' && qr.crcOk ? qr.bank : parsed.senderBank) : receiverOf(parsed)?.bank;
        const account = accountForBank(accounts, bank);
        if (account) setPaymentId(account.id);
      }
    }
    setSlip({ reading, key, warnings: slipWarnings({ qrText, qr, parsed, duplicateAt: earlier?.datetime }) });
  };

  const readSlipFile = async (file: Blob) => {
    slipAbort.current?.abort();
    const ctrl = new AbortController();
    slipAbort.current = ctrl;
    const preview = URL.createObjectURL(file);
    setSlipBusy({ progress: 0, preview });
    try {
      // The OCR engine and QR decoder load only now, on the first slip.
      const { readSlip } = await import('../../lib/slip/readSlip');
      const reading = await readSlip(file, (p) => setSlipBusy((b) => (b ? { ...b, progress: Math.max(b.progress, p) } : b)), ctrl.signal);
      if (!ctrl.signal.aborted) await applySlip(reading);
    } catch (err) {
      if (!ctrl.signal.aborted) onError((err as { code?: string }).code === 'unsupported' ? t('slipUnsupported') : t('slipFailed'));
    } finally {
      URL.revokeObjectURL(preview);
      if (slipAbort.current === ctrl) {
        slipAbort.current = undefined;
        setSlipBusy(undefined);
      }
    }
  };
  const cancelSlip = useCallback(() => slipAbort.current?.abort(), []);
  const discardSlip = () => {
    onSlipDiscard?.();
    setSlip(undefined);
    setDoubt({ amount: false, datetime: false });
  };

  // A slip shared from another app is read once, when the screen opens; leaving stops any read.
  const sharedRead = useRef<Blob | undefined>(undefined);
  useEffect(() => {
    if (!slipFile || sharedRead.current === slipFile) return;
    sharedRead.current = slipFile;
    readSlipFile(slipFile);
    // readSlipFile is re-created each render; only a new file should trigger a read.
  }, [slipFile]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => slipAbort.current?.abort(), []);
  // An inbox slip is already read: just fill it in, once.
  const inboxApplied = useRef(false);
  useEffect(() => {
    if (!slipReading || inboxApplied.current || !categories || !accounts) return;
    inboxApplied.current = true;
    applySlip(slipReading);
  }, [slipReading, categories, accounts]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPick = async (item: PickerItem) => {
    // A category's account is its default payment method ("ชำระด้วย"), still changeable here.
    const defaultPay = isPL(type) ? (item as Category).defaultAccountId : undefined;
    const linkedId = undefined;
    setSelectedId(item.id);
    if (type === 'income' && item.name !== KPLUS_CATEGORY) {
      setTipAmount('');
      setTipEnabled(false);
      setAmountTarget('amount');
    }
    setLinkedAccountId(undefined);
    setSheetOpen(false);
    let payment: string | undefined;
    if (defaultPay && accounts?.some((a) => a.id === defaultPay && !a.archived)) {
      payment = defaultPay;
      setPaymentId(defaultPay);
    } else if (isPL(type) && !isEdit && !paymentPicked.current) {
      // Same category → same payment method as last time, unless one was picked by hand.
      const last = await lastPaymentFor(item.id);
      if (last && accounts?.some((a) => a.id === last && !a.archived)) {
        payment = last;
        setPaymentId(last);
      }
    }
    if (type === 'income' && item.name === KPLUS_CATEGORY && !isEdit) {
      afterPay.current = { item: item as Category, linkedId, save: false };
      setTipAmount('');
      setTipEnabled(false);
      setAmountTarget('amount');
      setTipAskOpen(true);
      setPendingSave(false);
      return;
    }
    // Then ask how it was paid, unless the category has its own payment method.
    if (isPL(type) && !defaultPay && !isEdit && !paymentPicked.current) {
      afterPay.current = { item: item as Category | Account, linkedId, save: false };
      setPendingSave(false);
      setTimeout(() => setPaySheetOpen(true), 260);
      return;
    }
    // Never saves by itself: back on the form the user can still add a note, then presses Save.
    void payment;
    setPendingSave(false);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setPendingSave(false);
  };

  return (
    <div
      className="h-app relative mx-auto flex max-w-md flex-col"
      // Capture phase, so a tap that opens the pad (an amount, "add a tip") still wins.
      onClickCapture={(e) => {
        if (padOpen && !(e.target as HTMLElement).closest('[data-numpad]')) setPadOpen(false);
      }}
      onTouchStart={(e) => {
        const el = e.target as HTMLElement;
        // Not from horizontal scrollers (quick entries), sheets, or text fields.
        swipe.current = el.closest('.overflow-x-auto, [role=dialog], input, textarea') ? undefined : { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        const start = swipe.current;
        swipe.current = undefined;
        if (!start || slipBusy) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        // Swipe left → the next tab (รายรับ → รายจ่าย → โอนย้าย), right → the previous one.
        const i = visibleTabs.findIndex((x) => x.type === type);
        const next = visibleTabs[i + (dx < 0 ? 1 : -1)];
        if (next) changeType(next.type);
      }}
    >
      {/* Close + type tabs */}
      <div className="flex items-stretch gap-1 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label={t('close')} className="flex w-10 items-center justify-center text-muted">
          <X size={24} />
        </button>
        <div
          role="tablist"
          aria-label={t('entryType')}
          className="grid flex-1 gap-1 rounded-2xl bg-surface p-1"
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }}
        >
          {visibleTabs.map((x) => {
            const active = x.type === type;
            return (
              <button
                key={x.type}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => changeType(x.type)}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 font-bold transition ${active ? `bg-surface-2 ${x.color}` : 'text-muted'}`}
              >
                <x.icon size={20} strokeWidth={active ? 2.25 : 1.75} />
                {t(x.label)}
              </button>
            );
          })}
        </div>
        {((editing && onDelete) || (editingRule && onDeleteRule)) && (
          <button
            type="button"
            onClick={() => (editingRule ? onDeleteRule?.(editingRule) : onDelete?.(editing!))}
            aria-label={editingRule ? t('deleteRule') : t('deleteEntry')}
            className="flex w-10 items-center justify-center text-expense"
          >
            <Trash2 size={22} />
          </button>
        )}
      </div>

      {/* Bottom-aligned above the numpad; on a short screen (e.g. a slip card on top) it top-aligns and scrolls instead of cutting off the top. */}
      <div className="flex flex-1 flex-col justify-end-safe gap-2 overflow-x-hidden overflow-y-auto px-4 pb-2">
        {(type === 'asset' || type === 'liability') && (
          <div className="flex self-end rounded-lg bg-surface p-0.5 text-sm">
            {(['increase', 'decrease'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirection(d)}
                className={`rounded-md px-3 py-1 ${direction === d ? 'bg-surface-2 font-semibold' : 'text-muted'}`}
              >
                {t(d)}
              </button>
            ))}
          </div>
        )}

        {/* Read a bank slip (new entries); the marker flags an amount read with low confidence. */}
        {!isEdit && (
          <div className="flex items-center justify-between gap-2">
            <SlipButton onClick={() => slipInput.current?.click()} />
            {doubt.amount && <CheckMark />}
            {/* Not with a slip: its reference would end up on the favourite's entry. */}
            {!slip && (
              <button
                type="button"
                onClick={() => setFavoritesOpen(true)}
                className="flex items-center gap-1.5 rounded-full bg-surface py-2 pr-3.5 pl-3 text-sm font-semibold text-muted transition active:scale-95 active:bg-surface-2"
              >
                <Star size={18} />
                {t('favorites')}
              </button>
            )}
          </div>
        )}

        {/* An entry being edited can be pinned; filling it from a favourite would overwrite it, so no list here. */}
        {editing && type !== 'asset' && type !== 'liability' && (
          <button
            type="button"
            onClick={togglePin}
            disabled={!canPin && !pinned}
            aria-pressed={!!pinned}
            className={`flex min-h-11 items-center gap-1.5 self-end rounded-full bg-surface py-2 pr-3.5 pl-3 text-sm font-semibold transition active:scale-95 active:bg-surface-2 disabled:opacity-40 ${pinned ? 'text-accent' : 'text-muted'}`}
          >
            <Star size={18} fill={pinned ? 'currentColor' : 'none'} />
            {t(pinned ? 'favoritePinned' : 'favoritePin')}
          </button>
        )}

        {/* Amount (keyboard input always lands here unless a text field is focused) */}
        {type === 'debt_payment' && <span className="self-end text-xs font-semibold text-muted">{t('totalPayment')}</span>}
        <button
          type="button"
          onClick={() => editAmount('amount')}
          aria-expanded={padOpen && amountTarget === 'amount'}
          aria-live="polite"
          aria-label={t(type === 'debt_payment' ? 'totalPayment' : 'amount')}
          className={`flex w-full items-baseline justify-end py-2 font-bold whitespace-nowrap tabular-nums ${fitText(groupDigits(amount || '0'), FIT_INPUT, 'text-3xl')} ${tab.color}`}
        >
          <span className="mr-1 text-3xl font-semibold opacity-70">฿</span>
          <span className={amount ? '' : 'opacity-40'}>{groupDigits(amount || '0')}</span>
        </button>

        {slip && (
          <SlipCard
            thumb={slip.reading.thumb}
            bank={slip.reading.qr?.kind === 'bank' ? slip.reading.qr.bank : slip.reading.qr ? '' : undefined}
            wallet={slip.reading.qr ? undefined : slip.reading.parsed.wallet}
            slipRef={slip.reading.qr?.ref ?? slip.reading.parsed.ref}
            warnings={slip.warnings}
            onDiscard={discardSlip}
          />
        )}

        {/* Category / account */}
        <div className="divide-y divide-surface-2 rounded-2xl bg-surface">
          {type === 'transfer' ? (
            <>
              <AccountRow icon={ArrowUpRight} label={t('transferFrom')} account={paymentAccount} onClick={() => setPaySheetOpen(true)} />
              <AccountRow icon={ArrowDownLeft} label={t('transferTo')} account={selected as Account | undefined} onClick={() => setSheetOpen(true)} />
            </>
          ) : (
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left"
          >
            {selected ? (
              <>
                <ItemAvatar icon={selected.icon} color={selected.color} size={32} />
                <span className="flex-1 font-semibold">{selectedLabel}</span>
              </>
            ) : (
              <span className="flex-1 text-muted">{t(tab.pickerTitle)}</span>
            )}
            <ChevronDown size={18} className="text-muted" />
          </button>
          )}

          {showTipInput && (
            <button
              type="button"
              onClick={() => editAmount('tip')}
              aria-expanded={padOpen && amountTarget === 'tip'}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left ${padOpen && amountTarget === 'tip' ? 'bg-surface-2' : ''}`}
            >
              <Coins size={20} strokeWidth={1.75} className="text-muted" />
              <span className="flex-1">{t('tip')}</span>
              <span className="font-semibold tabular-nums">{formatBaht(tipSatang)}</span>
            </button>
          )}
          {showTipInput && tipSatang > 0 && tipSatang <= satang && (
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="flex-1 text-muted">{t('customerIncome')}</span>
              <span className="font-semibold tabular-nums">{formatBaht(satang - tipSatang)}</span>
            </div>
          )}
          {showTipInput && tipSatang > satang && (
            <p className="px-4 pb-3 text-sm text-expense">{t('tipExceedsTotal')}</p>
          )}

          {type === 'debt_payment' && (
            <>
              <button
                type="button"
                onClick={() => editAmount('interest')}
                aria-expanded={padOpen && amountTarget === 'interest'}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left ${padOpen && amountTarget === 'interest' ? 'bg-surface-2' : ''}`}
              >
                <Coins size={20} strokeWidth={1.75} className="text-muted" />
                <span className="flex-1">{t('interest')}</span>
                <span className="font-semibold tabular-nums">{formatBaht(interestSatang)}</span>
              </button>
              {interestSatang > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setInterestCategoryOpen(true)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
                  >
                    <Receipt size={20} strokeWidth={1.75} className="text-muted" />
                    <span className="flex-1 text-muted">{t('interestCategory')}</span>
                    <span className={`truncate font-semibold ${interestCategoryId ? '' : 'text-muted'}`}>
                      {interestCategory
                        ? categoryLabel(interestCategory, categoryMap, t.display)
                        : t('pickInterestCategory')}
                    </span>
                    <ChevronDown size={18} className="shrink-0 text-muted" />
                  </button>
                  <div className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="flex-1 text-muted">{t('principal')}</span>
                    <span className="font-semibold tabular-nums">{formatBaht(principalSatang)}</span>
                  </div>
                </>
              )}
              {interestSatang > satang && <p className="px-4 pb-3 text-sm text-expense">{t('interestExceedsTotal')}</p>}
            </>
          )}

          {linkedAccount && (
            <div className="flex items-center gap-2 px-4 py-2 text-sm text-muted">
              <Link2 size={16} />
              <span className="flex-1 truncate">{t.display(linkedAccount.name)}</span>
              {linkedBalance !== undefined && (
                <span className="tabular-nums">{t('balanceShort', { amount: linkedAccount && hiddenBalanceAccountIds.includes(linkedAccount.id) ? t('hiddenBalance') : formatBaht(linkedBalance) })}</span>
              )}
              <button type="button" onClick={() => setLinkedAccountId(undefined)} aria-label={t('unlink')}>
                <X size={16} />
              </button>
            </div>
          )}

          {/* Payment method / funding source */}
          {(isPL(type) || type === 'debt_payment') && (
            <button
              type="button"
              onClick={() => setPaySheetOpen(true)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <Wallet size={20} strokeWidth={1.75} className="text-muted" />
              <span className="text-muted">{payLabel}</span>
              <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
                {paymentAccount ? (
                  <>
                    <ItemAvatar icon={paymentAccount.icon} color={paymentAccount.color} size={24} />
                    <span className="truncate font-semibold">{t.display(paymentAccount.name)}</span>
                  </>
                ) : (
                  <span className="text-muted">{t('notSet')}</span>
                )}
              </span>
              <ChevronDown size={18} className="text-muted" />
            </button>
          )}

          {/* Date/time and repeat share one row. A rule keeps its original day/time anchor, so rule
              mode has no date; editing one occurrence never changes its rule, so edit mode has no repeat. */}
          <div className="flex divide-x divide-surface-2">
            {!editingRule && (
              <div className="min-w-0 flex-1">
                <DateTimeField
                  value={datetime ?? now}
                  flagged={doubt.datetime}
                  onChange={(ms) => {
                    setDatetime(ms);
                    setDoubt((d) => ({ ...d, datetime: false }));
                  }}
                />
              </div>
            )}
            {!editing && (
              <button
                type="button"
                onClick={() => setRepeatOpen(true)}
                aria-label={`${t('repeat')}: ${repeatLabel(repeat, t)}`}
                className="flex min-w-0 flex-1 items-center gap-2.5 px-4 py-3 text-left active:bg-surface-2"
              >
                <Repeat size={20} strokeWidth={1.75} className={`shrink-0 ${repeat ? 'text-accent' : 'text-muted'}`} />
                <span className={`min-w-0 flex-1 truncate ${repeat ? 'font-semibold' : 'text-muted'}`}>
                  {repeatLabel(repeat, t)}
                </span>
                <ChevronDown size={18} className="shrink-0 text-muted" />
              </button>
            )}
          </div>

          <NoteInput value={note} onChange={setNote} onSubmit={() => save()} placeholder={placeholder} history={noteHistory} />
          <button
            type="button"
            onClick={() => setTagsOpen(true)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
          >
            <TagIcon size={20} strokeWidth={1.75} className="text-muted" />
            <span className="flex-1 text-muted">{t('tags')}</span>
            <span className="flex min-w-0 flex-wrap justify-end gap-1">
              {tagIds.map((id) => tags.find((tag) => tag.id === id)).filter((tag) => !!tag).map((tag) => (
                <span key={tag.id} className="max-w-28 truncate rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: tag.color }}>
                  {tag.name}
                </span>
              ))}
              {!tagIds.length && <span className="text-muted">{t('notSet')}</span>}
            </span>
            <ChevronDown size={18} className="text-muted" />
          </button>
        </div>
      </div>

      {/* One-tap templates, right above the numpad so they stay under the thumb. New entries only. */}
      {!isEdit && !!templates?.length && (
        <div className="flex gap-2 overflow-x-auto px-2 pb-1" role="list" aria-label={t('quickEntries')}>
          <span className="flex shrink-0 items-center pl-1 text-muted" aria-hidden>
            <Zap size={18} />
          </span>
          {templates.map((tpl) => {
            const item = tpl.categoryId ? categories?.find((c) => c.id === tpl.categoryId) : accounts?.find((a) => a.id === tpl.accountId);
            if (!item || item.archived || (type === 'income' && item.name === 'ทิป')) return null;
            return (
              <button
                key={tpl.key}
                type="button"
                role="listitem"
                onClick={() => saveTemplate(tpl)}
                aria-label={t('saveTemplate', { name: t.display(item.name), amount: formatBaht(tpl.amount) })}
                className="flex shrink-0 items-center gap-2 rounded-full bg-surface-2 py-2 pr-4 pl-2 font-bold transition active:scale-95 active:bg-surface-3"
              >
                <ItemAvatar icon={item.icon} color={item.color} size={28} />
                <span className="tabular-nums">{formatBaht(tpl.amount)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div data-numpad className={`shrink-0 pb-[env(safe-area-inset-bottom)] ${padOpen ? 'h-64' : ''}`}>
        <Numpad
          collapsed={!padOpen}
          value={
            amountTarget === 'tip' && showTipInput ? tipAmount
              : amountTarget === 'interest' && type === 'debt_payment' ? interestAmount
                : amount
          }
          onChange={(value) => {
            if (amountTarget === 'tip' && showTipInput) setTipAmount(value);
            else if (amountTarget === 'interest' && type === 'debt_payment') setInterestAmount(value);
            else {
              setAmount(value);
              setDoubt((d) => (d.amount ? { ...d, amount: false } : d));
            }
          }}
          onSave={() => (tipEntryPending ? confirmTip() : save())}
          canSave={satang > 0 && (!showTipInput || tipSatang <= satang) && (type !== 'debt_payment' || interestSatang <= satang)}
          saveLabel={tipEntryPending ? t('confirm') : undefined}
          keyboardEnabled={!sheetOpen && !interestCategoryOpen && !paySheetOpen && !repeatOpen && !tagsOpen && !favoritesOpen && !topUpAsk && !tipAskOpen}
        />
      </div>

      <PickerSheet
        open={sheetOpen}
        title={t(tab.pickerTitle)}
        items={pickerItems}
        groups={toGroups}
        selectedId={selectedId}
        onSelect={onPick}
        onClose={closeSheet}
      />

      <PickerSheet
        open={interestCategoryOpen}
        title={t('pickInterestCategory')}
        items={interestCategoryItems}
        selectedId={interestCategoryId}
        onSelect={(item) => {
          setInterestCategoryId(item.id);
          setInterestCategoryOpen(false);
        }}
        onClose={() => setInterestCategoryOpen(false)}
      />

      <TagPickerSheet
        open={tagsOpen}
        tags={tags}
        selectedIds={tagIds}
        onToggle={(id) => setTagIds((selected) => selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])}
        onClose={() => setTagsOpen(false)}
      />

      <FavoritesSheet
        open={favoritesOpen}
        favorites={favorites}
        categories={categoryMap}
        accounts={accountMap}
        onPick={applyFavorite}
        onRemove={(f) => removeFavorite(f.id).catch(() => onError(t('saveFailed')))}
        onAdd={canPin ? pinFavorite : undefined}
        onClose={closeFavorites}
      />

      <PickerSheet
        open={paySheetOpen}
        title={payLabel}
        groups={paymentGroups}
        selectedId={effectivePaymentId}
        onSelect={(a) => {
          paymentPicked.current = true;
          setPaymentId(a.id);
          const next = afterPay.current;
          afterPay.current = undefined;
          if (next?.save) setTimeout(() => save(next.item, next.linkedId, a.id), 0);
          // A transfer can't go to the account it comes from.
          if (type === 'transfer' && a.id === selectedId) setSelectedId(undefined);
          setPaySheetOpen(false);
        }}
        onClose={() => {
          setPaySheetOpen(false);
          // Closed without choosing: keep the current method, and still save if Save was pressed.
          const next = afterPay.current;
          afterPay.current = undefined;
          if (next?.save) save(next.item, next.linkedId);
        }}
      />

      <RepeatSheet
        open={repeatOpen}
        value={repeat}
        allowNone={!editingRule}
        onChange={setRepeat}
        onClose={() => setRepeatOpen(false)}
      />

      <BottomSheet open={tipAskOpen} onClose={skipTip} title={t('customerTipAsk')}>
        <p className="px-2 pb-3 text-muted">{t('customerTipAskBody')}</p>
        <div className="space-y-2 px-2">
          <button
            type="button"
            onClick={chooseTip}
            className="w-full rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:scale-[0.98]"
          >
            {t('tipYes')}
          </button>
        </div>
      </BottomSheet>

      <BottomSheet open={!!topUpAsk} onClose={() => setTopUpAsk(undefined)} title={t('topUpAskTitle')}>
        <p className="px-2 pb-3 text-muted">{t('topUpAskBody')}</p>
        <div className="space-y-2 px-2">
          {[true, false].map((count) => (
            <button
              key={String(count)}
              type="button"
              onClick={() => {
                const ask = topUpAsk!;
                setTopUpAsk(undefined);
                save(ask.item, ask.linkedId, ask.paymentId, count);
              }}
              className={`w-full rounded-2xl py-3.5 font-bold active:scale-[0.98] ${count ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}
            >
              {count ? t('topUpCount') : t('topUpDontCount')}
            </button>
          ))}
        </div>
      </BottomSheet>

      <input
        ref={slipInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow the same image again
          if (file) readSlipFile(file);
        }}
      />
      {slipBusy && <SlipBusy preview={slipBusy.preview} progress={slipBusy.progress} onCancel={cancelSlip} />}
    </div>
  );
}

/** A labelled account selector row (transfer From / To). */
function AccountRow({ icon: RowIcon, label, account, onClick }: { icon: LucideIcon; label: string; account?: Account; onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left">
      <RowIcon size={20} strokeWidth={1.75} className="text-muted" />
      <span className="text-muted">{label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {account ? (
          <>
            <ItemAvatar icon={account.icon} color={account.color} size={24} />
            <span className="truncate font-semibold">{t.display(account.name)}</span>
          </>
        ) : (
          <span className="text-muted">{t('pickAccount')}</span>
        )}
      </span>
      <ChevronDown size={18} className="text-muted" />
    </button>
  );
}
