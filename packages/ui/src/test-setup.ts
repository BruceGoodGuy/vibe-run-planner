// Setup cho project Vitest `ui` (jsdom): matcher của jest-dom và dọn DOM sau mỗi test.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
