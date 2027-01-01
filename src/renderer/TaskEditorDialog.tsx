import { useEffect, useState } from 'react';

import { FlashMessage } from './FlashMessage';
import { MarkdownPreview } from './MarkdownPreview';

interface TaskEditorDialogProps {
  initialContent: string;
  onClose: () => void;
  onSave: (content: string) => Promise<string | null>;
  title: string;
}

export function TaskEditorDialog({
  initialContent,
  onClose,
  onSave,
  title,
}: TaskEditorDialogProps) {
  const [content, setContent] = useState(initialContent);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, saving]);

  const handleSave = async () => {
    if (saving || content.trim().length === 0) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const message = await onSave(content);
      if (message) {
        setError(message);
      } else {
        onClose();
      }
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Could not save this content.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
      role="presentation"
    >
      <section
        aria-labelledby="task-editor-title"
        aria-modal="true"
        className="repository-dialog task-editor-dialog"
        role="dialog"
      >
        <header className="dialog-header">
          <div>
            <p className="eyebrow">Markdown</p>
            <h2 id="task-editor-title">{title}</h2>
          </div>
          <button
            aria-label="Close editor"
            className="dialog-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <div className="task-editor-body">
          {error ? <FlashMessage>{error}</FlashMessage> : null}

          <div className="task-editor-grid">
            <label className="task-editor-pane">
              <span className="task-editor-pane-label">Markdown source</span>
              <textarea
                autoFocus
                className="task-editor-source"
                onChange={(event) => setContent(event.target.value)}
                spellCheck
                value={content}
              />
            </label>

            <div className="task-editor-pane">
              <span className="task-editor-pane-label">Preview</span>
              <div className="task-editor-preview">
                {content.trim().length > 0 ? (
                  <MarkdownPreview markdown={content} />
                ) : (
                  <p className="muted">Nothing to preview.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        <footer className="dialog-actions">
          <button
            className="button button-secondary"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="button button-primary"
            disabled={saving || content.trim().length === 0}
            onClick={() => {
              void handleSave();
            }}
            type="button"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </section>
    </div>
  );
}
