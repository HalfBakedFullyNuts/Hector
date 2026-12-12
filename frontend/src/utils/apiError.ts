/**
 * Turn an Axios/FastAPI error into a readable message.
 * FastAPI returns `detail` as a string (HTTPException) or as an array of
 * `{ loc, msg, type }` objects (422 validation errors).
 */

interface ValidationIssue {
  loc?: unknown[];
  msg?: string;
}

function fieldLabel(loc: unknown[] | undefined): string {
  const field = (loc ?? []).filter((part) => part !== 'body' && part !== 'query').pop();
  return typeof field === 'string' ? field.replace(/_/g, ' ') : '';
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;

  if (typeof detail === 'string' && detail.trim()) return detail;

  if (Array.isArray(detail)) {
    const messages = (detail as ValidationIssue[])
      .map((issue) => {
        if (!issue || typeof issue.msg !== 'string') return '';
        const field = fieldLabel(issue.loc);
        return field ? `${field}: ${issue.msg}` : issue.msg;
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join('; ');
  }

  return fallback;
}
