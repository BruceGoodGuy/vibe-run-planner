interface GoldenComparison {
  storedVersion: number;
  engineVersion: number;
  storedText: string;
  freshText: string;
}

export function goldenVerdict({
  storedVersion,
  engineVersion,
  storedText,
  freshText,
}: GoldenComparison): 'match' | 'needs_version_bump' | 'needs_update' {
  if (storedVersion < engineVersion) return 'needs_update';
  if (storedVersion === engineVersion && storedText === freshText) return 'match';
  return 'needs_version_bump';
}
