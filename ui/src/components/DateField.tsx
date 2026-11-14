import { DatePicker } from 'erxes-ui';

export const DateField = ({
  value,
  onChange,
  placeholder,
  variant = 'ghost',
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder: string;
  variant?: 'ghost' | 'outline';
}) => (
  <DatePicker
    value={value ?? undefined}
    onChange={(date) => onChange(date instanceof Date ? date : null)}
    placeholder={placeholder}
    variant={variant}
    clearable
    allowNull
    className="h-8 justify-start"
  />
);
