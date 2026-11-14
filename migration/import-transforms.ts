import { ObjectId, type Db } from 'mongodb';

export const mergeTaskTags = (document: Record<string, unknown>) => {
  const ids = [document.tagIds, document.labelIds].flatMap((value) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new Error('Expected tagIds/labelIds to be arrays');
    return value.map((id: unknown) => {
      if (id instanceof ObjectId) return id.toHexString();
      if (typeof id === 'string') return id;
      throw new Error('Expected a tag/label id to be a string or ObjectId');
    });
  });

  return { ...document, tagIds: [...new Set(ids)] };
};

export const noteContentType = async (document: Record<string, unknown>, source: Db) => {
  const { contentId } = document;
  if (!(contentId instanceof ObjectId) && typeof contentId !== 'string') {
    throw new Error(`Note ${String(document._id)} has no valid contentId`);
  }

  const ids: (string | ObjectId)[] = [contentId];
  if (contentId instanceof ObjectId) ids.push(contentId.toHexString());
  else if (/^[a-f\d]{24}$/i.test(contentId)) ids.push(new ObjectId(contentId));

  const matches: string[] = [];
  for (const [collection, type] of [
    ['operation_tasks', 'task'],
    ['operation_projects', 'project'],
    ['operation_triage', 'triage'],
  ] as const) {
    const parent = await source
      .collection<{ _id: string | ObjectId }>(collection)
      .findOne({ _id: { $in: ids } }, { projection: { _id: 1 } });
    if (parent) matches.push(type);
  }

  if (matches.length !== 1) {
    throw new Error(
      `Note ${String(document._id)}: expected one parent for ${String(contentId)}, found ${matches.length}`,
    );
  }

  return { ...document, contentType: matches[0] };
};
