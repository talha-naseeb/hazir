import React from 'react';
import PhoneInput, { type Country } from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import { cn } from './cn';

export interface PhoneNumberInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  defaultCountry?: Country;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Minimalist, theme-aware international phone input backed by
 * `react-phone-number-input` (libphonenumber-js). Emits normalized E.164
 * values (e.g. "+966501234567") and stays LTR inside RTL Arabic layouts.
 */
export const PhoneNumberInput: React.FC<PhoneNumberInputProps> = ({
  id,
  value,
  onChange,
  defaultCountry = 'SA',
  placeholder = '+966 50 123 4567',
  disabled = false,
  className,
}) => {
  return (
    <div dir="ltr" className={cn('hazir-phone-input', className)}>
      <PhoneInput
        id={id}
        international
        countryCallingCodeEditable={false}
        defaultCountry={defaultCountry}
        value={value || undefined}
        onChange={(next) => onChange(next ?? '')}
        placeholder={placeholder}
        disabled={disabled}
      />
    </div>
  );
};
