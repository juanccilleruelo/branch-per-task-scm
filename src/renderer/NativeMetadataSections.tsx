import type { ReactNode } from 'react';

import type {
  GitHubCapabilityResult,
  GitHubRepositoryCapabilities,
} from '../shared/githubRepository';

export function NativeMetadataSections({
  capabilities,
}: {
  capabilities: GitHubRepositoryCapabilities;
}) {
  return (
    <div className="probe-grid">
      <section className="probe-section">
        <h3>Issue types</h3>
        <CapabilityItems
          result={capabilities.issueTypes}
          renderItem={(issueType) => (
            <span>
              {issueType.name}
              {issueType.isEnabled ? null : (
                <span className="muted"> (disabled)</span>
              )}
            </span>
          )}
          getKey={(issueType) => String(issueType.id)}
        />
      </section>

      <section className="probe-section">
        <h3>Issue fields</h3>
        <CapabilityItems
          result={capabilities.issueFields}
          renderItem={(issueField) => (
            <span>
              <strong>{issueField.name}</strong>
              {issueField.dataType ? (
                <span className="muted"> · {issueField.dataType}</span>
              ) : null}
              {issueField.options.length > 0 ? (
                <span className="field-options">
                  {issueField.options.map((option) => option.name).join(', ')}
                </span>
              ) : null}
            </span>
          )}
          getKey={(issueField) => issueField.nodeId}
        />
      </section>

      <section className="probe-section">
        <h3>Issue statuses</h3>
        <CapabilityItems
          result={capabilities.issueStatuses}
          renderItem={(issueStatus) => (
            <span>
              {issueStatus.name}
              {issueStatus.category ? (
                <span className="muted"> · {issueStatus.category}</span>
              ) : null}
            </span>
          )}
          getKey={(issueStatus) => String(issueStatus.id)}
        />
      </section>
    </div>
  );
}

function CapabilityItems<T>({
  result,
  renderItem,
  getKey,
}: {
  result: GitHubCapabilityResult<T>;
  renderItem: (item: T) => ReactNode;
  getKey: (item: T) => string;
}) {
  if (result.status === 'unavailable') {
    return <p className="auth-error">{result.message}</p>;
  }

  if (result.items.length === 0) {
    return <p className="muted">No definitions returned.</p>;
  }

  return (
    <ul className="probe-list">
      {result.items.map((item) => (
        <li key={getKey(item)}>{renderItem(item)}</li>
      ))}
    </ul>
  );
}
