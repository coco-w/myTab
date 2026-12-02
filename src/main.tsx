import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import WorkspacePage from './workspace.page.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <WorkspacePage />
    </StrictMode>,
);
