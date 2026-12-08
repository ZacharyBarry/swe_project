import { useState, type FormEvent } from 'react';
import {
  normalizePunchItemFields,
  validatePunchItemFields,
  type PunchItemFields,
} from './punchItems';

type PunchItemFormProps = {
  idPrefix: string;
  initialValues: PunchItemFields;
  submitLabel: string;
  onSave: (fields: PunchItemFields) => void | Promise<void>;
  onCancel?: () => void;
  resetAfterSave?: boolean;
  autoFocus?: boolean;
  roomSuggestions?: string[];
  categorySuggestions?: string[];
};

export function PunchItemForm({
  idPrefix,
  initialValues,
  submitLabel,
  onSave,
  onCancel,
  resetAfterSave = false,
  autoFocus = false,
  roomSuggestions = [],
  categorySuggestions = [],
}: PunchItemFormProps) {
  const [fields, setFields] = useState(initialValues);
  const [error, setError] = useState('');

  function updateField(field: keyof PunchItemFields, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setError('');
  }

  const [saving,setSaving]=useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const normalized = normalizePunchItemFields(fields);
    const validationError = validatePunchItemFields(normalized);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    try {
      await onSave(normalized);
      setError('');
      if (resetAfterSave) setFields(initialValues);
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not save item.'); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor={`${idPrefix}-title`}>Title</label>
      <input
        id={`${idPrefix}-title`}
        autoFocus={autoFocus}
        value={fields.title}
        onChange={(event) => updateField('title', event.target.value)}
        maxLength={150}
        required
      />
      <label htmlFor={`${idPrefix}-description`}>Description</label>
      <textarea
        id={`${idPrefix}-description`}
        value={fields.description}
        onChange={(event) => updateField('description', event.target.value)}
        rows={4}
        required
      />
      <label htmlFor={`${idPrefix}-room-location`}>Room / location (optional)</label>
      <input
        list={`${idPrefix}-rooms`}
        id={`${idPrefix}-room-location`}
        value={fields.roomLocation}
        onChange={(event) => updateField('roomLocation', event.target.value)}
        maxLength={150}
      />
      <datalist id={`${idPrefix}-rooms`}>{roomSuggestions.map(room=><option key={room} value={room} />)}</datalist>
      <label htmlFor={`${idPrefix}-category`}>Category (optional)</label>
      <input
        list={`${idPrefix}-categories`}
        id={`${idPrefix}-category`}
        value={fields.category}
        onChange={(event) => updateField('category', event.target.value)}
        maxLength={60}
      />
      <datalist id={`${idPrefix}-categories`}>{categorySuggestions.map(category=><option key={category} value={category} />)}</datalist>
      {error && <p className="punch-list-error" role="alert">{error}</p>}
      <div className="punch-list-actions">
        <button className="primary" type="submit" disabled={saving}>{submitLabel}</button>
        {onCancel && (
          <button type="button" className="punch-list-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
