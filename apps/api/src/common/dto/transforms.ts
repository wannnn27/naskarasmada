import { Transform } from 'class-transformer';

export const ToBoolean = () =>
  Transform(({ value }: { value: unknown }) => {
    if (value === true || value === 1) return true;
    if (value === false || value === 0) return false;
    if (typeof value === 'string') {
      if (/^(true|1|yes)$/i.test(value)) return true;
      if (/^(false|0|no)$/i.test(value)) return false;
    }
    // Biarkan @IsBoolean menolak nilai yang tidak dikenal.
    return value;
  });

export const ToInteger = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : value,
  );
