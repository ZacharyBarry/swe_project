import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { PunchItemForm } from './PunchItemForm';
import { PunchItemWorkflow, type PunchWorkflowActions } from './PunchItemWorkflow';
import { allowControl, type DemoAccess } from '../demo/demoPermissions';
import {
  isSupportedImage,
  punchItemStatuses,
  type PunchItem,
  type PunchItemAttachment,
  type PunchItemFields,
  type PunchItemStatus,
} from './punchItems';

import type { DrawingLocation } from '../drawings/issuePlacement';

type PunchItemDetailsProps = {
  locations?: DrawingLocation[];
  onShowDrawing?: (location: DrawingLocation) => void;
  demoAccess?: DemoAccess;
  workflow?: PunchWorkflowActions;
  item: PunchItem;
  onEditItem: (id: string, fields: PunchItemFields) => void;
  onAttachImage: (id: string, file: File) => void;
  onRemoveImage: (id: string, attachmentId: string) => void;
  onStatusChange: (id: string, status: PunchItemStatus) => void;
};

function ImagePreview({
  attachment,
  onRemove,
  canRemove = true,
}: {
  attachment: PunchItemAttachment;
  onRemove: () => void;
  canRemove?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const previewUrl = URL.createObjectURL(attachment.file);
    setUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [attachment.file]);

  return (
    <li className="punch-list-attachment">
      {error ? (
        <p role="alert">Preview unavailable for {attachment.file.name}.</p>
      ) : url ? (
        <img
          src={url}
          alt={`Attached image: ${attachment.file.name}`}
          onError={() => setError(true)}
        />
      ) : (
        <p>Loading preview...</p>
      )}
      <span>{attachment.file.name}</span>
      {canRemove && <button
        type="button"
        className="punch-list-secondary"
        onClick={onRemove}
        aria-label={`Remove ${attachment.file.name}`}
      >
        Remove image
      </button>}
    </li>
  );
}

export function PunchItemDetails({
  demoAccess,
  workflow,
  item,
  onEditItem,
  onAttachImage,
  onRemoveImage,
  onStatusChange,
  locations = [],
  onShowDrawing,
}: PunchItemDetailsProps) {
  const [editing, setEditing] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<PunchItemStatus | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{text: string; error?: boolean} | null>(null);
  const [imageError, setImageError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const canEdit = allowControl(demoAccess, 'edit-item', item);
  const canDocument = allowControl(demoAccess, 'document-item', item);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!isSupportedImage(file)) {
      setImageError('Choose a non-empty JPEG or PNG image.');
      return;
    }
    setImageError('');
    onAttachImage(item.id, file);
  }

  function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canDocument || pendingStatus === null || pendingStatus === item.status) return;
    try {
      onStatusChange(item.id, pendingStatus);
      setPendingStatus(null);
      setStatusFeedback({text: 'Status saved.'});
    } catch (problem) {
      setStatusFeedback({text: problem instanceof Error ? problem.message : 'Could not save status.', error: true});
    }
  }

  function save(fields: PunchItemFields) {
    onEditItem(item.id, fields);
    setEditing(false);
  }

  return (
    <section className="punch-list-panel punch-list-details" aria-labelledby="item-details-heading">
      <h2 id="item-details-heading" ref={heading} tabIndex={-1}>{item.title}</h2>
      {locations.map((location, index) => <button key={location.stampId} type="button" onClick={() => onShowDrawing?.(location)}>
        Show on drawing{locations.length > 1 ? ' · Pin ' + (index + 1) + ', page ' + location.page : ''}
      </button>)}
      {editing && canEdit ? (
        <PunchItemForm
          key={item.id}
          idPrefix="edit-item"
          initialValues={item}
          submitLabel="Save changes"
          onSave={save}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <dl className="punch-list-details-fields">
            <div>
              <dt>Description</dt>
              <dd>{item.description}</dd>
            </div>
            <div>
              <dt>Room / location</dt>
              <dd>{item.roomLocation || 'Not specified'}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{item.category || 'Not specified'}</dd>
            </div>
          </dl>
          <form className="punch-list-detail-status" onSubmit={saveStatus}>
            <label>Status
              <select disabled={!canDocument} value={pendingStatus ?? item.status} onChange={event => {
                const next = event.target.value as PunchItemStatus;
                setPendingStatus(next === item.status ? null : next);
                setStatusFeedback(null);
              }}>
                {item.status === 'Completed' && <option value="Completed" disabled>Completed (approved)</option>}
                {punchItemStatuses.map(status => <option key={status} value={status}>{status}</option>)}
              </select>
            </label>
            {canDocument && <div className="actions">
              <button type="submit" disabled={pendingStatus === null || pendingStatus === item.status}>Save status</button>
              {pendingStatus !== null && <button type="button" onClick={() => {
                setPendingStatus(null);
                setStatusFeedback(null);
              }}>Cancel status change</button>}
            </div>}
            {statusFeedback && <p role={statusFeedback.error ? 'alert' : 'status'}
              className={statusFeedback.error ? 'punch-list-error' : 'muted'}>{statusFeedback.text}</p>}
          </form>
          {canEdit && <button type="button" className="punch-list-edit" onClick={() => setEditing(true)}>
            Edit item
          </button>}
        </>
      )}
      {workflow && <PunchItemWorkflow item={item} actions={workflow} />}
      <div className="punch-list-attachments">
        <h3>Photos ({item.attachments.length})</h3>
        <label htmlFor="punch-item-image">Attach a JPEG or PNG image</label>
        <input
          id="punch-item-image"
          type="file"
          accept="image/jpeg,image/png"
          disabled={!canDocument}
          onChange={chooseImage}
        />
        {imageError && <p className="punch-list-error" role="alert">{imageError}</p>}
        {item.attachments.length === 0 ? (
          <p className="punch-list-empty">No images attached to this item.</p>
        ) : (
          <ul className="punch-list-attachment-list">
            {item.attachments.map((attachment) => (
              <ImagePreview
                key={attachment.id}
                attachment={attachment}
                onRemove={() => onRemoveImage(item.id, attachment.id)}
                canRemove={canDocument}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
