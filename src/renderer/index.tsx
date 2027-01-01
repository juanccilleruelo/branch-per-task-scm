import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import {
  MetadataProbeWindow,
  readMetadataWindowRequest,
} from './MetadataProbeWindow';
import './styles.css';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element was not found.');
}

const metadataRequest = readMetadataWindowRequest(window.location.search);

createRoot(container).render(
  <StrictMode>
    {metadataRequest ? (
      <MetadataProbeWindow
        name={metadataRequest.name}
        owner={metadataRequest.owner}
      />
    ) : (
      <App />
    )}
  </StrictMode>,
);
