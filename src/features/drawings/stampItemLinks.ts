export type ProjectItemScope = {
  projectId: string;
  items: readonly { id: string; title: string }[];
};

export type StampItemLinks = {
  items: ProjectItemScope['items'];
  getLink: (stampId: string) => string | null;
  setLink: (stampId: string, itemId: string | null, page?: number) => void | Promise<void>;
  onViewItem?: (itemId: string) => void;
};
