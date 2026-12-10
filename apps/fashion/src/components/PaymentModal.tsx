import { useEffect, useState } from 'react';
import { useStore } from '@/lib/store';
import { money } from '@/lib/format';
import { Button, Field, Input, Modal, Select, useToast } from './ui';

export function PaymentModal({
  open,
  onClose,
  party,
  partyId,
  name,
  suggested = 0,
}: {
  open: boolean;
  onClose: () => void;
  party: 'customer' | 'supplier' | 'marketer';
  partyId: string;
  name: string;
  suggested?: number;
}) {
  const { db, addPayment } = useStore();
  const toast = useToast();
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<'cash' | 'transfer'>('cash');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (open) {
      setAmount(Math.max(0, Math.round(suggested)));
      setMethod('cash');
      setNote('');
    }
  }, [open, suggested]);

  const label =
    party === 'customer' ? 'سداد من العميلة' : party === 'supplier' ? 'سداد للمورد' : 'دفع عمولة';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={label}
      footer={
        <Button
          variant="gold"
          size="lg"
          className="w-full"
          onClick={() => {
            try {
              addPayment({ party, partyId, amount, method, note: note || undefined });
              toast('تم تسجيل الدفعة');
              onClose();
            } catch (error) {
              toast((error as Error).message, 'bad');
            }
          }}
        >
          تسجيل الدفعة
        </Button>
      }
    >
      <p className="text-sm text-muted break-words">
        {name} — المتبقي {money(suggested, db.settings.currency)}
      </p>
      <Field label={`المبلغ (${db.settings.currency})`}>
        <Input
          type="number"
          inputMode="decimal"
          value={amount || ''}
          onChange={(event) => setAmount(Number(event.target.value))}
          autoFocus
        />
      </Field>
      <div className="flex gap-2">
        <Button variant="soft" className="flex-1 !px-2 text-xs" onClick={() => setAmount(Math.max(0, Math.round(suggested)))}>
          كامل المبلغ
        </Button>
        <Button variant="soft" className="flex-1 !px-2 text-xs" onClick={() => setAmount(Math.round(suggested / 2))}>
          النصف
        </Button>
      </div>
      <Field label="طريقة الدفع">
        <Select value={method} onChange={(event) => setMethod(event.target.value as 'cash' | 'transfer')}>
          <option value="cash">نقداً</option>
          <option value="transfer">تحويل</option>
        </Select>
      </Field>
      <Field label="ملاحظة">
        <Input value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </Modal>
  );
}
