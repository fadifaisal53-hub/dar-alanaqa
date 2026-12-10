import { useMemo, useState } from 'react';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { Button, Input, Modal, cx } from './ui';

export interface PickerItem {
  id: string;
  name: string;
  /** Second line under the name, such as the phone or the size and stock. */
  meta?: string;
}

export interface PickerProps {
  label: string;
  value: string;
  items: PickerItem[];
  onChange: (id: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Opens an extra action, such as the new item form, and closes the list. */
  footerAction?: { label: string; onClick: () => void };
  /** Small add form inside the list. It returns the id of the new row. */
  quickAdd?: {
    label: string;
    onAdd: (name: string, phone: string) => string;
    askPhone?: boolean;
  };
}

export function Picker({
  label,
  value,
  items,
  onChange,
  placeholder = 'اختر',
  searchPlaceholder = 'ابحث بالاسم',
  emptyText = 'لا نتائج',
  footerAction,
  quickAdd,
}: PickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const selected = items.find((item) => item.id === value);

  const shown = useMemo(() => {
    const text = query.trim();
    if (!text) return items;
    return items.filter((item) => `${item.name} ${item.meta ?? ''}`.includes(text));
  }, [items, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
    setName('');
    setPhone('');
  };

  const add = () => {
    if (!quickAdd || !name.trim()) return;
    const id = quickAdd.onAdd(name.trim(), phone.trim());
    onChange(id);
    close();
  };

  return (
    <div className="field min-w-0">
      <span>{label}</span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="input flex items-center justify-between gap-2 text-right"
      >
        <span className={cx('min-w-0 truncate', selected ? 'font-semibold' : 'text-muted')}>
          {selected?.name ?? placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-muted" />
      </button>

      <Modal open={open} onClose={close} title={label}>
        <div className="relative">
          <Search size={16} className="absolute inset-y-0 right-3 my-auto text-muted" />
          <Input
            className="input-icon-right"
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
        </div>

        <div className="max-h-[52vh] space-y-1.5 overflow-y-auto pe-1">
          {shown.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onChange(item.id);
                close();
              }}
              className={cx(
                'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-right',
                item.id === value ? 'border-gold bg-gold/10' : 'border-sand bg-white/70',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{item.name}</span>
                {item.meta ? (
                  <span className="block truncate text-[0.66rem] text-muted">{item.meta}</span>
                ) : null}
              </span>
              {item.id === value ? <Check size={16} className="shrink-0 text-gold-deep" /> : null}
            </button>
          ))}
          {shown.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted">{emptyText}</p>
          ) : null}
        </div>

        {footerAction ? (
          <Button
            variant="soft"
            className="w-full"
            onClick={() => {
              close();
              footerAction.onClick();
            }}
          >
            <Plus size={15} /> {footerAction.label}
          </Button>
        ) : null}

        {quickAdd ? (
          <div className="space-y-2 rounded-2xl border border-dashed border-gold/60 bg-cream-2/50 p-3">
            <p className="flex items-center gap-1 text-xs font-bold text-gold-deep">
              <Plus size={13} /> {quickAdd.label}
            </p>
            <Input
              placeholder="الاسم"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {quickAdd.askPhone === false ? null : (
              <Input
                dir="ltr"
                inputMode="tel"
                placeholder="05xxxxxxxx"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            )}
            <Button variant="gold" className="w-full !py-2 text-xs" onClick={add}>
              إضافة واختيار
            </Button>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
