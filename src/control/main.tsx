import { createRoot } from 'react-dom/client';
import '../index.css';
import ControlApp from './ControlApp.tsx';

createRoot(document.getElementById('control-root')!).render(<ControlApp />);
