import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo, type MouseEvent } from 'react';

interface MarkdownPreviewProps {
  markdown: string;
}

function renderMarkdown(markdown: string): string {
  return DOMPurify.sanitize(
    marked.parse(markdown, { async: false }) as string,
    {
      FORBID_TAGS: ['button', 'form', 'input', 'select', 'textarea'],
    },
  );
}

export function MarkdownPreview({ markdown }: MarkdownPreviewProps) {
  const html = useMemo(() => renderMarkdown(markdown), [markdown]);

  const handleLink = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    const anchor = target instanceof Element ? target.closest('a') : null;
    if (!anchor) {
      return;
    }

    event.preventDefault();
    const href = anchor.getAttribute('href');
    if (href && /^https?:\/\//i.test(href)) {
      void window.bpt.app.openExternal(href).catch(() => {
        // The native bridge rejects unsupported external URLs.
      });
    }
  };

  return (
    <div
      className="markdown-body"
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={handleLink}
      onAuxClick={handleLink}
    />
  );
}
