import { IconPlus } from '@tabler/icons-react';
import { Button, cn, editorText, PanelDescriptionField } from 'erxes-ui';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** The folded height in px, `max-h-32`: the label and about four lines. */
const FOLDED_HEIGHT = 128;

/** Blocks and tags that show nothing without text; an image or a table counts as content. */
const TEXT_ONLY = new Set(['paragraph', 'text', 'p', 'br']);

const isEmpty = (value: string) => {
  const parts = [...value.matchAll(/"type":\s*"([^"]+)"|<([a-z][\w-]*)/gi)];

  return !editorText(value) && parts.every(([, block, tag]) => TEXT_ONLY.has(block ?? tag ?? ''));
};

/**
 * Focuses the editor when it shows, and again when its first render drops the focus: BlockNote
 * takes `contenteditable` off and puts it back once it has mounted. The next click ends it.
 */
const focusEditor = (container: HTMLElement) => {
  const focus = () => {
    if (document.activeElement !== document.body) return;

    container.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
  };

  const mounting = new MutationObserver(focus);
  const stop = () => mounting.disconnect();

  mounting.observe(container, {
    childList: true,
    subtree: true,
    attributeFilter: ['contenteditable'],
  });
  document.addEventListener('pointerdown', stop, { capture: true, once: true });
  focus();

  return () => {
    stop();
    document.removeEventListener('pointerdown', stop, true);
  };
};

/** The description, about four lines of it until it is opened or edited. */
const Folded = ({
  adding,
  ...field
}: ComponentProps<typeof PanelDescriptionField> & { adding: boolean }) => {
  const { t } = useTranslation('operation');
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const content = ref.current;

    if (!content) return undefined;

    const resized = new ResizeObserver(() => setLong(content.offsetHeight > FOLDED_HEIGHT));

    resized.observe(content);

    return () => resized.disconnect();
  }, []);

  useEffect(() => (adding && ref.current ? focusEditor(ref.current) : undefined), [adding]);

  return (
    <div className="flex flex-col items-start">
      <div
        className={cn('w-full', !open && 'max-h-32 overflow-hidden')}
        onFocusCapture={() => setOpen(true)}
      >
        <div ref={ref}>
          <PanelDescriptionField {...field} />
        </div>
      </div>
      {long && (
        <Button
          variant="ghost"
          size="sm"
          tone="muted"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? t('show-less', 'Show less') : t('show-more', 'Show more')}
        </Button>
      )}
    </div>
  );
};

/**
 * A record's description at the top of its Detail tab: folded, so the fields under it stay in
 * view. An empty one is a single "Add description" line, or nothing when it can't be edited.
 */
export const FoldedDescription = (field: ComponentProps<typeof PanelDescriptionField>) => {
  const { t } = useTranslation('operation');
  const [adding, setAdding] = useState(false);
  // Read once: clearing the text while editing keeps the editor.
  const [empty] = useState(() => isEmpty(field.value));

  if (!empty || adding || !isEmpty(field.value)) return <Folded {...field} adding={adding} />;

  if (field.readonly) return null;

  return (
    <Button
      variant="ghost"
      size="sm"
      tone="muted"
      className="self-start"
      onClick={() => setAdding(true)}
    >
      <IconPlus />
      {t('add-description', 'Add description')}
    </Button>
  );
};
