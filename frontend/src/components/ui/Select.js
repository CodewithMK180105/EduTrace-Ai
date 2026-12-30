'use client';

import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import s from './Select.module.css';

export default function Dropdown({
  label,
  value,
  onChange,
  options,
  disabled = false,
  placeholder = 'Choose an option',
}) {
  const items = options.map((item) =>
    typeof item === 'string' ? [item, item[0].toUpperCase() + item.slice(1)] : item,
  );
  return (
    <Select.Root value={value} onValueChange={onChange} disabled={disabled || !items.length}>
      <Select.Trigger className={s.trigger} aria-label={label} type="button">
        <Select.Value placeholder={placeholder} />
        <Select.Icon asChild>
          <ChevronDown size={17} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={s.menu} position="popper" sideOffset={6} collisionPadding={12}>
          <Select.ScrollUpButton className={s.scroll}>
            <ChevronUp size={16} />
          </Select.ScrollUpButton>
          <Select.Viewport className={s.items}>
            {items.map(([id, text]) => (
              <Select.Item key={id} value={id} textValue={text} className={s.item}>
                <Select.ItemText>{text}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={16} strokeWidth={2.5} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className={s.scroll}>
            <ChevronDown size={16} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
