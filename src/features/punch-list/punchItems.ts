export const punchItemStatuses = [
  'Open',
  'In Progress',
  'Ready for Review',
] as const;

export type PunchItemStatus = (typeof punchItemStatuses)[number] | 'Completed';
export const punchItemFilterStatuses: readonly PunchItemStatus[] = [...punchItemStatuses, 'Completed'];

export type PunchItemFields = {
  title: string;
  description: string;
  roomLocation: string;
  category: string;
};

export type PunchItemAttachment = {
  id: string;
  file?: File;
  filename?: string;
  load?: () => Promise<File>;
};

export type Contractor = { id: string; name: string };
export type WorkflowUser = { id: string; name: string };
export type CommentRevision = {version:number;body:string;actor_name:string;occurred_at:string;operation:string;reason?:string};
export type PunchComment = { id: string; text: string; author: WorkflowUser; createdAt: string; simulated?: boolean; parentId?:string; version?:number; removed?:boolean; changedBy?:string };
export type CompletionApproval = { approvedBy: WorkflowUser; approvedAt: string; simulated: boolean };

export type PunchItem = PunchItemFields & {
  drawingReferences?: {filename:string;page:number}[];
  version?: number;
  id: string;
  status: PunchItemStatus;
  attachments: PunchItemAttachment[];
  assignee?: Contractor | null;
  comments?: PunchComment[];
  approval?: CompletionApproval | null;
};

export const emptyPunchItemFields: PunchItemFields = {
  title: '',
  description: '',
  roomLocation: '',
  category: '',
};

export function normalizePunchItemFields(fields: PunchItemFields): PunchItemFields {
  return {
    title: fields.title.trim(),
    description: fields.description.trim(),
    roomLocation: fields.roomLocation.trim(),
    category: fields.category.trim(),
  };
}

export function validatePunchItemFields(fields: PunchItemFields): string | null {
  if (!fields.title || !fields.description) {
    return 'Enter a title and description.';
  }
  if (fields.title.length > 150 || fields.roomLocation.length > 150 || fields.category.length > 60) {
    return 'Title and room/location must be 150 characters or less; category must be 60 characters or less.';
  }
  return null;
}

export function createPunchItem(id: string, fields: PunchItemFields): PunchItem {
  return { id, ...fields, status: 'Open', attachments: [] };
}

export function updatePunchItemFields(
  items: PunchItem[],
  id: string,
  fields: PunchItemFields
): PunchItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    const changed = (Object.keys(fields) as (keyof PunchItemFields)[]).some(field => fields[field] !== item[field]);
    return { ...item, ...fields, ...(changed && item.status === 'Completed' ? { status: 'Ready for Review' as const, approval: null } : {}) };
  });
}

export function addPunchItemAttachment(
  items: PunchItem[],
  id: string,
  attachment: PunchItemAttachment
): PunchItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, attachments: [...item.attachments, attachment] }
      : item
  );
}

export function removePunchItemAttachment(
  items: PunchItem[],
  id: string,
  attachmentId: string
): PunchItem[] {
  return items.map((item) =>
    item.id === id
      ? {
          ...item,
          attachments: item.attachments.filter((attachment) => attachment.id !== attachmentId),
        }
      : item
  );
}

export function isSupportedImage(file: File): boolean {
  return file.size > 0 && (file.type === 'image/jpeg' || file.type === 'image/png');
}
