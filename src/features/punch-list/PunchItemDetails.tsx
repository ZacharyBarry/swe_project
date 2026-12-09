import { useEffect, useRef, useState, type ChangeEvent } from 'react';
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
  onEditItem: (id: string, fields: PunchItemFields) => void | Promise<void>;
  onAttachImage: (id: string, file: File) => void | Promise<void>;
  onRemoveImage: (id: string, attachmentId: string) => void | Promise<void>;
  onStatusChange: (id: string, status: PunchItemStatus) => void | Promise<void>;
  loadPhoto?: (id:string, filename:string)=>Promise<File>;
};

function ImagePreview({
  attachment,
  onRemove,
  canRemove = true,
  loadPhoto,
}: {
  attachment: PunchItemAttachment;
  onRemove: () => void;
  canRemove?: boolean;
  loadPhoto?: (id:string, filename:string)=>Promise<File>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const filename = attachment.file?.name ?? attachment.filename ?? 'Photo';
  const {file,id}=attachment;
  useEffect(() => {
    let current=true;
    let previewUrl:string | undefined;
    Promise.resolve(file ?? loadPhoto?.(id,filename)).then(image => {
      if (!current || !image) return;
      previewUrl=URL.createObjectURL(image);
      setUrl(previewUrl);
    }).catch(() => { if (current) setError(true); });
    return () => { current=false; if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [file,id,filename,loadPhoto]);

  return (
    <li className="punch-list-attachment">
      {error ? (
        <p role="alert">Preview unavailable for {filename}.</p>
      ) : url ? (
        <img
          src={url}
          alt={`Attached image: ${filename}`}
          onError={() => setError(true)}
        />
      ) : (
        <p>Loading preview...</p>
      )}
      <span>{filename}</span>
      {canRemove && <button
        type="button"
        className="punch-list-secondary"
        onClick={onRemove}
        aria-label={`Remove ${filename}`}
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
  loadPhoto,
  onShowDrawing,
}: PunchItemDetailsProps) {
  const [editing, setEditing] = useState(false);
  const [savingStatus,setSavingStatus]=useState(false);
  const [pendingStatus, setPendingStatus] = useState<PunchItemStatus | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{text: string; error?: boolean} | null>(null);
  const [imageError, setImageError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const canEdit = allowControl(demoAccess, 'edit-item', item);
  const canDocument = allowControl(demoAccess, 'document-item', item);
  const contractor = demoAccess?.user.role === 'contractor';
  const awaitingReview = contractor && item.status === 'Ready for Review';
  const statusOptions = contractor && !awaitingReview
    ? punchItemStatuses.filter(status => status !== 'Ready for Review')
    : punchItemStatuses;

  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!isSupportedImage(file)) {
      setImageError('Choose a non-empty JPEG or PNG image.');
      return;
    }
    setImageError('');
    try { await onAttachImage(item.id, file); }
    catch (problem) { setImageError(problem instanceof Error ? problem.message : 'Could not upload image.'); }
  }

  async function saveStatus(status: PunchItemStatus | null) {
    if (savingStatus || !canDocument || status === null || status === item.status) return;
    setSavingStatus(true);
    setStatusFeedback(null);
    try {
      await onStatusChange(item.id, status);
      setPendingStatus(null);
      setStatusFeedback({text: status === 'Ready for Review' ? 'Submitted for owner review.' : 'Status saved.'});
    } catch (problem) {
      setStatusFeedback({text: problem instanceof Error ? problem.message : 'Could not save status.', error: true});
    } finally { setSavingStatus(false); }
  }

  async function save(fields: PunchItemFields) {
    await onEditItem(item.id, fields);
    setEditing(false);
  }

  return (
    <section className="punch-list-panel punch-list-details" data-tutorial="ticket-detail" aria-labelledby="item-details-heading">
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
          <form className="punch-list-detail-status" onSubmit={event => {
            event.preventDefault();
            void saveStatus(pendingStatus);
          }}>
            <label>Status
              <select disabled={!canDocument || savingStatus} value={pendingStatus ?? item.status} onChange={event => {
                const next = event.target.value as PunchItemStatus;
                setPendingStatus(next === item.status ? null : next);
                setStatusFeedback(null);
              }}>
                {item.status === 'Completed' && <option value="Completed" disabled>Completed (approved)</option>}
                {statusOptions.map(status => <option key={status} value={status}>{status}</option>)}
              </select>
            </label>
            {canDocument && <div className="actions">
              {contractor && !awaitingReview && <button type="button" className="primary" data-tutorial="ticket-status"
                disabled={savingStatus} onClick={() => void saveStatus('Ready for Review')}>
                {savingStatus ? 'Saving…' : 'Submit for review'}
              </button>}
              <button type="submit" disabled={savingStatus || pendingStatus === null || pendingStatus === item.status}>Save status</button>
              {pendingStatus !== null && <button type="button" disabled={savingStatus} onClick={() => {
                setPendingStatus(null);
                setStatusFeedback(null);
              }}>Cancel status change</button>}
            </div>}
            {canDocument && awaitingReview && !statusFeedback && <p className="muted">Awaiting owner approval.</p>}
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
                loadPhoto={loadPhoto}
                onRemove={async () => {
                  try { await onRemoveImage(item.id, attachment.id); setImageError(''); }
                  catch (problem) { setImageError(problem instanceof Error ? problem.message : 'Could not remove image.'); }
                }}
                canRemove={canDocument}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
