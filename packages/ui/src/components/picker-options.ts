export function pickerOptions(min: number, max: number, step: number, value: number) {
  const increment = Number.isInteger(step) && step > 0 ? step : 1;
  const options = Array.from(
    { length: Math.max(0, Math.floor((max - min) / increment) + 1) },
    (_, index) => min + index * increment,
  );
  if (value >= min && value <= max && !options.includes(value)) options.push(value);
  return options.sort((left, right) => left - right);
}

export function padTime(value: number) {
  return String(value).padStart(2, '0');
}

export function isTimeValue(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}
