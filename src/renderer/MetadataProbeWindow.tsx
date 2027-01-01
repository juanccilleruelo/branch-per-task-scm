import { useEffect, useState } from 'react';

import type {
  GitHubDataResult,
  GitHubRepositoryOverview,
} from '../shared/githubRepository';
import { FlashMessage } from './FlashMessage';
import { NativeMetadataSections } from './NativeMetadataSections';

export interface MetadataWindowRequest {
  owner: string;
  name: string;
}

export function readMetadataWindowRequest(
  search: string,
): MetadataWindowRequest | null {
  const params = new URLSearchParams(search);
  if (params.get('view') !== 'metadata') {
    return null;
  }

  const owner = params.get('owner')?.trim() ?? '';
  const name = params.get('name')?.trim() ?? '';
  if (!owner || !name || owner.includes('/') || name.includes('/')) {
    return null;
  }

  return { owner, name };
}

function requestFailure(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'The GitHub request failed. Try again.';
}

export function MetadataProbeWindow({ owner, name }: MetadataWindowRequest) {
  const [result, setResult] =
    useState<GitHubDataResult<GitHubRepositoryOverview> | null>(null);
  const [loading, setLoading] = useState(true);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    document.title = `Native metadata probe · ${owner}/${name}`;
  }, [owner, name]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setResult(null);

    void window.bpt.data
      .loadRepository(owner, name)
      .then((next) => {
        if (active) {
          setResult(next);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setResult({ status: 'error', error: requestFailure(error) });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [owner, name, request]);

  const overview = result?.status === 'ok' ? result.data : null;

  return (
    <main className="metadata-window">
      <div className="metadata-window-content">
        <header className="metadata-window-header">
          <p className="eyebrow">Repository probe</p>
          <h1>Native metadata probe</h1>
          <p className="metadata-repository">
            {owner}/{name}
          </p>
          <p className="explorer-copy">
            Read-only issue types, fields, and statuses returned by GitHub for
            this repository.
          </p>
        </header>

        {loading ? (
          <p className="metadata-status" role="status">
            Loading native metadata definitions…
          </p>
        ) : null}

        {overview && result?.status === 'ok' && result.source === 'cache' ? (
          <FlashMessage tone="warning">
            GitHub could not be reached. Showing cached metadata.
          </FlashMessage>
        ) : null}

        {result?.status === 'error' ? (
          <FlashMessage
            action={
              <button
                className="button button-secondary"
                onClick={() => setRequest((current) => current + 1)}
                type="button"
              >
                Try again
              </button>
            }
          >
            {result.error}
          </FlashMessage>
        ) : null}

        {overview ? (
          <section className="panel probe-panel">
            <NativeMetadataSections capabilities={overview.capabilities} />
          </section>
        ) : null}
      </div>
    </main>
  );
}
